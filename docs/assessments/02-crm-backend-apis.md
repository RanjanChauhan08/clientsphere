# Assessment 02 — CRM Backend APIs

**Objective:** CRUD + workflow APIs for leads, contacts, companies, opportunities, activities, tasks, pipelines, imports, automation rules.

## What was built
`backend/src/routes/`: `auth`, `leads`, `contacts`, `companies`, `pipelines`,
`opportunities` (+ `/transition`), `activities` (+ `/complete`), `imports`,
`automation` (rules + executions), `webhooks`. All mounted under
`/api/v1` in `backend/src/app.js`. Consistent response envelope:
`{ data, pagination }` for lists, `{ error: { code, message, requestId, details } }`
for failures (`middleware/errorHandler.js`) — never a stack trace or raw DB error.
Pagination/filtering helper: `utils/pagination.js`. Every write runs inside a
Postgres transaction (`config/db.js#withTransaction`) and is recorded to
`audit_log`.

## How acceptance criteria are met
- **Enforced server-side:** Zod schemas (`middleware/validate.js`) validate
  every request body/query; RBAC (`middleware/rbac.js`) and row-level
  visibility (`services/visibilityScope.js`) are checked before any query
  runs — not just hidden in the UI.
- **Tests:** `backend/tests/01_02_crm_core_api.test.js` — 401 on missing
  auth, 400 on bad input (and asserts the message contains no stack trace),
  full create/read/update/delete lifecycle, M2M linking, and an ownership
  boundary case. All passing — `docs/assessments/evidence/backend-jest.txt`.
- **Demonstrable from documented setup:** `README.md` → `npm run migrate && npm run seed && npm start`.

## Known limitations
- No GraphQL/versioned-v2 API; REST v1 only, as the brief requires.
