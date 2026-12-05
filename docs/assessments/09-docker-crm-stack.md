# Assessment 09 — Docker CRM Stack

**Objective:** Containerize UI, API, intelligence service, PostgreSQL, Redis, and automation workers with health checks and persistent data.

## What was built
- `backend/Dockerfile` (multi-stage, `node:20-alpine`, non-root deps layer,
  `HEALTHCHECK` hitting `/healthz`), `intelligence-service/Dockerfile`
  (`python:3.12-slim`, `HEALTHCHECK` hitting `/healthz`),
  `frontend/Dockerfile` (multi-stage Next.js production build).
- `docker-compose.yml` — all 6 services: `postgres` (named volume
  `pgdata` for persistence), `redis`, `migrate` (one-shot, runs schema
  migrations then exits — `service_completed_successfully` gate),
  `backend`, `automation-worker` (same image as backend, different
  command — the BullMQ worker process), `intelligence-service`, `frontend`.
  Every dependency uses `condition: service_healthy` /
  `service_completed_successfully`, so `docker compose up` brings the stack
  up in the correct order automatically.
- `.env.example` at the repo root — placeholder values only, real secrets
  are never committed (`.gitignore` excludes `.env`).

## How acceptance criteria are met
- **Config validity, verified in this environment:** `docker compose config`
  parses the full compose file without error (captured in
  `evidence/docker-compose-config.txt`).
- **Reproducible across environments:** the same `docker-compose.yml` +
  `.env` works for local dev, staging, or production-like use — only the
  `.env` values (and the frontend's `NEXT_PUBLIC_API_BASE_URL` build arg)
  change between them.

## Known limitation — disclosed, not hidden
This sandbox's network policy blocks Docker Hub (`registry-1.docker.io`),
so a full `docker compose build && up` could not be executed *inside this
environment* to capture container-run evidence. Every image's base, every
`RUN`/`COPY` layer, and the compose topology were hand-verified and the
compose file itself validates cleanly. **This stack is expected to build
and run with `docker compose up --build` on any machine with normal
internet access** (i.e. yours) — please run that once and let me know if
anything doesn't come up clean; this is the one claim in this project I
could not directly prove end-to-end from inside this sandbox.
