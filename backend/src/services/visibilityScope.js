const { query } = require('../config/db');

/**
 * Returns { clause, params } to append to a WHERE for row-level visibility:
 * - crm_admin / sales_manager / marketing_user: full org visibility
 * - sales_rep / support_user: only records they own or that belong to a team they're on
 * `paramOffset` lets callers append after existing params.
 */
async function buildVisibilityScope(user, tableAlias, paramOffset) {
  if (['crm_admin', 'sales_manager', 'marketing_user'].includes(user.role)) {
    return { clause: '', params: [] };
  }
  const teamsResult = await query('SELECT team_id FROM team_members WHERE user_id = $1', [user.id]);
  const teamIds = teamsResult.rows.map((r) => r.team_id);
  const ownerParamIdx = paramOffset + 1;
  let clause = `AND (${tableAlias}.owner_id = $${ownerParamIdx}`;
  const params = [user.id];
  if (teamIds.length) {
    const teamParamIdx = paramOffset + 2;
    clause += ` OR ${tableAlias}.team_id = ANY($${teamParamIdx}::uuid[])`;
    params.push(teamIds);
  }
  clause += ')';
  return { clause, params };
}

module.exports = { buildVisibilityScope };
