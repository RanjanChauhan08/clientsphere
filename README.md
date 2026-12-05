# ClientSphere — Enterprise CRM, Sales Pipeline & Workflow Automation Platform

A learner project (Orion LMS, Project 06) implementing all 15 mandatory
assessments. See **`docs/submission-package.md`** for the full submission
checklist and **`docs/assessments/`** for one write-up per assessment (what
was built, how acceptance criteria are met, real test evidence, and any
honestly-disclosed limitations).

## Stack
- **Frontend:** Next.js 14 (App Router) + TypeScript + Tailwind + TanStack Query
- **Backend:** Node.js + Express (REST), PostgreSQL, Redis + BullMQ
- **Intelligence service:** Python 3 + FastAPI (lead scoring, CSV normalization, sales analytics)
- **Tests:** Jest + Supertest, pytest, Vitest + Testing Library, Playwright
- **DevOps:** Docker, Docker Compose, GitHub Actions

## Repository layout
```
backend/                 Express API (REST, auth, RBAC, automation engine)
intelligence-service/    FastAPI service (scoring, CSV normalization, analytics)
frontend/                Next.js UI
database/                SQL migrations + seed data + ER diagram
docs/                    Architecture, API docs, and one doc per assessment
deploy/                  Reverse-proxy config, prod compose overlay, backup/restore scripts
.github/workflows/       CI pipeline
docker-compose.yml       Full local stack
```

## Local development (no Docker required)
Prerequisites: Node 20+, Python 3.12+, PostgreSQL 16, Redis 7.

```bash
# 1. Database
createdb clientsphere
psql -c "CREATE USER clientsphere WITH PASSWORD 'clientsphere_dev' CREATEDB;"

# 2. Backend
cd backend
cp .env.example .env            # edit DATABASE_URL/REDIS_URL if needed
npm install
npm run migrate                 # applies database/migrations/*.sql
npm run seed                    # demo org + 3 demo users (password: Passw0rd!)
npm start                       # API on :4000
# in another terminal:
npm run worker                  # the automation queue worker

# 3. Intelligence service
cd ../intelligence-service
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --port 8000

# 4. Frontend
cd ../frontend
npm install
npm run dev                     # UI on :3000, login with manager@acmedemo.test / Passw0rd!
```

## Running with Docker Compose
```bash
cp .env.example .env            # fill in real secrets before any non-local use
docker compose up --build
# frontend: http://localhost:3000   backend: http://localhost:4000   intelligence: http://localhost:8000
```
> This environment's sandbox network policy blocks Docker Hub, so the
> image builds were validated via `docker compose config` (see
> `docs/assessments/evidence/docker-compose-config.txt`) rather than a full
> `up --build` here — see `docs/assessments/09-docker-crm-stack.md`.

## Tests
```bash
cd backend && npm test                 # 26 tests — Jest + Supertest, real Postgres/Redis
cd intelligence-service && pytest -q   # 13 tests — real Postgres
cd frontend && npm test                # 3 tests — Vitest + Testing Library
cd frontend && npm run build           # production build + type-check
cd frontend && npm run test:e2e        # Playwright — needs the full stack running + `npx playwright install`
```
All captured output lives in `docs/assessments/evidence/`.

## Deployment
See `docs/assessments/14-crm-production-deployment.md` — includes exactly
what's already built (reverse proxy + HTTPS template, backup/restore
scripts verified with a real round-trip) and exactly what needs your cloud
account/domain to go live.

## Demo credentials (seeded data, synthetic — no real PII)
| Email | Role | Password |
|---|---|---|
| admin@acmedemo.test | crm_admin | Passw0rd! |
| manager@acmedemo.test | sales_manager | Passw0rd! |
| rep@acmedemo.test | sales_rep | Passw0rd! |
