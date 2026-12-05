const { ApiError } = require('./errorHandler');

// Role -> permitted actions, coarse (module-level) authorization.
// Resource-level checks (ownership / team visibility) happen in services/*.
const ROLE_PERMISSIONS = {
  crm_admin: ['*'],
  sales_manager: ['leads:*', 'contacts:*', 'companies:*', 'opportunities:*', 'activities:*', 'automation:*', 'imports:*', 'reports:read'],
  sales_rep: ['leads:read', 'leads:write:own', 'contacts:read', 'contacts:write:own', 'companies:read', 'opportunities:read', 'opportunities:write:own', 'activities:*:own'],
  marketing_user: ['leads:*', 'imports:*', 'automation:read'],
  support_user: ['contacts:read', 'companies:read', 'activities:read', 'activities:write:own'],
};

function roleHasPermission(role, permission) {
  const grants = ROLE_PERMISSIONS[role] || [];
  if (grants.includes('*')) return true;
  const [module, action] = permission.split(':');
  return grants.some((g) => {
    if (g === permission) return true;
    if (g === `${module}:*`) return true;
    const [gModule, gAction] = g.split(':');
    return gModule === module && (gAction === '*' || gAction === action);
  });
}

/** Express middleware factory: requires one of the given coarse permissions. */
function requirePermission(...permissions) {
  return (req, res, next) => {
    const role = req.user && req.user.role;
    const ok = permissions.some((p) => roleHasPermission(role, p));
    if (!ok) {
      return next(new ApiError(403, 'forbidden', `Role '${role}' lacks permission for ${permissions.join(', ')}`));
    }
    next();
  };
}

/** Field-level restriction: strips keys a role is not allowed to see. */
const RESTRICTED_FIELDS = {
  support_user: ['amount', 'score', 'score_factors'],
};

function redactRestrictedFields(role, record) {
  const restricted = RESTRICTED_FIELDS[role];
  if (!restricted || !record) return record;
  const copy = { ...record };
  for (const field of restricted) delete copy[field];
  return copy;
}

module.exports = { requirePermission, roleHasPermission, redactRestrictedFields, ROLE_PERMISSIONS };
