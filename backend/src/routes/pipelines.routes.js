const express = require('express');
const { z } = require('zod');
const { query, withTransaction } = require('../config/db');
const { validateBody } = require('../middleware/validate');
const { requirePermission } = require('../middleware/rbac');
const { ApiError } = require('../middleware/errorHandler');

const router = express.Router();

const stageSchema = z.object({ name: z.string().min(1), sortOrder: z.number().int(), probability: z.number().min(0).max(100), isWon: z.boolean().optional(), isLost: z.boolean().optional() });
const pipelineSchema = z.object({ name: z.string().min(1), isDefault: z.boolean().optional(), stages: z.array(stageSchema).min(1) });

router.get('/', requirePermission('opportunities:read'), async (req, res, next) => {
  try {
    const result = await query(
      `SELECT p.*, COALESCE(json_agg(json_build_object('id', s.id, 'name', s.name, 'sortOrder', s.sort_order, 'probability', s.probability, 'isWon', s.is_won, 'isLost', s.is_lost) ORDER BY s.sort_order) FILTER (WHERE s.id IS NOT NULL), '[]') AS stages
       FROM pipelines p LEFT JOIN pipeline_stages s ON s.pipeline_id = p.id
       WHERE p.org_id=$1 GROUP BY p.id ORDER BY p.is_default DESC`,
      [req.user.orgId]
    );
    res.json({ data: result.rows });
  } catch (err) {
    next(err);
  }
});

router.post('/', requirePermission('opportunities:*'), validateBody(pipelineSchema), async (req, res, next) => {
  try {
    const { name, isDefault, stages } = req.body;
    const created = await withTransaction(async (client) => {
      const pipelineResult = await client.query('INSERT INTO pipelines (org_id, name, is_default) VALUES ($1,$2,$3) RETURNING *', [req.user.orgId, name, !!isDefault]);
      const pipeline = pipelineResult.rows[0];
      const stageRows = [];
      for (const s of stages) {
        const stageResult = await client.query(
          'INSERT INTO pipeline_stages (pipeline_id, name, sort_order, probability, is_won, is_lost) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *',
          [pipeline.id, s.name, s.sortOrder, s.probability, !!s.isWon, !!s.isLost]
        );
        stageRows.push(stageResult.rows[0]);
      }
      return { ...pipeline, stages: stageRows };
    });
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
