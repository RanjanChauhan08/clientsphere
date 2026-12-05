require('dotenv').config();
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const { Pool } = require('pg');

async function main() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const sqlPath = path.join(__dirname, '..', '..', '..', 'database', 'seed', 'seed.sql');
  const sql = fs.readFileSync(sqlPath, 'utf-8');
  await pool.query(sql);

  const orgId = '00000000-0000-0000-0000-000000000001';
  const passwordHash = await bcrypt.hash('Passw0rd!', 10);
  const demoUsers = [
    ['admin@acmedemo.test', 'Avery Admin', 'crm_admin'],
    ['manager@acmedemo.test', 'Morgan Manager', 'sales_manager'],
    ['rep@acmedemo.test', 'Riley Rep', 'sales_rep'],
  ];
  for (const [email, name, role] of demoUsers) {
    await pool.query(
      `INSERT INTO users (org_id, email, password_hash, name, role) VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (org_id, email) DO NOTHING`,
      [orgId, email, passwordHash, name, role]
    );
  }
  await pool.end();
  console.log('[seed] done. Demo users created with password: Passw0rd!');
}

main().catch((err) => {
  console.error('[seed] failed:', err);
  process.exit(1);
});
