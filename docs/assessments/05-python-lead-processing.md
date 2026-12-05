# Assessment 05 — Python Lead Processing

**Objective:** CSV import, normalization, duplicate candidate detection, validation reports, configurable lead scoring with explainable factors.

## What was built
- `intelligence-service/app/normalization.py` — `normalize_csv()`: tolerant
  header matching (`First Name` / `first_name` / `firstname` all resolve),
  trims/lower-cases emails, validates required fields + email format,
  detects **intra-batch** duplicate candidates (same normalized dedupe key
  twice in one file), and scores every row.
- `intelligence-service/app/scoring.py` — rule-based, fully explainable
  scoring: every point is attributed to a named factor (`has_email`,
  `business_email_domain`, `has_company`, `source_weight`), configurable via
  `SCORING_CONFIG` without touching the scoring function.
- Service boundary: Python *computes* (normalizes/validates/scores/flags
  duplicates); Express *owns the data* — it does the final, transactional,
  cross-database dedupe check and insert (`backend/src/routes/imports.routes.js`).
  This is the documented service-ownership split required by the brief.

## How acceptance criteria are met
- **Sample input/output + benchmark:** `tests/test_normalization.py` uses a
  realistic 4-row CSV fixture (mixed valid/invalid/duplicate rows) and
  asserts exact output shape.
- **Tests:** 5 normalization tests + 4 scoring tests, all passing —
  `docs/assessments/evidence/intelligence-pytest.txt`.
- **Real cross-service integration (not mocked):** `backend/tests/05_06_imports_scoring_integration.test.js`
  uploads a CSV through the real Express endpoint, which calls the actual
  running Python service, which scores and flags rows, which Express then
  inserts — end-to-end, no stubs. Passing — `evidence/backend-jest.txt`.

## Known limitations
- Duplicate-candidate detection inside `normalize_csv` is exact-match on the
  dedupe key (email, or name+company) — no fuzzy/typo-tolerant matching yet.
