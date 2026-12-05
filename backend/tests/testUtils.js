const { v4: uuid } = require('uuid');
const jwt = require('jsonwebtoken');
const { pool } = require('../src/config/db');

async function createOrgAndUser({ role = 'sales_manager', orgId } = {}) {
  const org = orgId || uuid();
  if (!orgId) await pool.query('INSERT INTO organizations (id, name) VALUES ($1,$2)', [org, 'Test Org']);
  const userId = uuid();
  await pool.query(
    `INSERT INTO users (id, org_id, email, password_hash, name, role) VALUES ($1,$2,$3,'x','Test User',$4)`,
    [userId, org, `${userId}@test.local`, role]
  );
  const token = jwt.sign({ sub: userId, orgId: org, role }, process.env.JWT_ACCESS_SECRET, { expiresIn: '1h' });
  return { orgId: org, userId, token };
}

async function truncateAll() {
  await pool.query(`
    TRUNCATE TABLE audit_log, automation_executions, automation_rules, webhook_events, integrations,
    imports, activities, opportunity_contacts, opportunity_team_members, opportunities, pipeline_stages,
    pipelines, leads, contact_companies, contacts, companies, team_members, teams, refresh_tokens, users, organizations
    RESTART IDENTITY CASCADE
  `);
}

module.exports = { createOrgAndUser, truncateAll };
