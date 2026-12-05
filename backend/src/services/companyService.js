const { computeCompanyDedupeKey } = require('../utils/dedupe');

/**
 * Find-or-create a company by name, used by lead conversion (and anywhere
 * else that needs "the company for this name, creating it if new").
 *
 * INCIDENT FIX (see docs/incident-rca.md): under concurrent conversion of
 * two leads that share the same new company name, two transactions can
 * both run the "not found" SELECT before either COMMITs its INSERT. The
 * second transaction's INSERT then hits the `companies_dedupe_uidx`
 * unique constraint (Postgres error code 23505) instead of silently
 * finding the row — because it genuinely didn't exist yet when it looked.
 * We catch exactly that error and re-SELECT, which by then sees the row
 * the other transaction committed. This makes the operation safe under
 * concurrency without taking an explicit table lock.
 */
async function findOrCreateCompanyByName(client, { orgId, name, ownerId, actorId }) {
  const dedupeKey = computeCompanyDedupeKey({ name });
  const existing = await client.query('SELECT id FROM companies WHERE org_id=$1 AND dedupe_key=$2', [orgId, dedupeKey]);
  if (existing.rows.length) return existing.rows[0].id;

  try {
    const inserted = await client.query(
      `INSERT INTO companies (org_id, name, dedupe_key, owner_id, created_by) VALUES ($1,$2,$3,$4,$5) RETURNING id`,
      [orgId, name, dedupeKey, ownerId, actorId]
    );
    return inserted.rows[0].id;
  } catch (err) {
    if (err.code === '23505') {
      // Lost the race: another concurrent transaction committed the same
      // company between our SELECT and our INSERT. Recover gracefully by
      // reading what it created, instead of surfacing a 500 to the user.
      const recovered = await client.query('SELECT id FROM companies WHERE org_id=$1 AND dedupe_key=$2', [orgId, dedupeKey]);
      if (recovered.rows.length) return recovered.rows[0].id;
    }
    throw err;
  }
}

module.exports = { findOrCreateCompanyByName };
