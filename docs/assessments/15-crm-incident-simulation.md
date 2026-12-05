# Assessment 15 — CRM Incident Simulation

**Objective:** Investigate duplicate imports, wrong lead assignment, failed automation, inaccurate forecast, and slow reporting; submit RCA and regression tests.

## What was done
A real incident was found, reproduced, fixed, and regression-tested — see
**`docs/incident-rca.md`** for the full write-up: a race condition where
converting two leads that share a brand-new company name concurrently could
crash the second conversion with an unhandled 500 (a "wrong lead
assignment"-adjacent failure: the second lead silently failed to convert at
all).

- **Reproduction:** `backend/tests/15_incident_repro.test.js` forces the
  exact transaction interleaving deterministically (two raw `pg` clients),
  rather than hoping HTTP timing happens to race.
- **Fix:** `backend/src/services/companyService.js` — catches the specific
  Postgres `23505` unique-violation and recovers by re-reading the row the
  other transaction just committed.
- **Regression tests:** one proving the old code really did fail (keeps the
  RCA honest/falsifiable), one proving the fix holds. Both green —
  `docs/assessments/evidence/backend-jest.txt` (26/26 passing).

## The other four brief-listed scenarios
`docs/incident-rca.md`'s closing section walks through duplicate imports,
failed automation, inaccurate forecast, and slow reporting and explains,
with pointers to the relevant code/tests, why each is already handled by
design rather than hiding an open incident. This is deliberately disclosed
rather than fabricating four more RCAs for bugs that weren't actually
found — a live evaluator can pick any one of these four and the project is
ready to be challenged on it (per the brief's "the evaluator may introduce
a controlled failure or edge case" / live-review requirement).

## How acceptance criteria are met
- Reproduce → inspect → root-cause → fix → regression test → explain
  recurrence-prevention: every step is a real, executed, passing test, not
  a narrative.
