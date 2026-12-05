const express = require('express');
const { z } = require('zod');
const { query } = require('../config/db');
const { validateBody, validateQuery } = require('../middleware/validate');
const { requirePermission } = require('../middleware/rbac');
const { parsePagination, paginatedResponse, paginationSchema } = require('../utils/pagination');
const { ApiError } = require('../middleware/errorHandler');

const router = express.Router();

const activitySchema = z.object({
  type: z.enum(['call', 'email', 'meeting', 'note', 'task']),
  subject: z.string().min(1),
  body: z.string().optional(),
  relatedType: z.enum(['lead', 'contact', 'company', 'opportunity']).optional(),
  relatedId: z.string().uuid().optional(),
  ownerId: z.string().uuid().optional(),
  dueAt: z.string().optional(),
});

// Activity timeline for a given entity (lead/contact/company/opportunity).
router.get('/', requirePermission('activities:read', 'activities:*:own'), validateQuery(paginationSchema.extend({ relatedType: z.string().optional(), relatedId: z.string().uuid().optional() })), async (req, res, next) => {
  try {
    const { page, pageSize, offset } = parsePagination(req.query);
    const filters = [];
    const params = [req.user.orgId];
    if (req.query.relatedType) { params.push(req.query.relatedType); filters.push(`related_type = $${params.length}`); }
    if (req.query.relatedId) { params.push(req.query.relatedId); filters.push(`related_id = $${params.length}`); }
    const filterClause = filters.length ? `AND ${filters.join(' AND ')}` : '';
    params.push(pageSize, offset);
    const result = await query(
      `SELECT * FROM activities WHERE org_id=$1 ${filterClause} ORDER BY created_at DESC LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );
    const countResult = await query(`SELECT count(*) FROM activities WHERE org_id=$1 ${filterClause}`, params.slice(0, params.length - 2));
    res.json(paginatedResponse(result.rows, Number(countResult.rows[0].count), page, pageSize));
  } catch (err) {
    next(err);
  }
});

router.post('/', requirePermission('activities:write', 'activities:*:own'), validateBody(activitySchema), async (req, res, next) => {
  try {
    const b = req.body;
    const result = await query(
      `INSERT INTO activities (org_id, type, subject, body, related_type, related_id, owner_id, due_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [req.user.orgId, b.type, b.subject, b.body, b.relatedType, b.relatedId, b.ownerId || req.user.id, b.dueAt]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    next(err);
  }
});

// Mark a task-type activity complete.
router.post('/:id/complete', requirePermission('activities:write', 'activities:*:own'), async (req, res, next) => {
  try {
    const result = await query(
      `UPDATE activities SET status='completed', completed_at=now() WHERE id=$1 AND org_id=$2 RETURNING *`,
      [req.params.id, req.user.orgId]
    );
    if (!result.rows[0]) throw new ApiError(404, 'not_found', 'Activity not found');
    res.json(result.rows[0]);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
