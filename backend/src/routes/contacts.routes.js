const express = require('express');
const { z } = require('zod');
const { query, withTransaction } = require('../config/db');
const { validateBody, validateQuery } = require('../middleware/validate');
const { requirePermission } = require('../middleware/rbac');
const { parsePagination, paginatedResponse, paginationSchema } = require('../utils/pagination');
const { computeDedupeKey } = require('../utils/dedupe');
const { recordAudit } = require('../services/auditService');
const { buildVisibilityScope } = require('../services/visibilityScope');
const { ApiError } = require('../middleware/errorHandler');

const router = express.Router();

const contactSchema = z.object({
  firstName: z.string().min(1),
  lastName: z.string().optional(),
  email: z.string().email().optional(),
  phone: z.string().optional(),
  customFields: z.record(z.any()).default({}),
  ownerId: z.string().uuid().optional(),
  teamId: z.string().uuid().optional(),
  companyIds: z.array(z.string().uuid()).optional(),
});

router.get('/', requirePermission('contacts:read'), validateQuery(paginationSchema.extend({ q: z.string().optional() })), async (req, res, next) => {
  try {
    const { page, pageSize, offset } = parsePagination(req.query);

    // Build a fresh, independently-indexed param list for each query so the
    // placeholder numbers always line up with buildVisibilityScope's offset.
    const baseParams = [req.user.orgId, ...(req.query.q ? [`%${req.query.q}%`] : [])];
    const searchClause = req.query.q ? `AND (c.first_name ILIKE $2 OR c.last_name ILIKE $2 OR c.email ILIKE $2)` : '';
    const scope = await buildVisibilityScope(req.user, 'c', baseParams.length);

    const listParams = [...baseParams, ...scope.params, pageSize, offset];
    const limitIdx = listParams.length - 1;
    const offsetIdx = listParams.length;
    const sql = `
      SELECT c.*, COALESCE(json_agg(cc.company_id) FILTER (WHERE cc.company_id IS NOT NULL), '[]') AS company_ids
      FROM contacts c
      LEFT JOIN contact_companies cc ON cc.contact_id = c.id
      WHERE c.org_id = $1 ${searchClause} ${scope.clause}
      GROUP BY c.id
      ORDER BY c.created_at DESC
      LIMIT $${limitIdx} OFFSET $${offsetIdx}`;
    const result = await query(sql, listParams);

    const countParams = [...baseParams, ...scope.params];
    const countSql = `SELECT count(*) FROM contacts c WHERE c.org_id = $1 ${searchClause} ${scope.clause}`;
    const countResult = await query(countSql, countParams);
    res.json(paginatedResponse(result.rows, Number(countResult.rows[0].count), page, pageSize));
  } catch (err) {
    next(err);
  }
});

router.get('/:id', requirePermission('contacts:read'), async (req, res, next) => {
  try {
    const result = await query(
      `SELECT c.*, COALESCE(json_agg(json_build_object('companyId', cc.company_id, 'role', cc.role, 'isPrimary', cc.is_primary)) FILTER (WHERE cc.company_id IS NOT NULL), '[]') AS companies
       FROM contacts c LEFT JOIN contact_companies cc ON cc.contact_id = c.id
       WHERE c.id=$1 AND c.org_id=$2 GROUP BY c.id`,
      [req.params.id, req.user.orgId]
    );
    if (!result.rows[0]) throw new ApiError(404, 'not_found', 'Contact not found');
    res.json(result.rows[0]);
  } catch (err) {
    next(err);
  }
});

router.post('/', requirePermission('contacts:write:own', 'contacts:*'), validateBody(contactSchema), async (req, res, next) => {
  try {
    const { firstName, lastName, email, phone, customFields, ownerId, teamId, companyIds } = req.body;
    const dedupeKey = computeDedupeKey({ email, firstName, lastName });

    const created = await withTransaction(async (client) => {
      if (dedupeKey) {
        const existing = await client.query('SELECT id FROM contacts WHERE org_id=$1 AND dedupe_key=$2', [req.user.orgId, dedupeKey]);
        if (existing.rows.length) {
          throw new ApiError(409, 'duplicate_contact', 'A contact with this email already exists', { existingId: existing.rows[0].id });
        }
      }
      const result = await client.query(
        `INSERT INTO contacts (org_id, first_name, last_name, email, phone, custom_fields, dedupe_key, owner_id, team_id, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
        [req.user.orgId, firstName, lastName, email, phone, JSON.stringify(customFields || {}), dedupeKey, ownerId || req.user.id, teamId, req.user.id]
      );
      const contact = result.rows[0];
      for (const companyId of companyIds || []) {
        await client.query(
          'INSERT INTO contact_companies (contact_id, company_id, is_primary) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING',
          [contact.id, companyId, companyIds[0] === companyId]
        );
      }
      await recordAudit({ orgId: req.user.orgId, actorId: req.user.id, entityType: 'contact', entityId: contact.id, action: 'create', after: contact }, client);
      return contact;
    });
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', requirePermission('contacts:write:own', 'contacts:*'), validateBody(contactSchema.partial()), async (req, res, next) => {
  try {
    const existingResult = await query('SELECT * FROM contacts WHERE id=$1 AND org_id=$2', [req.params.id, req.user.orgId]);
    const existing = existingResult.rows[0];
    if (!existing) throw new ApiError(404, 'not_found', 'Contact not found');
    if (req.user.role === 'sales_rep' && existing.owner_id !== req.user.id) {
      throw new ApiError(403, 'forbidden', 'You can only edit contacts you own');
    }
    const fields = req.body;
    const updated = await withTransaction(async (client) => {
      const result = await client.query(
        `UPDATE contacts SET
          first_name = COALESCE($1, first_name), last_name = COALESCE($2, last_name),
          email = COALESCE($3, email), phone = COALESCE($4, phone),
          custom_fields = COALESCE($5, custom_fields), owner_id = COALESCE($6, owner_id),
          team_id = COALESCE($7, team_id), updated_at = now()
         WHERE id=$8 RETURNING *`,
        [fields.firstName, fields.lastName, fields.email, fields.phone, fields.customFields ? JSON.stringify(fields.customFields) : null, fields.ownerId, fields.teamId, req.params.id]
      );
      const contact = result.rows[0];
      if (fields.companyIds) {
        await client.query('DELETE FROM contact_companies WHERE contact_id=$1', [contact.id]);
        for (const companyId of fields.companyIds) {
          await client.query('INSERT INTO contact_companies (contact_id, company_id, is_primary) VALUES ($1,$2,$3)', [contact.id, companyId, fields.companyIds[0] === companyId]);
        }
      }
      await recordAudit({ orgId: req.user.orgId, actorId: req.user.id, entityType: 'contact', entityId: contact.id, action: 'update', before: existing, after: contact }, client);
      return contact;
    });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', requirePermission('contacts:*'), async (req, res, next) => {
  try {
    const result = await query('DELETE FROM contacts WHERE id=$1 AND org_id=$2 RETURNING id', [req.params.id, req.user.orgId]);
    if (!result.rows[0]) throw new ApiError(404, 'not_found', 'Contact not found');
    await recordAudit({ orgId: req.user.orgId, actorId: req.user.id, entityType: 'contact', entityId: req.params.id, action: 'delete' });
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});

module.exports = router;
