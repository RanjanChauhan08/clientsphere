// Assessment 07 evidence: automation engine — conditions, actions, idempotent
// retries, and the infinite-loop safeguard (max_runs_per_entity).
const { pool } = require('../src/config/db');
const { runRule } = require('../src/jobs/automationEngine');
const { truncateAll } = require('./testUtils');
const { v4: uuid } = require('uuid');

beforeEach(async () => { await truncateAll(); });
afterAll(async () => { await pool.end(); });

async function makeOrgLeadRule(overrides = {}) {
  const orgId = uuid();
  await pool.query('INSERT INTO organizations (id, name) VALUES ($1,$2)', [orgId, 'Automation Org']);
  const lead = await pool.query(
    `INSERT INTO leads (org_id, first_name, email, status) VALUES ($1,'Auto','auto@test.test','new') RETURNING *`,
    [orgId]
  );
  const rule = await pool.query(
    `INSERT INTO automation_rules (org_id, name, trigger_type, conditions, actions, max_runs_per_entity)
     VALUES ($1,'Welcome task','record_created',$2,$3,$4) RETURNING *`,
    [
      orgId,
      JSON.stringify(overrides.conditions || []),
      JSON.stringify(overrides.actions || [{ type: 'create_activity', entityType: 'lead', subject: 'Welcome call', dueInMinutes: 60 }]),
      overrides.maxRuns || 10,
    ]
  );
  return { orgId, lead: lead.rows[0], rule: rule.rows[0] };
}

describe('Automation engine', () => {
  test('executes actions and records a successful, idempotent execution', async () => {
    const { orgId, lead, rule } = await makeOrgLeadRule();
    const idempotencyKey = `${rule.id}:lead:${lead.id}:test`;
    const result = await runRule({ rule, entityType: 'lead', entityId: lead.id, context: {}, orgId, idempotencyKey });
    expect(result.success).toBe(true);

    const activities = await pool.query('SELECT * FROM activities WHERE related_id=$1', [lead.id]);
    expect(activities.rows).toHaveLength(1);
    expect(activities.rows[0].subject).toBe('Welcome call');

    // Re-running with the SAME idempotency key must not create a second activity.
    const second = await runRule({ rule, entityType: 'lead', entityId: lead.id, context: {}, orgId, idempotencyKey });
    expect(second.skipped).toBe(true);
    expect(second.reason).toBe('already_executed');
    const activitiesAfter = await pool.query('SELECT * FROM activities WHERE related_id=$1', [lead.id]);
    expect(activitiesAfter.rows).toHaveLength(1);
  });

  test('conditions gate execution: non-matching condition skips the rule', async () => {
    const { orgId, lead, rule } = await makeOrgLeadRule({ conditions: [{ field: 'status', operator: 'equals', value: 'qualified' }] });
    const result = await runRule({ rule, entityType: 'lead', entityId: lead.id, context: {}, orgId, idempotencyKey: `${rule.id}:${lead.id}:a` });
    expect(result.skipped).toBe(true);
    expect(result.reason).toBe('conditions_not_met');
  });

  test('loop safeguard: stops after max_runs_per_entity successful executions', async () => {
    const { orgId, lead, rule } = await makeOrgLeadRule({ maxRuns: 2 });
    for (let i = 0; i < 2; i += 1) {
      // eslint-disable-next-line no-await-in-loop
      await runRule({ rule, entityType: 'lead', entityId: lead.id, context: {}, orgId, idempotencyKey: `${rule.id}:${lead.id}:run${i}` });
    }
    const third = await runRule({ rule, entityType: 'lead', entityId: lead.id, context: {}, orgId, idempotencyKey: `${rule.id}:${lead.id}:run2` });
    expect(third.skipped).toBe(true);
    expect(third.reason).toBe('loop_safeguard');
  });

  test('an unknown action type fails the execution and records the error for recovery', async () => {
    const { orgId, lead, rule } = await makeOrgLeadRule({ actions: [{ type: 'not_a_real_action' }] });
    await expect(
      runRule({ rule, entityType: 'lead', entityId: lead.id, context: {}, orgId, idempotencyKey: `${rule.id}:${lead.id}:failcase` })
    ).rejects.toThrow();
    const exec = await pool.query('SELECT * FROM automation_executions WHERE rule_id=$1', [rule.id]);
    expect(exec.rows[0].status).toBe('failed');
    expect(exec.rows[0].error).toMatch(/Unknown action type/);
  });
});
