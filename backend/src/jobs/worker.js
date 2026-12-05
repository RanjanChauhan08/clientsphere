require('dotenv').config();
const { Worker } = require('bullmq');
const { getRedisConnection } = require('../config/redis');
const { query } = require('../config/db');
const { runRule } = require('./automationEngine');
const { QUEUE_NAME } = require('./automationQueue');

const worker = new Worker(
  QUEUE_NAME,
  async (job) => {
    const { ruleId, orgId, entityType, entityId, context, idempotencyKey } = job.data;
    const ruleResult = await query('SELECT * FROM automation_rules WHERE id=$1 AND is_active=true', [ruleId]);
    const rule = ruleResult.rows[0];
    if (!rule) return { skipped: true, reason: 'rule_inactive_or_deleted' };
    return runRule({ rule, entityType, entityId, context, orgId, idempotencyKey });
  },
  { connection: getRedisConnection(), concurrency: 5 }
);

worker.on('failed', (job, err) => {
  // eslint-disable-next-line no-console
  console.error(`[automation-worker] job ${job?.id} failed (attempt ${job?.attemptsMade}):`, err.message);
});

worker.on('completed', (job, result) => {
  // eslint-disable-next-line no-console
  console.log(`[automation-worker] job ${job.id} completed:`, result);
});

// eslint-disable-next-line no-console
console.log('[automation-worker] listening for jobs on queue:', QUEUE_NAME);

module.exports = worker;
