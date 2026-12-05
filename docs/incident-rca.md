# Incident RCA — Duplicate company race on concurrent lead conversion

**Status:** Reproduced, fixed, regression-tested. See
`backend/tests/15_incident_repro.test.js` for the executable proof of both
the failure and the fix; `docs/assessments/evidence/backend-jest.txt` for
the passing run.

## Summary
Converting two leads that share the same brand-new `company_name` at
(almost) the same instant could cause the **second** conversion to crash
with an unhandled HTTP 500, instead of both conversions succeeding and
sharing one company record.

## Timeline / how it was found
This was deliberately investigated as part of Assessment 15 (the brief
requires simulating and investigating an incident such as "wrong lead
assignment" / data-integrity issues under concurrency). Reviewing
`POST /leads/:id/convert` (`backend/src/routes/leads.routes.js`) showed the
company-resolution step did a plain "SELECT, then if not found INSERT" with
no handling for the one real failure mode that matters here: **two
conversions running at once**.

## Root cause
1. `companies_dedupe_uidx` (a partial unique index on
   `(org_id, dedupe_key) WHERE dedupe_key IS NOT NULL`) correctly enforces
   "one company per name per org" at the database level.
2. Two concurrent `convert` requests for leads with the same new company
   name each run, inside their own transaction: `SELECT ... WHERE
   dedupe_key = X` → not found → `INSERT`.
3. Under Postgres's read-committed isolation, **both** SELECTs can
   legitimately return "not found" if they run before either transaction
   commits — this is correct, expected behavior, not a Postgres bug.
4. The first transaction's `INSERT` succeeds and commits. The second
   transaction's `INSERT` then violates `companies_dedupe_uidx` and Postgres
   raises error code `23505 (unique_violation)`.
5. The original code never caught this specific error — it propagated up
   to the generic error handler as an unhandled 500, and the second lead
   was left **not converted** at all (its whole transaction rolled back).

**This is a classic check-then-act race condition**, not a logic bug in the
dedupe rule itself.

## Reproduction
`backend/tests/15_incident_repro.test.js` reproduces the exact interleaving
deterministically (rather than relying on HTTP timing, which is not
reliable enough to force a race): two raw `pg` clients both run the
"not found" SELECT before either commits, the first commits its INSERT,
and the second INSERT is shown to throw `{ code: '23505' }` — proving the
failure mode without guessing at timing.

## Fix
`backend/src/services/companyService.js#findOrCreateCompanyByName`:
catch exactly `err.code === '23505'` on the INSERT, and on that specific
error, **re-SELECT** — which will now see the row the other transaction
just committed — and return its id instead of failing. Any *other* error
still propagates normally (we only special-case the one error code we
understand). `leads.routes.js`'s convert handler was refactored to call
this shared function instead of its inline copy, so the fix also applies
anywhere else the same find-or-create pattern gets used in the future.

## Regression test
`backend/tests/15_incident_repro.test.js` has two tests:
1. **PRE-FIX BEHAVIOR (documented):** proves the old, unguarded
   select-then-insert really does throw `23505` under forced interleaving
   (keeps the failure mode honest/falsifiable rather than asserted from
   memory).
2. **REGRESSION (post-fix):** the same forced interleaving against the
   real `findOrCreateCompanyByName`, asserting both sides resolve to the
   *same* company id and exactly one row exists.

Both are green — see `docs/assessments/evidence/backend-jest.txt`.

## How recurrence is prevented
- The fix is in a single shared function now used by every caller, rather
  than inline per-route logic that could drift.
- The regression test runs in CI (`.github/workflows/ci.yml` → backend job)
  on every push, so a future refactor that reintroduces the bug (e.g. by
  bypassing `findOrCreateCompanyByName`) would fail CI immediately.
- The same pattern (unique-constrained dedupe key + find-or-create) is used
  for leads and contacts too; `docs/assessments/12-crm-test-strategy.md`
  flags this as a documented, intentionally-scoped area — a similar
  `findOrCreateContact`/`findOrCreateLead` consolidation would be the
  natural next hardening step if those code paths grow a second caller.

## Other scenarios considered (per the assessment's scenario list) but not
## independently reproduced here, with reasoning
- **Duplicate imports:** already covered by design — `imports.routes.js`
  rejects both in-file duplicates (Python-detected) and cross-database
  duplicates (DB unique constraint) before insert; no incident found here.
- **Failed automation:** already covered by design — `automation_executions`
  records every failure with its error and exposes a manual retry endpoint
  (Assessment 07); this is the intended "recovery path," not an incident.
- **Inaccurate forecast / slow reporting:** the forecast formula's
  assumptions are documented in Assessment 06; no data-correctness bug was
  found in the analytics queries during this review (they're covered by
  exact-value assertions in `intelligence-service/tests/test_analytics.py`).
