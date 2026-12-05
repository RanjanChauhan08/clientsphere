# Architecture

```mermaid
flowchart LR
  subgraph Client
    FE[Next.js Frontend]
  end
  subgraph Core
    BE[Express API]
    WORKER[BullMQ Automation Worker]
  end
  subgraph Intelligence
    PY[FastAPI Intelligence Service]
  end
  DB[(PostgreSQL\nsystem of record)]
  REDIS[(Redis\nqueue + cache)]

  FE -- REST /api/v1 --> BE
  BE -- owns & writes --> DB
  BE -- enqueue jobs --> REDIS
  WORKER -- consumes jobs --> REDIS
  WORKER -- executes actions --> DB
  BE -- score / normalize / analytics --> PY
  PY -- read-only SELECT --> DB
```

## Service ownership (who owns which data entity)
| Entity | Owner | Notes |
|---|---|---|
| organizations, users, teams, refresh_tokens | Express/Postgres | auth + tenancy |
| leads, contacts, companies, opportunities, activities | Express/Postgres | system of record; all writes transactional + audited |
| automation_rules, automation_executions | Express/Postgres (writes) + BullMQ worker (executes) | Redis only carries the *queue*, never the record of truth |
| lead score / score_factors | computed by Python, **written by Express** | Python never writes to Postgres (read-only connection) |
| analytics (conversion/velocity/forecast/priority) | computed on-demand by Python from read replica-style SELECTs | no caching/duplication of the numbers in Postgres |

## Why a separate Python service (not just more Express code)
The brief requires "Python and FastAPI for a clearly bounded processing,
analytics, or integration service." Lead scoring/CSV normalization and
sales analytics are both (a) conceptually a different responsibility
(data processing/stats vs. transactional CRUD) and (b) naturally suited to
Python's string/CSV/stats ergonomics. Keeping it **read-only** against
Postgres (see `intelligence-service/app/db.py`) means there is exactly one
writer of business data (Express), which is what "avoid duplicating
authoritative business data across services" (brief, §5) requires.

## Request flow example: importing a CSV of leads
1. Frontend uploads the file to `POST /api/v1/imports/leads` (Express).
2. Express forwards the raw CSV text to `POST /leads/import/normalize`
   (FastAPI) — normalization, validation, **intra-file** duplicate
   detection, and scoring happen there.
3. Express receives the processed rows and, **inside one transaction**,
   does the authoritative, **cross-database** duplicate check (against
   every lead already in Postgres) and inserts the valid, non-duplicate
   rows — recording a full report (`imports` table) of what succeeded,
   failed validation, or was a duplicate.

This is also exactly what `backend/tests/05_06_imports_scoring_integration.test.js`
exercises end-to-end against the real, running Python service.
