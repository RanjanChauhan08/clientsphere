const express = require('express');
const { z } = require('zod');
const { query, withTransaction } = require('../config/db');
const { validateBody, validateQuery } = require('../middleware/validate');
const { requirePermission } = require('../middleware/rbac');
const { parsePagination, paginatedResponse, paginationSchema } = require('../utils/pagination');
const { recordAudit } = require('../services/auditService');
const { buildVisibilityScope } = require('../services/visibilityScope');
const { ApiError } = require('../middleware/errorHandler');
const { enqueueAutomationEvent } = require('../jobs/automationQueue');

const router = express.Router();

const opportunitySchema = z.object({
  name: z.string().min(1),
  companyId: z.string().uuid().optional(),
  primaryContactId: z.string().uuid().optional(),
  pipelineId: z.string().uuid(),
  stageId: z.string().uuid(),
  amount: z.number().min(0).default(0),
  expectedCloseDate: z.string().optional(),
  ownerId: z.string().uuid().optional(),
  teamId: z.string().uuid().optional(),
  collaboratorIds: z.array(z.string().uuid()).optional(),
});

router.get('/', requirePermission('opportunities:read'), validateQuery(paginationSchema.extend({ stageId: z.string().uuid().optional(), status: z.string().optional() })), async (req, res, next) => {
  try {
    const { page, pageSize, offset } = parsePagination(req.query);
    const filters = [];
    const baseParams = [req.user.orgId];
    if (req.query.stageId) {
      baseParams.push(req.query.stageId);
      filters.push(`o.stage_id = $${baseParams.length}`);
    }
    if (req.query.status) {
      baseParams.push(req.query.status);
      filters.push(`o.status = $${baseParams.length}`);
    }
    const filterClause = filters.length ? `AND ${filters.join(' AND ')}` : '';
    const scope = await buildVisibilityScope(req.user, 'o', baseParams.length);
    const listParams = [...baseParams, ...scope.params, pageSize, offset];
    const result = await query(
      `SELECT o.* FROM opportunities o WHERE o.org_id=$1 ${filterClause} ${scope.clause}
       ORDER BY o.created_at DESC LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
      listParams
    );
    const countResult = await query(`SELECT count(*) FROM opportunities o WHERE o.org_id=$1 ${filterClause} ${scope.clause}`, [...baseParams, ...scope.params]);
    res.json(paginatedResponse(result.rows, Number(countResult.rows[0].count), page, pageSize));
  } catch (err) {
    next(err);
  }
});

router.post('/', requirePermission('opportunities:write:own', 'opportunities:*'), validateBody(opportunitySchema), async (req, res, next) => {
  try {
    const b = req.body;
    const created = await withTransaction(async (client) => {
      const result = await client.query(
        `INSERT INTO opportunities (org_id, name, company_id, primary_contact_id, pipeline_id, stage_id, amount, expected_close_date, owner_id, team_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
        [req.user.orgId, b.name, b.companyId, b.primaryContactId, b.pipelineId, b.stageId, b.amount, b.expectedCloseDate, b.ownerId || req.user.id, b.teamId]
      );
      const opp = result.rows[0];
      for (const userId of b.collaboratorIds || []) {
        await client.query('INSERT INTO opportunity_team_members (opportunity_id, user_id, role) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [opp.id, userId, 'collaborator']);
      }
      await recordAudit({ orgId: req.user.orgId, actorId: req.user.id, entityType: 'opportunity', entityId: opp.id, action: 'create', after: opp }, client);
      return opp;
    });
    await enqueueAutomationEvent({ orgId: req.user.orgId, triggerType: 'record_created', entityType: 'opportunity', entityId: created.id });
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

/** Dedicated stage-transition endpoint so the Kanban board has one clear, auditable action. */
router.post('/:id/transition', requirePermission('opportunities:write:own', 'opportunities:*'), validateBody(z.object({ stageId: z.string().uuid() })), async (req, res, next) => {
  try {
    const existingResult = await query(
      `SELECT o.*, s.is_won, s.is_lost FROM opportunities o JOIN pipeline_stages s ON s.id = o.stage_id WHERE o.id=$1 AND o.org_id=$2`,
      [req.params.id, req.user.orgId]
    );
    const existing = existingResult.rows[0];
    if (!existing) throw new ApiError(404, 'not_found', 'Opportunity not found');
    if (existing.status !== 'open') throw new ApiError(409, 'opportunity_closed', 'Cannot move a closed opportunity between stages');

    const newStageResult = await query('SELECT * FROM pipeline_stages WHERE id=$1 AND pipeline_id=$2', [req.body.stageId, existing.pipeline_id]);
    const newStage = newStageResult.rows[0];
    if (!newStage) throw new ApiError(400, 'invalid_stage', 'Stage does not belong to this opportunity\'s pipeline');

    const status = newStage.is_won ? 'won' : newStage.is_lost ? 'lost' : 'open';
    const updated = await withTransaction(async (client) => {
      const result = await client.query(
        `UPDATE opportunities SET stage_id=$1, status=$2, closed_at = CASE WHEN $2 <> 'open' THEN now() ELSE NULL END, updated_at=now() WHERE id=$3 RETURNING *`,
        [newStage.id, status, existing.id]
      );
      await recordAudit({ orgId: req.user.orgId, actorId: req.user.id, entityType: 'opportunity', entityId: existing.id, action: 'stage_transition', before: { stageId: existing.stage_id }, after: { stageId: newStage.id, status } }, client);
      return result.rows[0];
    });
    await enqueueAutomationEvent({ orgId: req.user.orgId, triggerType: 'stage_changed', entityType: 'opportunity', entityId: updated.id, context: { fromStageId: existing.stage_id, toStageId: newStage.id } });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

router.get('/:id', requirePermission('opportunities:read'), async (req, res, next) => {
  try {
    const result = await query(
      `SELECT o.*, COALESCE(json_agg(DISTINCT otm.user_id) FILTER (WHERE otm.user_id IS NOT NULL), '[]') AS collaborator_ids
       FROM opportunities o LEFT JOIN opportunity_team_members otm ON otm.opportunity_id = o.id
       WHERE o.id=$1 AND o.org_id=$2 GROUP BY o.id`,
      [req.params.id, req.user.orgId]
    );
    if (!result.rows[0]) throw new ApiError(404, 'not_found', 'Opportunity not found');
    res.json(result.rows[0]);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
