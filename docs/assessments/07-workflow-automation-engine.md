# Assessment 07 — Workflow Automation Engine

**Objective:** Configurable triggers, conditions, actions, delayed follow-ups, retries, execution history, and safeguards against infinite automation loops.

## What was built
- `automation_rules` / `automation_executions` tables (trigger_type,
  trigger_config, conditions, actions, max_runs_per_entity).
- `backend/src/jobs/automationQueue.js` — `enqueueAutomationEvent()` looks
  up matching active rules and enqueues one **BullMQ** job per rule, with:
  - **Idempotency:** a deterministic `idempotencyKey` (hash of rule+entity+
    trigger+context) is used as both the BullMQ `jobId` (dedupes
    in-flight/delayed duplicates) and the `automation_executions.idempotency_key`
    unique constraint (dedupes across retries/redeliveries).
  - **Retries:** `attempts: 3` with exponential backoff.
  - **Delayed follow-ups:** `trigger_config.delayMinutes` becomes a BullMQ
    job `delay`.
- `backend/src/jobs/automationEngine.js#runRule` — evaluates `conditions`
  against the live entity row, executes `actions`
  (`create_activity` / `update_field` / `webhook`), and enforces the
  **loop safeguard**: `max_runs_per_entity` caps successful runs per
  (rule, entity) pair.
- `backend/src/jobs/worker.js` — the actual BullMQ worker process (also its
  own Docker Compose service, `automation-worker`).
- Failed jobs are recorded with their error (`automation_executions.status='failed'`)
  and exposed via `GET /automation/executions`; `POST /automation/executions/:id/retry`
  is the controlled recovery path.

## How acceptance criteria are met
- **Tests:** `backend/tests/07_automation_engine.test.js` — action
  execution + idempotent re-run, conditions gating, the loop safeguard
  triggering after N runs, and a failing action being recorded with its
  error. `backend/tests/12_test_strategy.test.js` additionally spins up a
  **real BullMQ Worker against real Redis** (no mocks) and proves a job
  enqueued by the `POST /leads` route is picked up and executed
  end-to-end. All passing — `evidence/backend-jest.txt`.

## Known limitations
- `webhook` actions are mocked (logged, not actually dispatched) — see
  Assessment 08 for why real outbound calls are out of scope here.
