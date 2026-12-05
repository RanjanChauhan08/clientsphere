// Assessment 03 evidence: M2M relationships, dedupe keys, and audit history.
const request = require('supertest');
const { createApp } = require('../src/app');
const { pool } = require('../src/config/db');
const { createOrgAndUser, truncateAll } = require('./testUtils');

const app = createApp();
beforeEach(async () => { await truncateAll(); });
afterAll(async () => { await pool.end(); });

describe('Relational model: dedupe + audit history', () => {
  test('creating a duplicate lead (same email) is rejected with 409', async () => {
    const { token } = await createOrgAndUser();
    const first = await request(app).post('/api/v1/leads').set('Authorization', `Bearer ${token}`).send({ firstName: 'Sam', email: 'sam@dup.test' });
    expect(first.status).toBe(201);
    const dup = await request(app).post('/api/v1/leads').set('Authorization', `Bearer ${token}`).send({ firstName: 'Samuel', email: 'sam@dup.test' });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('duplicate_lead');
  });

  test('every create/update is recorded in the audit log with before/after state', async () => {
    const { token, orgId } = await createOrgAndUser();
    const create = await request(app).post('/api/v1/companies').set('Authorization', `Bearer ${token}`).send({ name: 'Audit Co' });
    await request(app).patch(`/api/v1/companies/${create.body.id}`).set('Authorization', `Bearer ${token}`).send({ industry: 'Finance' });

    const log = await pool.query('SELECT * FROM audit_log WHERE org_id=$1 AND entity_id=$2 ORDER BY created_at', [orgId, create.body.id]);
    expect(log.rows).toHaveLength(2);
    expect(log.rows[0].action).toBe('create');
    expect(log.rows[1].action).toBe('update');
    expect(log.rows[1].before.industry).toBeNull();
    expect(log.rows[1].after.industry).toBe('Finance');
  });

  test('a contact associated with two companies preserves both relationships independently', async () => {
    const { token } = await createOrgAndUser();
    const companyA = await request(app).post('/api/v1/companies').set('Authorization', `Bearer ${token}`).send({ name: 'Co A' });
    const companyB = await request(app).post('/api/v1/companies').set('Authorization', `Bearer ${token}`).send({ name: 'Co B' });
    const contact = await request(app).post('/api/v1/contacts').set('Authorization', `Bearer ${token}`)
      .send({ firstName: 'Multi', email: 'multi@test.test', companyIds: [companyA.body.id, companyB.body.id] });

    const companyAView = await request(app).get(`/api/v1/companies/${companyA.body.id}`).set('Authorization', `Bearer ${token}`);
    const companyBView = await request(app).get(`/api/v1/companies/${companyB.body.id}`).set('Authorization', `Bearer ${token}`);
    expect(companyAView.body.contacts.map((c) => c.contactId)).toContain(contact.body.id);
    expect(companyBView.body.contacts.map((c) => c.contactId)).toContain(contact.body.id);
  });
});
