const { query } = require('../config/db');

async function recordAudit({ orgId, actorId, entityType, entityId, action, before, after }, client) {
  await query(
    `INSERT INTO audit_log (org_id, actor_id, entity_type, entity_id, action, before, after)
     VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [orgId, actorId, entityType, entityId, action, before ? JSON.stringify(before) : null, after ? JSON.stringify(after) : null],
    client
  );
}

module.exports = { recordAudit };
