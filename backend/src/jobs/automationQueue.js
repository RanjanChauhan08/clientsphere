const { Queue } = require('bullmq');
const crypto = require('crypto');
const { getRedisConnection } = require('../config/redis');

const QUEUE_NAME = 'automation';
let queue;
function getQueue() {
  if (!queue) queue = new Queue(QUEUE_NAME, { connection: getRedisConnection() });
  return queue;
}

function buildIdempotencyKey({ ruleId, entityType, entityId, triggerType, context }) {
  const hash = crypto.createHash('sha256').update(JSON.stringify({ ruleId, entityType, entityId, triggerType, context: context || {} })).digest('hex').slice(0, 16);
  return `${ruleId}_${entityType}_${entityId}_${hash}`;
}

/**
 * Called by domain routes whenever something happens that automation rules
 * might care about (record created, stage changed, etc). Looks up matching
 * active rules for the org and enqueues one retry-safe, idempotent job per
 * matching rule. Delayed (time_elapsed) rules are scheduled with a BullMQ
 * delay instead of running immediately.
 */
async function enqueueAutomationEvent({ orgId, triggerType, entityType, entityId, context }) {
  const { query } = require('../config/db');
  const rulesResult = await query(
    `SELECT * FROM automation_rules WHERE org_id=$1 AND trigger_type=$2 AND is_active=true`,
    [orgId, triggerType]
  );
  const q = getQueue();
  for (const rule of rulesResult.rows) {
    const idempotencyKey = buildIdempotencyKey({ ruleId: rule.id, entityType, entityId, triggerType, context });
    const delayMs = (rule.trigger_config && rule.trigger_config.delayMinutes ? rule.trigger_config.delayMinutes : 0) * 60 * 1000;
    await q.add(
      'run-rule',
      { ruleId: rule.id, orgId, entityType, entityId, triggerType, context: context || {}, idempotencyKey },
      {
        delay: delayMs,
        attempts: 3,
        backoff: { type: 'exponential', delay: 2000 },
        removeOnComplete: 500,
        removeOnFail: 1000,
        jobId: idempotencyKey, // BullMQ dedupes on jobId while the job is active/delayed/waiting
      }
    );
  }
}

module.exports = { enqueueAutomationEvent, getQueue, buildIdempotencyKey, QUEUE_NAME };
