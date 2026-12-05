const express = require('express');
const { z } = require('zod');
const { query } = require('../config/db');
const { validateBody } = require('../middleware/validate');
const { requirePermission } = require('../middleware/rbac');
const { ApiError } = require('../middleware/errorHandler');
const { getQueue } = require('../jobs/automationQueue');

const router = express.Router();

const ruleSchema = z.object({
  name: z.string().min(1),
  triggerType: z.enum(['record_created', 'record_updated', 'stage_changed', 'time_elapsed']),
  triggerConfig: z.record(z.any()).default({}),
  conditions: z.array(z.object({ field: z.string(), operator: z.string(), value: z.any(), source: z.enum(['entity', 'context']).optional() })).default([]),
  actions: z.array(z.object({ type: z.string() }).passthrough()).min(1),
  isActive: z.boolean().default(true),
  maxRunsPerEntity: z.number().int().min(1).max(1000).default(10),
});

router.get('/rules', requirePermission('automation:read', 'automation:*'), async (req, res, next) => {
  try {
    const result = await query('SELECT * FROM automation_rules WHERE org_id=$1 ORDER BY created_at DESC', [req.user.orgId]);
    res.json({ data: result.rows });
  } catch (err) {
    next(err);
  }
});

router.post('/rules', requirePermission('automation:*'), validateBody(ruleSchema), async (req, res, next) => {
  try {
    const b = req.body;
    const result = await query(
      `INSERT INTO automation_rules (org_id, name, trigger_type, trigger_config, conditions, actions, is_active, max_runs_per_entity)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [req.user.orgId, b.name, b.triggerType, JSON.stringify(b.triggerConfig), JSON.stringify(b.conditions), JSON.stringify(b.actions), b.isActive, b.maxRunsPerEntity]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    next(err);
  }
});

router.patch('/rules/:id', requirePermission('automation:*'), validateBody(ruleSchema.partial()), async (req, res, next) => {
  try {
    const b = req.body;
    const result = await query(
      `UPDATE automation_rules SET name=COALESCE($1,name), is_active=COALESCE($2,is_active), conditions=COALESCE($3,conditions), actions=COALESCE($4,actions)
       WHERE id=$5 AND org_id=$6 RETURNING *`,
      [b.name, b.isActive, b.conditions ? JSON.stringify(b.conditions) : null, b.actions ? JSON.stringify(b.actions) : null, req.params.id, req.user.orgId]
    );
    if (!result.rows[0]) throw new ApiError(404, 'not_found', 'Automation rule not found');
    res.json(result.rows[0]);
  } catch (err) {
    next(err);
  }
});

// Execution history — visibility into retries and the recovery path for failed jobs.
router.get('/executions', requirePermission('automation:read', 'automation:*'), async (req, res, next) => {
  try {
    const result = await query(
      `SELECT ae.* FROM automation_executions ae JOIN automation_rules r ON r.id = ae.rule_id
       WHERE r.org_id=$1 ORDER BY ae.created_at DESC LIMIT 200`,
      [req.user.orgId]
    );
    res.json({ data: result.rows });
  } catch (err) {
    next(err);
  }
});

// Controlled recovery path: re-enqueue a failed execution.
router.post('/executions/:id/retry', requirePermission('automation:*'), async (req, res, next) => {
  try {
    const execResult = await query(
      `SELECT ae.*, r.org_id FROM automation_executions ae JOIN automation_rules r ON r.id = ae.rule_id WHERE ae.id=$1`,
      [req.params.id]
    );
    const execution = execResult.rows[0];
    if (!execution) throw new ApiError(404, 'not_found', 'Execution not found');
    if (execution.org_id !== req.user.orgId) throw new ApiError(404, 'not_found', 'Execution not found');
    if (execution.status !== 'failed') throw new ApiError(409, 'not_failed', 'Only failed executions can be retried');

    const q = getQueue();
    const retryKey = `${execution.idempotency_key}_manualretry_${Date.now()}`;
    await q.add('run-rule', {
      ruleId: execution.rule_id,
      orgId: execution.org_id,
      entityType: execution.entity_type,
      entityId: execution.entity_id,
      context: {},
      idempotencyKey: retryKey,
    }, { attempts: 3, backoff: { type: 'exponential', delay: 2000 }, jobId: retryKey });

    res.status(202).json({ queued: true, idempotencyKey: retryKey });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
