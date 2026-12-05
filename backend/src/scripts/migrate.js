require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');

async function main() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
    const dir = [
      path.join(__dirname, '..', '..', 'database', 'migrations'), // Docker image: /app/database
      path.join(__dirname, '..', '..', '..', 'database', 'migrations'), // repo checkout: <root>/database
    ].find((d) => fs.existsSync(d));
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
  await pool.query(`CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ DEFAULT now())`);
  for (const file of files) {
    const already = await pool.query('SELECT 1 FROM schema_migrations WHERE name=$1', [file]);
    if (already.rows.length) {
      console.log(`[migrate] skip (already applied): ${file}`);
      continue;
    }
    const sql = fs.readFileSync(path.join(dir, file), 'utf-8');
    console.log(`[migrate] applying: ${file}`);
    await pool.query(sql);
    await pool.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file]);
  }
  await pool.end();
  console.log('[migrate] done');
}

main().catch((err) => {
  console.error('[migrate] failed:', err);
  process.exit(1);
});
