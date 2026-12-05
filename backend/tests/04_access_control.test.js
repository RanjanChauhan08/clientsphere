// Assessment 04 evidence: team-scoped visibility + field-level restriction.
const request = require('supertest');
const { createApp } = require('../src/app');
const { pool } = require('../src/config/db');
const { createOrgAndUser, truncateAll } = require('./testUtils');
const { redactRestrictedFields } = require('../src/middleware/rbac');

const app = createApp();
beforeEach(async () => { await truncateAll(); });
afterAll(async () => { await pool.end(); });

describe('Access control & team visibility', () => {
  test('a sales_rep only sees opportunities they own, not a teammate\'s', async () => {
    const manager = await createOrgAndUser({ role: 'sales_manager' });
    const repA = await createOrgAndUser({ role: 'sales_rep', orgId: manager.orgId });
    const repB = await createOrgAndUser({ role: 'sales_rep', orgId: manager.orgId });

    const pipeline = await request(app).post('/api/v1/pipelines').set('Authorization', `Bearer ${manager.token}`)
      .send({ name: 'P1', stages: [{ name: 'New', sortOrder: 1, probability: 10 }] });
    const stageId = pipeline.body.stages[0].id;

    await request(app).post('/api/v1/opportunities').set('Authorization', `Bearer ${repA.token}`)
      .send({ name: 'Deal A', pipelineId: pipeline.body.id, stageId, amount: 1000, ownerId: repA.userId });
    await request(app).post('/api/v1/opportunities').set('Authorization', `Bearer ${repB.token}`)
      .send({ name: 'Deal B', pipelineId: pipeline.body.id, stageId, amount: 2000, ownerId: repB.userId });

    const repAView = await request(app).get('/api/v1/opportunities').set('Authorization', `Bearer ${repA.token}`);
    expect(repAView.body.data).toHaveLength(1);
    expect(repAView.body.data[0].name).toBe('Deal A');

    const managerView = await request(app).get('/api/v1/opportunities').set('Authorization', `Bearer ${manager.token}`);
    expect(managerView.body.data).toHaveLength(2);
  });

  test('support_user role has restricted field visibility (amount redacted)', () => {
    const redacted = redactRestrictedFields('support_user', { id: 1, name: 'x', amount: 5000 });
    expect(redacted.amount).toBeUndefined();
    const unredacted = redactRestrictedFields('sales_manager', { id: 1, name: 'x', amount: 5000 });
    expect(unredacted.amount).toBe(5000);
  });

  test('a marketing_user is forbidden from deleting a company (coarse RBAC)', async () => {
    const marketer = await createOrgAndUser({ role: 'marketing_user' });
    const company = await pool.query('INSERT INTO companies (org_id, name) VALUES ($1,$2) RETURNING id', [marketer.orgId, 'X']);
    const res = await request(app).delete(`/api/v1/companies/${company.rows[0].id}`).set('Authorization', `Bearer ${marketer.token}`);
    expect(res.status).toBe(403);
  });
});
