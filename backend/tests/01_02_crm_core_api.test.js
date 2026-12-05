// Assessment 01/02 evidence: CRM CRUD APIs enforce validation, auth, and
// expected business behavior server-side (not just in the UI).
const request = require('supertest');
const { createApp } = require('../src/app');
const { pool } = require('../src/config/db');
const { createOrgAndUser, truncateAll } = require('./testUtils');

const app = createApp();

beforeEach(async () => { await truncateAll(); });
afterAll(async () => { await pool.end(); });

describe('Companies & Contacts CRUD API', () => {
  test('rejects unauthenticated requests (401)', async () => {
    const res = await request(app).get('/api/v1/companies');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('unauthenticated');
  });

  test('rejects invalid input with a safe 400, not a stack trace', async () => {
    const { token } = await createOrgAndUser();
    const res = await request(app).post('/api/v1/companies').set('Authorization', `Bearer ${token}`).send({});
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('validation_error');
    expect(res.body.error.message).not.toMatch(/at Object|node_modules/); // no stack leakage
  });

  test('main success path: create, read, update, delete a company', async () => {
    const { token } = await createOrgAndUser();
    const create = await request(app).post('/api/v1/companies').set('Authorization', `Bearer ${token}`).send({ name: 'Initech', domain: 'initech.test' });
    expect(create.status).toBe(201);
    const id = create.body.id;

    const get = await request(app).get(`/api/v1/companies/${id}`).set('Authorization', `Bearer ${token}`);
    expect(get.status).toBe(200);
    expect(get.body.name).toBe('Initech');

    const update = await request(app).patch(`/api/v1/companies/${id}`).set('Authorization', `Bearer ${token}`).send({ industry: 'Software' });
    expect(update.status).toBe(200);
    expect(update.body.industry).toBe('Software');

    const del = await request(app).delete(`/api/v1/companies/${id}`).set('Authorization', `Bearer ${token}`);
    expect(del.status).toBe(204);
    const getAfterDelete = await request(app).get(`/api/v1/companies/${id}`).set('Authorization', `Bearer ${token}`);
    expect(getAfterDelete.status).toBe(404);
  });

  test('contact can be linked to multiple companies (many-to-many)', async () => {
    const { token } = await createOrgAndUser();
    const c1 = await request(app).post('/api/v1/companies').set('Authorization', `Bearer ${token}`).send({ name: 'Company A' });
    const c2 = await request(app).post('/api/v1/companies').set('Authorization', `Bearer ${token}`).send({ name: 'Company B' });
    const contact = await request(app).post('/api/v1/contacts').set('Authorization', `Bearer ${token}`)
      .send({ firstName: 'Ana', lastName: 'Lee', email: 'ana@example.test', companyIds: [c1.body.id, c2.body.id] });
    expect(contact.status).toBe(201);
    const fetched = await request(app).get(`/api/v1/contacts/${contact.body.id}`).set('Authorization', `Bearer ${token}`);
    expect(fetched.body.companies).toHaveLength(2);
  });

  test('boundary case: a sales_rep cannot edit a contact owned by someone else', async () => {
    const owner = await createOrgAndUser({ role: 'sales_manager' });
    const rep = await createOrgAndUser({ role: 'sales_rep', orgId: owner.orgId });
    const contact = await request(app).post('/api/v1/contacts').set('Authorization', `Bearer ${owner.token}`)
      .send({ firstName: 'Owned', email: 'owned@example.test', ownerId: owner.userId });
    const attempt = await request(app).patch(`/api/v1/contacts/${contact.body.id}`).set('Authorization', `Bearer ${rep.token}`).send({ firstName: 'Hacked' });
    expect(attempt.status).toBe(403);
  });
});
