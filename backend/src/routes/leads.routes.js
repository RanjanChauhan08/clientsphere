const express = require('express');
const axios = require('axios');
const { z } = require('zod');
const { query, withTransaction } = require('../config/db');
const { validateBody, validateQuery } = require('../middleware/validate');
const { requirePermission } = require('../middleware/rbac');
const { parsePagination, paginatedResponse, paginationSchema } = require('../utils/pagination');
const { computeDedupeKey } = require('../utils/dedupe');
const { recordAudit } = require('../services/auditService');
const { buildVisibilityScope } = require('../services/visibilityScope');
const { ApiError } = require('../middleware/errorHandler');
const { enqueueAutomationEvent } = require('../jobs/automationQueue');
const { findOrCreateCompanyByName } = require('../services/companyService');

const router = express.Router();

const leadSchema = z.object({
  firstName: z.string().min(1),
  lastName: z.string().optional(),
  email: z.string().email().optional(),
  phone: z.string().optional(),
  companyName: z.string().optional(),
  source: z.string().optional(),
  ownerId: z.string().uuid().optional(),
  teamId: z.string().uuid().optional(),
});

router.get('/', requirePermission('leads:read'), validateQuery(paginationSchema.extend({ status: z.string().optional() })), async (req, res, next) => {
  try {
    const { page, pageSize, offset } = parsePagination(req.query);
    const baseParams = [req.user.orgId, ...(req.query.status ? [req.query.status] : [])];
    const statusClause = req.query.status ? 'AND l.status = $2' : '';
    const scope = await buildVisibilityScope(req.user, 'l', baseParams.length);
    const listParams = [...baseParams, ...scope.params, pageSize, offset];
    const result = await query(
      `SELECT l.* FROM leads l WHERE l.org_id=$1 ${statusClause} ${scope.clause}
       ORDER BY l.score DESC NULLS LAST, l.created_at DESC LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
      listParams
    );
    const countResult = await query(`SELECT count(*) FROM leads l WHERE l.org_id=$1 ${statusClause} ${scope.clause}`, [...baseParams, ...scope.params]);
    res.json(paginatedResponse(result.rows, Number(countResult.rows[0].count), page, pageSize));
  } catch (err) {
    next(err);
  }
});

router.get('/:id', requirePermission('leads:read'), async (req, res, next) => {
  try {
    const result = await query('SELECT * FROM leads WHERE id=$1 AND org_id=$2', [req.params.id, req.user.orgId]);
    if (!result.rows[0]) throw new ApiError(404, 'not_found', 'Lead not found');
    res.json(result.rows[0]);
  } catch (err) {
    next(err);
  }
});

router.post('/', requirePermission('leads:write:own', 'leads:*'), validateBody(leadSchema), async (req, res, next) => {
  try {
    const { firstName, lastName, email, phone, companyName, source, ownerId, teamId } = req.body;
    const dedupeKey = computeDedupeKey({ email, firstName, lastName, companyName });
    const created = await withTransaction(async (client) => {
      if (dedupeKey) {
        const existing = await client.query('SELECT id FROM leads WHERE org_id=$1 AND dedupe_key=$2', [req.user.orgId, dedupeKey]);
        if (existing.rows.length) throw new ApiError(409, 'duplicate_lead', 'A lead with this email already exists', { existingId: existing.rows[0].id });
      }
      const result = await client.query(
        `INSERT INTO leads (org_id, first_name, last_name, email, phone, company_name, source, dedupe_key, owner_id, team_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
        [req.user.orgId, firstName, lastName, email, phone, companyName, source, dedupeKey, ownerId || req.user.id, teamId]
      );
      await recordAudit({ orgId: req.user.orgId, actorId: req.user.id, entityType: 'lead', entityId: result.rows[0].id, action: 'create', after: result.rows[0] }, client);
      return result.rows[0];
    });
    await enqueueAutomationEvent({ orgId: req.user.orgId, triggerType: 'record_created', entityType: 'lead', entityId: created.id });
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', requirePermission('leads:write:own', 'leads:*'), validateBody(leadSchema.partial().extend({ status: z.enum(['new', 'working', 'qualified', 'disqualified', 'converted']).optional() })), async (req, res, next) => {
  try {
    const existingResult = await query('SELECT * FROM leads WHERE id=$1 AND org_id=$2', [req.params.id, req.user.orgId]);
    const existing = existingResult.rows[0];
    if (!existing) throw new ApiError(404, 'not_found', 'Lead not found');
    const f = req.body;
    const updated = await withTransaction(async (client) => {
      const result = await client.query(
        `UPDATE leads SET first_name=COALESCE($1,first_name), last_name=COALESCE($2,last_name), email=COALESCE($3,email),
          phone=COALESCE($4,phone), company_name=COALESCE($5,company_name), source=COALESCE($6,source),
          status=COALESCE($7,status), owner_id=COALESCE($8,owner_id), team_id=COALESCE($9,team_id), updated_at=now()
         WHERE id=$10 RETURNING *`,
        [f.firstName, f.lastName, f.email, f.phone, f.companyName, f.source, f.status, f.ownerId, f.teamId, req.params.id]
      );
      await recordAudit({ orgId: req.user.orgId, actorId: req.user.id, entityType: 'lead', entityId: req.params.id, action: 'update', before: existing, after: result.rows[0] }, client);
      return result.rows[0];
    });
    if (f.status && f.status !== existing.status) {
      await enqueueAutomationEvent({ orgId: req.user.orgId, triggerType: 'stage_changed', entityType: 'lead', entityId: updated.id, context: { from: existing.status, to: f.status } });
    }
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

/** Convert a qualified lead into a Contact (+ optional Company). */
router.post('/:id/convert', requirePermission('leads:write:own', 'leads:*'), async (req, res, next) => {
  try {
    const leadResult = await query('SELECT * FROM leads WHERE id=$1 AND org_id=$2', [req.params.id, req.user.orgId]);
    const lead = leadResult.rows[0];
    if (!lead) throw new ApiError(404, 'not_found', 'Lead not found');
    if (lead.status === 'converted') throw new ApiError(409, 'already_converted', 'Lead is already converted');

    const result = await withTransaction(async (client) => {
      let companyId = null;
      if (lead.company_name) {
        // See docs/incident-rca.md: this uses the race-safe find-or-create
        // (handles concurrent conversions creating "the same" new company).
        companyId = await findOrCreateCompanyByName(client, {
          orgId: req.user.orgId,
          name: lead.company_name,
          ownerId: lead.owner_id,
          actorId: req.user.id,
        });
      }
      const contactResult = await client.query(
        `INSERT INTO contacts (org_id, first_name, last_name, email, phone, owner_id, team_id, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
        [req.user.orgId, lead.first_name, lead.last_name, lead.email, lead.phone, lead.owner_id, lead.team_id, req.user.id]
      );
      const contact = contactResult.rows[0];
      if (companyId) {
        await client.query('INSERT INTO contact_companies (contact_id, company_id, is_primary) VALUES ($1,$2,true)', [contact.id, companyId]);
      }
      await client.query(
        `UPDATE leads SET status='converted', converted_contact_id=$1, converted_at=now(), updated_at=now() WHERE id=$2`,
        [contact.id, lead.id]
      );
      await recordAudit({ orgId: req.user.orgId, actorId: req.user.id, entityType: 'lead', entityId: lead.id, action: 'convert', after: { contactId: contact.id, companyId } }, client);
      return { contact, companyId };
    });
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

/** Calls the Python intelligence service to (re)compute a lead's score. */
router.post('/:id/score', requirePermission('leads:read'), async (req, res, next) => {
  try {
    const leadResult = await query('SELECT * FROM leads WHERE id=$1 AND org_id=$2', [req.params.id, req.user.orgId]);
    const lead = leadResult.rows[0];
    if (!lead) throw new ApiError(404, 'not_found', 'Lead not found');
    const base = process.env.INTELLIGENCE_SERVICE_URL || 'http://localhost:8000';
    const { data } = await axios.post(`${base}/leads/score`, {
      email: lead.email,
      source: lead.source,
      company_name: lead.company_name,
      phone: lead.phone,
    });
    const updated = await query('UPDATE leads SET score=$1, score_factors=$2, updated_at=now() WHERE id=$3 RETURNING *', [data.score, JSON.stringify(data.factors), lead.id]);
    res.json(updated.rows[0]);
  } catch (err) {
    if (err.code === 'ECONNREFUSED') {
      return next(new ApiError(502, 'intelligence_service_unavailable', 'The scoring service is currently unreachable'));
    }
    next(err);
  }
});

module.exports = router;
