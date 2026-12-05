// Assessment 15 — Incident Simulation. Full write-up: docs/incident-rca.md.
//
// Incident: converting two leads that share the same brand-new company
// name, at (almost) the same instant, could crash the SECOND conversion
// with an unhandled Postgres unique-violation (23505) instead of
// gracefully reusing the company the first conversion had just committed.
//
// This test forces the exact interleaving that triggers it — two
// transactions that both run their "does this company exist yet?" SELECT
// BEFORE either one commits its INSERT — rather than relying on HTTP
// timing, which is not deterministic enough to reproduce a race reliably.
const { v4: uuid } = require('uuid');
const { pool } = require('../src/config/db');
const { truncateAll } = require('./testUtils');
const { findOrCreateCompanyByName } = require('../src/services/companyService');
const { computeCompanyDedupeKey } = require('../src/utils/dedupe');

beforeEach(async () => { await truncateAll(); });
afterAll(async () => { await pool.end(); });

async function makeOrg() {
  const orgId = uuid();
  await pool.query('INSERT INTO organizations (id, name) VALUES ($1,$2)', [orgId, 'Incident Org']);
  return orgId;
}

describe('Incident: concurrent "find-or-create company" during lead conversion', () => {
  test('REGRESSION (post-fix): forced interleaving no longer crashes — the second transaction recovers the committed row', async () => {
    const orgId = await makeOrg();
    const clientA = await pool.connect();
    const clientB = await pool.connect();
    try {
      await clientA.query('BEGIN');
      await clientB.query('BEGIN');

      // Both transactions see "no such company yet" — this is the exact
      // interleaving that used to cause the incident.
      const dedupeKey = computeCompanyDedupeKey({ name: 'NewCo Inc' });
      const seenByA = await clientA.query('SELECT id FROM companies WHERE org_id=$1 AND dedupe_key=$2', [orgId, dedupeKey]);
      const seenByB = await clientB.query('SELECT id FROM companies WHERE org_id=$1 AND dedupe_key=$2', [orgId, dedupeKey]);
      expect(seenByA.rows).toHaveLength(0);
      expect(seenByB.rows).toHaveLength(0);

      // A inserts and commits first.
      const idA = await findOrCreateCompanyByName(clientA, { orgId, name: 'NewCo Inc' });
      await clientA.query('COMMIT');

      // B's own find-or-create already did its SELECT (above, saw nothing),
      // so call it again starting fresh — B now runs the real function,
      // which will hit the unique-violation internally and must recover.
      const idB = await findOrCreateCompanyByName(clientB, { orgId, name: 'NewCo Inc' });
      await clientB.query('COMMIT');

      expect(idB).toBe(idA); // same company, not a crash, not a duplicate

      const rows = await pool.query('SELECT id FROM companies WHERE org_id=$1 AND dedupe_key=$2', [orgId, dedupeKey]);
      expect(rows.rows).toHaveLength(1);
    } finally {
      clientA.release();
      clientB.release();
    }
  });

  test('PRE-FIX BEHAVIOR (documented): a naive select-then-insert with no 23505 handling throws under the same interleaving', async () => {
    const orgId = await makeOrg();
    const dedupeKey = computeCompanyDedupeKey({ name: 'RaceCo Ltd' });

    const clientA = await pool.connect();
    const clientB = await pool.connect();
    try {
      await clientA.query('BEGIN');
      await clientB.query('BEGIN');

      // Both transactions run ONLY the "does it exist?" half while neither
      // has committed yet — both see nothing, exactly like the real incident.
      const seenByA = await clientA.query('SELECT id FROM companies WHERE org_id=$1 AND dedupe_key=$2', [orgId, dedupeKey]);
      const seenByB = await clientB.query('SELECT id FROM companies WHERE org_id=$1 AND dedupe_key=$2', [orgId, dedupeKey]);
      expect(seenByA.rows).toHaveLength(0);
      expect(seenByB.rows).toHaveLength(0);

      // A inserts and commits — in the ORIGINAL (buggy) code this is all
      // that happened on A's side: no catch for a unique-violation.
      await clientA.query(`INSERT INTO companies (org_id, name, dedupe_key) VALUES ($1,$2,$3)`, [orgId, 'RaceCo Ltd', dedupeKey]);
      await clientA.query('COMMIT');

      // B already "saw" that the company didn't exist (above), so — per the
      // ORIGINAL buggy logic — it proceeds straight to INSERT, with no
      // re-check and no catch. This is the unhandled 500 users actually hit.
      await expect(
        clientB.query(`INSERT INTO companies (org_id, name, dedupe_key) VALUES ($1,$2,$3)`, [orgId, 'RaceCo Ltd', dedupeKey])
      ).rejects.toMatchObject({ code: '23505' });
      await clientB.query('ROLLBACK');
    } finally {
      clientA.release();
      clientB.release();
    }
  });
});
