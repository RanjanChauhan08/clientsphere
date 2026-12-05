const { query } = require('../config/db');

const ENTITY_TABLES = { lead: 'leads', contact: 'contacts', company: 'companies', opportunity: 'opportunities' };

async function fetchEntity(entityType, entityId) {
  const table = ENTITY_TABLES[entityType];
  if (!table) return null;
  const result = await query(`SELECT * FROM ${table} WHERE id=$1`, [entityId]);
  return result.rows[0] || null;
}

function getByPath(obj, path) {
  return path.split('.').reduce((acc, key) => (acc == null ? acc : acc[key]), obj);
}

const OPERATORS = {
  equals: (a, b) => a === b,
  not_equals: (a, b) => a !== b,
  contains: (a, b) => typeof a === 'string' && a.includes(b),
  greater_than: (a, b) => Number(a) > Number(b),
  less_than: (a, b) => Number(a) < Number(b),
  is_empty: (a) => a === null || a === undefined || a === '',
};

function evaluateConditions(conditions, entity, context) {
  if (!Array.isArray(conditions) || conditions.length === 0) return true;
  return conditions.every((cond) => {
    const op = OPERATORS[cond.operator];
    if (!op) return false;
    const value = cond.source === 'context' ? getByPath(context, cond.field) : getByPath(entity, cond.field);
    return op(value, cond.value);
  });
}

async function executeAction(action, entity, { orgId, actorId }) {
  switch (action.type) {
    case 'create_activity': {
      await query(
        `INSERT INTO activities (org_id, type, subject, body, related_type, related_id, owner_id, due_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7, $8::timestamptz)`,
        [
          orgId,
          action.activityType || 'task',
          action.subject || 'Automated follow-up',
          action.body || null,
          action.entityType,
          entity.id,
          entity.owner_id || actorId,
          action.dueInMinutes ? new Date(Date.now() + action.dueInMinutes * 60000).toISOString() : null,
        ]
      );
      return { ok: true };
    }
    case 'update_field': {
      const table = ENTITY_TABLES[action.entityType];
      if (!table || !action.field) throw new Error('update_field action missing table/field');
      // Field name is validated against an allowlist to prevent SQL injection via rule config.
      const allowedFields = ['status', 'owner_id', 'score'];
      if (!allowedFields.includes(action.field)) throw new Error(`Field '${action.field}' is not allowed in automation actions`);
      await query(`UPDATE ${table} SET ${action.field} = $1, updated_at = now() WHERE id = $2`, [action.value, entity.id]);
      return { ok: true };
    }
    case 'webhook': {
      // Real outbound calls are mocked in this learning project; we log the
      // intended call so behavior is observable and testable without a real endpoint.
      return { ok: true, mocked: true, url: action.url, payload: { entityId: entity.id } };
    }
    default:
      throw new Error(`Unknown action type: ${action.type}`);
  }
}

/**
 * Runs one automation rule against one entity. Enforces the loop safeguard
 * (max_runs_per_entity) and records every attempt in automation_executions
 * so retries are idempotent (unique idempotency_key) and failures are visible.
 */
async function runRule({ rule, entityType, entityId, context, orgId, idempotencyKey }) {
  const already = await query('SELECT id, status FROM automation_executions WHERE idempotency_key=$1', [idempotencyKey]);
  if (already.rows.length && already.rows[0].status === 'success') {
    return { skipped: true, reason: 'already_executed' };
  }

  const runCount = await query(
    `SELECT count(*) FROM automation_executions WHERE rule_id=$1 AND entity_id=$2 AND status='success'`,
    [rule.id, entityId]
  );
  if (Number(runCount.rows[0].count) >= rule.max_runs_per_entity) {
    await query(
      `INSERT INTO automation_executions (rule_id, entity_type, entity_id, status, error, idempotency_key, executed_at)
       VALUES ($1,$2,$3,'failed',$4,$5,now()) ON CONFLICT (idempotency_key) DO NOTHING`,
      [rule.id, entityType, entityId, 'max_runs_per_entity safeguard reached (loop prevention)', idempotencyKey]
    );
    return { skipped: true, reason: 'loop_safeguard' };
  }

  const entity = await fetchEntity(entityType, entityId);
  if (!entity) return { skipped: true, reason: 'entity_not_found' };

  if (!evaluateConditions(rule.conditions, entity, context)) {
    return { skipped: true, reason: 'conditions_not_met' };
  }

  try {
    for (const action of rule.actions) {
      // eslint-disable-next-line no-await-in-loop
      await executeAction(action, entity, { orgId, actorId: null });
    }
    await query(
      `INSERT INTO automation_executions (rule_id, entity_type, entity_id, status, idempotency_key, executed_at)
       VALUES ($1,$2,$3,'success',$4,now())
       ON CONFLICT (idempotency_key) DO UPDATE SET status='success', executed_at=now()`,
      [rule.id, entityType, entityId, idempotencyKey]
    );
    return { success: true };
  } catch (err) {
    await query(
      `INSERT INTO automation_executions (rule_id, entity_type, entity_id, status, error, idempotency_key, executed_at)
       VALUES ($1,$2,$3,'failed',$4,$5,now())
       ON CONFLICT (idempotency_key) DO UPDATE SET status='failed', error=$4, attempt = automation_executions.attempt + 1, executed_at=now()`,
      [rule.id, entityType, entityId, err.message, idempotencyKey]
    );
    throw err; // let BullMQ retry with backoff
  }
}

module.exports = { runRule, evaluateConditions, fetchEntity };
