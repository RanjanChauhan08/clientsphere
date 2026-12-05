const express = require('express');
const { z } = require('zod');
const { query, withTransaction } = require('../config/db');
const { validateBody, validateQuery } = require('../middleware/validate');
const { requirePermission } = require('../middleware/rbac');
const { parsePagination, paginatedResponse, paginationSchema } = require('../utils/pagination');
const { computeCompanyDedupeKey } = require('../utils/dedupe');
const { recordAudit } = require('../services/auditService');
const { buildVisibilityScope } = require('../services/visibilityScope');
const { ApiError } = require('../middleware/errorHandler');

const router = express.Router();

const companySchema = z.object({
  name: z.string().min(1),
  domain: z.string().optional(),
  industry: z.string().optional(),
  customFields: z.record(z.any()).default({}),
  ownerId: z.string().uuid().optional(),
  teamId: z.string().uuid().optional(),
});

router.get('/', requirePermission('companies:read'), validateQuery(paginationSchema.extend({ q: z.string().optional() })), async (req, res, next) => {
  try {
    const { page, pageSize, offset } = parsePagination(req.query);
    const baseParams = [req.user.orgId, ...(req.query.q ? [`%${req.query.q}%`] : [])];
    const searchClause = req.query.q ? 'AND co.name ILIKE $2' : '';
    const scope = await buildVisibilityScope(req.user, 'co', baseParams.length);
    const listParams = [...baseParams, ...scope.params, pageSize, offset];
    const sql = `SELECT co.* FROM companies co WHERE co.org_id = $1 ${searchClause} ${scope.clause}
      ORDER BY co.created_at DESC LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`;
    const result = await query(sql, listParams);
    const countResult = await query(`SELECT count(*) FROM companies co WHERE co.org_id = $1 ${searchClause} ${scope.clause}`, [...baseParams, ...scope.params]);
    res.json(paginatedResponse(result.rows, Number(countResult.rows[0].count), page, pageSize));
  } catch (err) {
    next(err);
  }
});

router.get('/:id', requirePermission('companies:read'), async (req, res, next) => {
  try {
    const result = await query(
      `SELECT co.*, COALESCE(json_agg(json_build_object('contactId', cc.contact_id, 'role', cc.role, 'isPrimary', cc.is_primary)) FILTER (WHERE cc.contact_id IS NOT NULL), '[]') AS contacts
       FROM companies co LEFT JOIN contact_companies cc ON cc.company_id = co.id
       WHERE co.id=$1 AND co.org_id=$2 GROUP BY co.id`,
      [req.params.id, req.user.orgId]
    );
    if (!result.rows[0]) throw new ApiError(404, 'not_found', 'Company not found');
    res.json(result.rows[0]);
  } catch (err) {
    next(err);
  }
});

router.post('/', requirePermission('companies:write:own', 'companies:*'), validateBody(companySchema), async (req, res, next) => {
  try {
    const { name, domain, industry, customFields, ownerId, teamId } = req.body;
    const dedupeKey = computeCompanyDedupeKey({ name, domain });
    const created = await withTransaction(async (client) => {
      if (dedupeKey) {
        const existing = await client.query('SELECT id FROM companies WHERE org_id=$1 AND dedupe_key=$2', [req.user.orgId, dedupeKey]);
        if (existing.rows.length) throw new ApiError(409, 'duplicate_company', 'A company with this domain/name already exists', { existingId: existing.rows[0].id });
      }
      const result = await client.query(
        `INSERT INTO companies (org_id, name, domain, industry, custom_fields, dedupe_key, owner_id, team_id, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
        [req.user.orgId, name, domain, industry, JSON.stringify(customFields || {}), dedupeKey, ownerId || req.user.id, teamId, req.user.id]
      );
      await recordAudit({ orgId: req.user.orgId, actorId: req.user.id, entityType: 'company', entityId: result.rows[0].id, action: 'create', after: result.rows[0] }, client);
      return result.rows[0];
    });
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', requirePermission('companies:write:own', 'companies:*'), validateBody(companySchema.partial()), async (req, res, next) => {
  try {
    const existingResult = await query('SELECT * FROM companies WHERE id=$1 AND org_id=$2', [req.params.id, req.user.orgId]);
    const existing = existingResult.rows[0];
    if (!existing) throw new ApiError(404, 'not_found', 'Company not found');
    const f = req.body;
    const result = await withTransaction(async (client) => {
      const updated = await client.query(
        `UPDATE companies SET name=COALESCE($1,name), domain=COALESCE($2,domain), industry=COALESCE($3,industry),
          custom_fields=COALESCE($4,custom_fields), owner_id=COALESCE($5,owner_id), team_id=COALESCE($6,team_id), updated_at=now()
         WHERE id=$7 RETURNING *`,
        [f.name, f.domain, f.industry, f.customFields ? JSON.stringify(f.customFields) : null, f.ownerId, f.teamId, req.params.id]
      );
      await recordAudit({ orgId: req.user.orgId, actorId: req.user.id, entityType: 'company', entityId: req.params.id, action: 'update', before: existing, after: updated.rows[0] }, client);
      return updated.rows[0];
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', requirePermission('companies:*'), async (req, res, next) => {
  try {
    const result = await query('DELETE FROM companies WHERE id=$1 AND org_id=$2 RETURNING id', [req.params.id, req.user.orgId]);
    if (!result.rows[0]) throw new ApiError(404, 'not_found', 'Company not found');
    await recordAudit({ orgId: req.user.orgId, actorId: req.user.id, entityType: 'company', entityId: req.params.id, action: 'delete' });
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});

module.exports = router;
