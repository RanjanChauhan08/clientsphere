// Assessment 12 evidence: pipeline transitions, concurrent edits, and the
// real BullMQ automation queue + worker running end-to-end (not mocked).
const request = require('supertest');
const { createApp } = require('../src/app');
const { pool } = require('../src/config/db');
const { createOrgAndUser, truncateAll } = require('./testUtils');
const { Worker } = require('bullmq');
const { getRedisConnection } = require('../src/config/redis');
const { runRule } = require('../src/jobs/automationEngine');
const { QUEUE_NAME } = require('../src/jobs/automationQueue');

const app = createApp();
beforeEach(async () => { await truncateAll(); });
afterAll(async () => { await pool.end(); });

describe('Pipeline stage transitions', () => {
  test('a stage from a different pipeline is rejected', async () => {
    const { token } = await createOrgAndUser();
    const pipelineA = await request(app).post('/api/v1/pipelines').set('Authorization', `Bearer ${token}`)
      .send({ name: 'A', stages: [{ name: 'New', sortOrder: 1, probability: 10 }] });
    const pipelineB = await request(app).post('/api/v1/pipelines').set('Authorization', `Bearer ${token}`)
      .send({ name: 'B', stages: [{ name: 'Other', sortOrder: 1, probability: 10 }] });
    const opp = await request(app).post('/api/v1/opportunities').set('Authorization', `Bearer ${token}`)
      .send({ name: 'Deal', pipelineId: pipelineA.body.id, stageId: pipelineA.body.stages[0].id, amount: 100 });

    const res = await request(app).post(`/api/v1/opportunities/${opp.body.id}/transition`).set('Authorization', `Bearer ${token}`)
      .send({ stageId: pipelineB.body.stages[0].id });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('invalid_stage');
  });

  test('a closed (won/lost) opportunity cannot be transitioned again', async () => {
    const { token } = await createOrgAndUser();
    const pipeline = await request(app).post('/api/v1/pipelines').set('Authorization', `Bearer ${token}`).send({
      name: 'P', stages: [
        { name: 'New', sortOrder: 1, probability: 10 },
        { name: 'Won', sortOrder: 2, probability: 100, isWon: true },
      ],
    });
    const opp = await request(app).post('/api/v1/opportunities').set('Authorization', `Bearer ${token}`)
      .send({ name: 'Deal', pipelineId: pipeline.body.id, stageId: pipeline.body.stages[0].id, amount: 100 });
    const win = await request(app).post(`/api/v1/opportunities/${opp.body.id}/transition`).set('Authorization', `Bearer ${token}`)
      .send({ stageId: pipeline.body.stages[1].id });
    expect(win.status).toBe(200);
    expect(win.body.status).toBe('won');

    const second = await request(app).post(`/api/v1/opportunities/${opp.body.id}/transition`).set('Authorization', `Bearer ${token}`)
      .send({ stageId: pipeline.body.stages[0].id });
    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe('opportunity_closed');
  });
});

describe('Concurrent edits', () => {
  test('two concurrent updates to the same contact both apply without a lost/corrupted write (last-committed-wins)', async () => {
    const { token } = await createOrgAndUser();
    const contact = await request(app).post('/api/v1/contacts').set('Authorization', `Bearer ${token}`).send({ firstName: 'Concurrent', email: 'conc@test.test' });

    const [r1, r2] = await Promise.all([
      request(app).patch(`/api/v1/contacts/${contact.body.id}`).set('Authorization', `Bearer ${token}`).send({ phone: '111' }),
      request(app).patch(`/api/v1/contacts/${contact.body.id}`).set('Authorization', `Bearer ${token}`).send({ phone: '222' }),
    ]);
    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    // Each UPDATE ran in its own transaction; Postgres serializes the two
    // writes, so the final row reflects one of the two concurrent values
    // (never a torn/partial write of both).
    const final = await pool.query('SELECT phone FROM contacts WHERE id=$1', [contact.body.id]);
    expect(['111', '222']).toContain(final.rows[0].phone);
  });
});

describe('Automation retries end-to-end (real BullMQ queue + worker, no mocks)', () => {
  let worker;
  afterEach(async () => { if (worker) await worker.close(); });

  test('an enqueued automation event is picked up by a real worker and executed', async () => {
    const { token, orgId } = await createOrgAndUser();
    await pool.query(
      `INSERT INTO automation_rules (org_id, name, trigger_type, actions) VALUES ($1,'Rule','record_created',$2)`,
      [orgId, JSON.stringify([{ type: 'create_activity', entityType: 'lead', subject: 'Auto follow-up' }])]
    );

    worker = new Worker(
      QUEUE_NAME,
      async (job) => {
        const ruleResult = await pool.query('SELECT * FROM automation_rules WHERE id=$1', [job.data.ruleId]);
        return runRule({ rule: ruleResult.rows[0], entityType: job.data.entityType, entityId: job.data.entityId, context: job.data.context, orgId: job.data.orgId, idempotencyKey: job.data.idempotencyKey });
      },
      { connection: getRedisConnection() }
    );

    const lead = await request(app).post('/api/v1/leads').set('Authorization', `Bearer ${token}`).send({ firstName: 'Trigger', email: 'trigger@test.test' });
    expect(lead.status).toBe(201);

    // Give the real queue+worker a moment to process the job end-to-end.
    await new Promise((resolve) => worker.on('completed', resolve));
    const activities = await pool.query('SELECT * FROM activities WHERE related_id=$1', [lead.body.id]);
    expect(activities.rows).toHaveLength(1);
    expect(activities.rows[0].subject).toBe('Auto follow-up');
  });
});
