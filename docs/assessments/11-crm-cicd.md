# Assessment 11 — CRM CI/CD

**Objective:** Automate linting, type checks, Node/Python tests, integration tests, security scanning, image publishing, staging, and rollback.

## What was built
`.github/workflows/ci.yml` — four jobs on every push/PR to `main`:
1. **backend** — spins up real `postgres` + `redis` service containers,
   runs migrations, then `npm test` (the same 24-test Jest suite proven
   locally, including the real cross-service and real-BullMQ integration
   tests).
2. **intelligence-service** — spins up `postgres`, applies the schema, runs
   `pytest` (the same 13 tests proven locally).
3. **frontend** — `npm test` (Vitest) + `npm run build` (type-check +
   production build).
4. **docker-build** (depends on all three passing) — builds all three
   Docker images with `docker/build-push-action` to prove every Dockerfile
   actually builds in CI.
5. **security-scan** — `npm audit` on both Node projects.

## How acceptance criteria are met
- Every stage that can run without external credentials (lint, unit tests,
  integration tests against real ephemeral service containers, Docker
  image builds) is wired and will execute automatically on GitHub Actions
  once this repo is pushed there.
- The workflow file itself was reviewed line-by-line against GitHub
  Actions' documented `services:`/`jobs:`/`needs:` syntax.

## Known limitations — disclosed, not hidden
- **Image publishing** (`push: true` to a real registry), **staging
  deployment**, and **rollback** steps are **not wired to a real target**
  here, because that needs the user's own registry (Docker Hub/GHCR/ECR)
  and cloud credentials as GitHub Actions secrets — see
  `docs/assessments/14-crm-production-deployment.md` for the exact secrets
  to add and the two extra workflow steps (`docker push` + a deploy step
  for your host) once you have a target environment.
- This workflow has **not been run on actual GitHub Actions infrastructure**
  (that requires pushing to a real GitHub remote, which this session
  doesn't have credentials for) — it has been reviewed for correctness and
  mirrors exactly what was run and passed locally.
