// Assessment 05/06 evidence: a REAL cross-service integration test. This
// calls the actual Python intelligence service (no mocks) — it must be
// running at INTELLIGENCE_SERVICE_URL (see docker-compose.yml / README).
const request = require('supertest');
const { createApp } = require('../src/app');
const { pool } = require('../src/config/db');
const { createOrgAndUser, truncateAll } = require('./testUtils');

const app = createApp();
beforeEach(async () => { await truncateAll(); });
afterAll(async () => { await pool.end(); });

const CSV = `first_name,last_name,email,phone,company_name,source
Priya,Shah,priya@acme.com,555-100,Acme Corp,referral
,NoFirst,bad@acme.com,,,
Dev,Patel,not-an-email,555-200,BizCo,webinar
`;

describe('CSV import -> Python normalization -> Express transactional insert', () => {
  test('imports valid rows, reports invalid rows, and scores leads via the intelligence service', async () => {
    const { token, orgId } = await createOrgAndUser();
    const res = await request(app)
      .post('/api/v1/imports/leads')
      .set('Authorization', `Bearer ${token}`)
      .attach('file', Buffer.from(CSV), 'leads.csv');

    expect(res.status).toBe(201);
    expect(res.body.success_rows).toBe(1);
    expect(res.body.failed_rows).toBe(2); // missing first_name AND invalid email

    const leads = await pool.query('SELECT * FROM leads WHERE org_id=$1', [orgId]);
    expect(leads.rows).toHaveLength(1);
    expect(leads.rows[0].email).toBe('priya@acme.com');
    expect(Number(leads.rows[0].score)).toBeGreaterThan(0); // real score from the Python service
  });

  test('a lead can be re-scored on demand via the intelligence service', async () => {
    const { token } = await createOrgAndUser();
    const lead = await request(app).post('/api/v1/leads').set('Authorization', `Bearer ${token}`)
      .send({ firstName: 'Score', email: 'score@biz.com', companyName: 'Biz', source: 'referral' });
    const scored = await request(app).post(`/api/v1/leads/${lead.body.id}/score`).set('Authorization', `Bearer ${token}`);
    expect(scored.status).toBe(200);
    expect(Number(scored.body.score)).toBeGreaterThan(0);
    expect(scored.body.score_factors).toHaveProperty('source_weight');
  });
});
