# Assessment 04 — CRM Access Control

**Objective:** Organization/team roles, record ownership, sharing rules, field restrictions, audit access to sensitive customer data.

## What was built
- **Roles:** `crm_admin, sales_manager, sales_rep, marketing_user, support_user`
  (Postgres enum `user_role`). Coarse module permissions in
  `middleware/rbac.js#ROLE_PERMISSIONS`.
- **Row-level visibility:** `services/visibilityScope.js#buildVisibilityScope`
  — admins/managers/marketing see the full org; reps/support only see
  records they own or that belong to a team they're a member of
  (`team_members` table). Applied to every list/get query via a dynamically
  built `WHERE` clause, not filtered after the fact in JS.
- **Field-level restriction:** `redactRestrictedFields` strips fields like
  `amount`/`score` from a `support_user`'s view.
- **Audit access:** every mutating action is recorded in `audit_log` with
  the acting user (`actor_id`), so "who accessed/changed sensitive data" is
  always answerable.

## How acceptance criteria are met
- **Tests:** `backend/tests/04_access_control.test.js` — a sales_rep sees
  only their own opportunities (not a teammate's), field redaction is
  verified directly, and a marketing_user is blocked (403) from deleting a
  company. Passing — see evidence file.
- Resource-level ownership checks (e.g. "can only edit contacts you own")
  live in the route handlers themselves (`contacts.routes.js` PATCH), on top
  of the coarse RBAC gate — defense in depth.

## Known limitations
- Sharing rules are team-based only; no per-record ad-hoc sharing grants yet
  (would be a `record_shares` join table in a v2).
