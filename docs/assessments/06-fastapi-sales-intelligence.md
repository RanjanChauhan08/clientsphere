# Assessment 06 — FastAPI Sales Intelligence

**Objective:** Pipeline conversion, sales velocity, forecast, and lead-priority analytics with documented assumptions and reproducible calculations.

## What was built
`intelligence-service/app/analytics.py` — four endpoints, each with its
formula and assumptions documented directly in the function docstring:
- `GET /analytics/pipeline-conversion?org_id=` — per-stage opportunity
  counts + overall win rate among closed deals.
- `GET /analytics/sales-velocity?org_id=&avg_sales_cycle_days=` — standard
  `(opportunities × win_rate × avg_deal_size) / cycle_length` formula; the
  cycle length is a documented, overridable assumption (default 30 days)
  because the schema doesn't yet log full stage-duration history.
- `GET /analytics/forecast?org_id=` — weighted pipeline forecast
  (`amount × stage.probability`), grouped by expected-close month.
- `GET /analytics/lead-priority?org_id=` — ranks open leads by the same
  `score` the scoring endpoint (Assessment 05) writes, so ranking and
  scoring are always consistent with each other.

The service holds a **read-only** Postgres connection
(`app/db.py` — `set_session(readonly=True)`) — it computes from the system
of record but never writes to it, keeping the documented service boundary
(Postgres owned by Express) intact.

## How acceptance criteria are met
- **Reproducible calculations, real data:** `tests/test_analytics.py` seeds
  known opportunities/leads directly into Postgres and asserts the *exact*
  expected numbers (e.g. win rate 50.0%, weighted forecast = 2000 × 0.10 =
  200.0, velocity = (1×0.5×2000)/10 = 100.0) — not approximate/snapshot
  assertions. 4 tests passing against a real database —
  `docs/assessments/evidence/intelligence-pytest.txt`.
- Formulas and their assumptions are documented in code, not only here, so
  they stay in sync with the implementation.

## Known limitations
- Velocity's cycle-length assumption (see above) until stage-transition
  history is tracked.
