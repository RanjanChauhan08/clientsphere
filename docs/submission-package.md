# Submission Package — ClientSphere (Project 06)

| Required item | Where it is |
|---|---|
| GitHub repository URL + commit history | This is a real local Git repo with a focused commit per concern (`git log --oneline`). **Push to your own GitHub remote** to get a URL — see `docs/assessments/10-git-collaboration.md`. |
| Live application URL + API base URL | Not yet — requires your cloud account/domain. See `docs/assessments/14-crm-production-deployment.md` for the exact, disclosed steps. |
| README (setup, env, migrations, seed, run, test, deploy) | `README.md` (repo root) |
| Architecture diagram, ER diagram, service/data-flow diagram | `docs/architecture.md`, `docs/er-diagram.md` (both Mermaid) |
| OpenAPI/Swagger + Postman collection | `docs/api/openapi.yaml`, `docs/api/postman_collection.json` |
| Automated test suites + execution report | `backend/tests/*`, `intelligence-service/tests/*`, `frontend/tests/*`; captured runs in `docs/assessments/evidence/` (26 + 13 + 3 = 42 tests, all passing) |
| Dockerfiles + Docker Compose | `backend/Dockerfile`, `intelligence-service/Dockerfile`, `frontend/Dockerfile`, `docker-compose.yml`, `deploy/docker-compose.prod.yml` |
| GitHub Actions workflow + CI/CD run evidence | `.github/workflows/ci.yml`; reviewed for correctness and mirrors what was run locally — see `docs/assessments/11-crm-cicd.md` for the one disclosed gap (no real GitHub Actions run yet, since that needs a pushed remote) |
| Deployment notes, domain/HTTPS evidence, backup/restore evidence | `docs/assessments/14-crm-production-deployment.md`, `deploy/`, real backup+restore round-trip in `docs/assessments/evidence/backup-restore.txt` |
| Demo recording / live demo + known limitations | See "Known limitations" roll-up below; a live walkthrough can be done any time — every page/endpoint described here is real and running, not mocked |

## Known limitations — one place, all of them
1. **No live cloud deployment** (Assessment 14) — needs your cloud
   account/domain; steps are documented and ready to execute together.
2. **Docker images not built inside this sandbox** (Assessment 09) — Docker
   Hub is unreachable from this sandbox's network policy; the compose file
   and Dockerfiles validate cleanly and are expected to build normally with
   ordinary internet access.
3. **No real GitHub remote / Actions run** (Assessments 10, 11) — this repo
   needs to be pushed to your GitHub account first.
4. **Playwright e2e spec not executed in this sandbox** (Assessment 01) —
   needs `npx playwright install` + the full stack running; the spec is
   written and ready.
5. **Email/calendar integrations are sandboxed, telephony is a documented
   mock** (Assessment 08) — per the brief's own instruction to use sandbox
   services, not real production integrations.
6. **Concurrency control is last-write-wins per field**, not optimistic
   locking (Assessment 12) — documented trade-off, not an oversight.

Everything **not** listed above was actually run, in this environment,
against real Postgres/Redis/the real cross-service HTTP calls, and is
captured in `docs/assessments/evidence/`.
