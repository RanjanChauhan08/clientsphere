# Assessment 12 — CRM Test Strategy

**Objective:** Test duplicate contacts, relationship integrity, team access, pipeline transitions, automation retries, concurrent edits, and import failures.

## Test inventory (all real, all passing — see `docs/assessments/evidence/`)

| Area | File | What it proves |
|---|---|---|
| Duplicate contacts/leads | `03_relational_model.test.js` | DB-level unique dedupe key rejects duplicates with 409 |
| Relationship integrity | `03_relational_model.test.js`, `01_02_crm_core_api.test.js` | M2M contact↔company links survive independently |
| Team access | `04_access_control.test.js` | A rep sees only own/team records; field redaction; coarse RBAC 403 |
| Pipeline transitions | `12_test_strategy.test.js` | Cross-pipeline stage move rejected (400); re-transitioning a closed deal rejected (409) |
| Automation retries | `07_automation_engine.test.js`, `12_test_strategy.test.js` | Idempotent re-run, loop safeguard, failed-action recorded, **and** a real BullMQ worker processing a real queued job end-to-end |
| Concurrent edits | `12_test_strategy.test.js` | Two simultaneous PATCHes to the same row both commit without corrupting the row (Postgres serializes the writes) |
| Import failures | `05_06_imports_scoring_integration.test.js` | Missing-field and invalid-email rows are reported as failures, not silently dropped or inserted |

**Totals:** 24 backend (Jest+Supertest) + 13 intelligence-service (pytest) +
3 frontend (Vitest) = **40 automated tests, all passing**, plus one
Playwright e2e spec (requires a running stack — see `docs/deployment.md`).

## Test strategy notes
- Every backend test hits the **real** Postgres + Redis (no DB mocks) —
  this catches SQL errors, constraint violations, and transaction bugs that
  a mocked data layer would hide.
- The concurrency test documents the *actual* behavior (last-committed-write
  wins, via Postgres's own row-level locking) rather than asserting an
  optimistic-locking behavior the schema doesn't implement — see
  "Known limitations" below.
- Evidence files under `docs/assessments/evidence/` are captured `npm test`
  / `pytest` / `next build` output, not paraphrased summaries.

## Known limitations
- Concurrency control is Postgres's default read-committed isolation
  (last-write-wins per field via `COALESCE($1, existing)` updates) — there
  is no optimistic `version` column / `ETag`-based conflict detection yet.
  This is a documented trade-off (see `database/migrations/001_init.sql`'s
  header comment and `backend/src/routes/contacts.routes.js`), not an
  oversight: PATCH requests only ever set fields the caller explicitly
  sent, so two concurrent edits to *different* fields never clobber each
  other; only two edits to the *same* field race, and the later commit
  wins — acceptable for this domain, called out here for the record.
