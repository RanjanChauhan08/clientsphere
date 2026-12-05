// Assessment 08 evidence: webhook signature verification, idempotent event
// ingestion, and consent-gated integration connection.
const request = require('supertest');
const crypto = require('crypto');
const { createApp } = require('../src/app');
const { pool } = require('../src/config/db');
const { createOrgAndUser, truncateAll } = require('./testUtils');

const app = createApp();
beforeEach(async () => { await truncateAll(); });
afterAll(async () => { await pool.end(); });

function sign(body) {
  return crypto.createHmac('sha256', process.env.WEBHOOK_SHARED_SECRET).update(JSON.stringify(body)).digest('hex');
}

describe('External integrations & webhooks', () => {
  test('rejects a webhook with a bad/missing signature', async () => {
    const { orgId } = await createOrgAndUser();
    const body = { externalId: 'evt_1', orgId, firstName: 'Lee', email: 'lee@webhook.test' };
    const res = await request(app).post('/api/v1/webhooks/lead-capture').send(body); // no signature header
    expect(res.status).toBe(401);
  });

  test('accepts a signed lead-capture webhook and is idempotent on retry (at-least-once delivery)', async () => {
    const { orgId } = await createOrgAndUser();
    const body = { externalId: 'evt_42', orgId, firstName: 'Lee', email: 'lee42@webhook.test' };
    const signature = sign(body);

    const first = await request(app).post('/api/v1/webhooks/lead-capture').set('x-clientsphere-signature', signature).send(body);
    expect(first.status).toBe(202);
    expect(first.body.lead).toBeDefined();

    const retry = await request(app).post('/api/v1/webhooks/lead-capture').set('x-clientsphere-signature', signature).send(body);
    expect(retry.status).toBe(202);
    expect(retry.body.duplicateEvent).toBe(true);

    const leads = await pool.query('SELECT * FROM leads WHERE org_id=$1 AND email=$2', [orgId, body.email]);
    expect(leads.rows).toHaveLength(1); // retry did not create a duplicate lead
  });

  test('an integration cannot be connected without explicit consent', async () => {
    const { token } = await createOrgAndUser();
    const res = await request(app).post('/api/v1/webhooks/integrations').set('Authorization', `Bearer ${token}`).send({ type: 'email', consentGiven: false });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('consent_required');
  });
});
