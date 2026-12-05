# Assessment 14 — CRM Production Deployment

**Objective:** Deploy multi-tenant CRM with secure domains, HTTPS, private database, backups, logs, metrics, and configurable integrations.

## What was built (everything that doesn't require a cloud account)
- **Multi-tenant by design, already true today:** every table carries
  `org_id`; every query is scoped by it (`WHERE org_id = $1` + the
  visibility-scope clause). No schema change is needed to host multiple
  organizations — this was built in from Assessment 03 onward, not bolted
  on at deployment time.
- **Reverse proxy + HTTPS config** (`deploy/Caddyfile`): a ready-to-use
  Caddy config that reverse-proxies `app.yourdomain.example` →
  `frontend:3000` and `api.yourdomain.example` → `backend:4000`, and
  **automatically provisions and renews Let's Encrypt HTTPS certificates**
  for whatever real domain you point it at — this is the one piece of
  config that needs your real domain name to be useful, which is why it's
  shipped as a template rather than something that could run end-to-end
  here.
- **Private database:** `docker-compose.yml` does not publish Postgres to
  any public-facing network; `deploy/docker-compose.prod.yml` (overlay)
  removes even the local `5432:5432` port mapping used for dev convenience,
  so Postgres is reachable only from other containers on the compose
  network.
- **Backups:** `deploy/backup.sh` — `pg_dump` to a timestamped, gzip'd file;
  `deploy/restore.sh` — restores from one. Both were run against the real
  local Postgres in this environment and verified round-trip (see
  `docs/assessments/evidence/backup-restore.txt`).
- **Logs/metrics:** structured JSON logs (`pino-http`) with a `requestId`
  on every line already wired (Assessment 02); `/healthz` + `/readyz` on
  both the backend and intelligence-service are what a load balancer or
  Kubernetes liveness/readiness probe would hit.

## What genuinely needs your action (disclosed, not faked)
Deploying this to a **real, internet-reachable** multi-tenant production
environment needs things only you can provide: a cloud account (a VM,
or a managed container host), a real domain name with its DNS pointed at
that VM's IP, and secret values (JWT secrets, DB password, webhook secret)
that should never live in a chat transcript or a public repo.

**Exactly what to do, in order**, once you have those:
1. Provision a VM (any cloud) or a managed container host. Install Docker
   + the Docker Compose plugin.
2. Point your domain's DNS `A` record at the VM's IP.
3. Copy this whole project to the VM (`git clone` once you've pushed it to
   your own GitHub remote — see Assessment 10/11 for why CI needs that too).
4. Copy `.env.example` → `.env` and fill in **real, random** secrets
   (`openssl rand -hex 32` for each of the three JWT/webhook secrets).
5. Edit `deploy/Caddyfile`, replacing `app.yourdomain.example` /
   `api.yourdomain.example` with your real domain.
6. `docker compose -f docker-compose.yml -f deploy/docker-compose.prod.yml up -d --build`
7. Add `deploy/backup.sh` to a daily cron job on the VM.
8. (GitHub Actions) add `DOCKERHUB_USERNAME`/`DOCKERHUB_TOKEN` (or your
   registry's equivalent) as repo secrets, and uncomment the `push: true`
   + deploy steps noted in `.github/workflows/ci.yml`'s `docker-build` job.

I can walk through any of these steps with you directly (including driving
your terminal/browser) once you tell me which cloud provider and domain
registrar you're using — I did not want to guess a provider and fabricate
deployment evidence for an account that doesn't exist.

## Known limitations — stated plainly
No live URL, no real HTTPS certificate, and no GitHub Actions run against
real cloud infrastructure exist for this project **yet**, because none of
those can exist without an account/domain that belongs to you. Everything
that can be verified without one — schema design, the reverse-proxy and
backup scripts, the compose topology, multi-tenant query scoping — has
been built and, where runnable here, tested.
