# Contributing workflow

1. Branch from `main`: `git checkout -b feature/<short-description>`.
2. Make focused commits; run `npm test` (backend/frontend) and `pytest`
   (intelligence-service) locally before pushing.
3. Open a PR into `main`. CI (`.github/workflows/ci.yml`) must pass:
   backend tests, intelligence-service tests, frontend build+tests, and
   the Docker image builds.
4. At least one approving review is required; a PR touching
   `database/migrations/**` requires a review from a `database` code owner
   (see `.github/CODEOWNERS`).
5. Squash-merge once green and approved.

## Migrations
- Add a new numbered file under `database/migrations/` (never edit an
  already-applied one). `backend/src/scripts/migrate.js` tracks applied
  migrations in a `schema_migrations` table and only runs new ones.
- A migration PR must include: the forward migration, a one-line note on
  whether it's backward-compatible, and — for anything non-trivial — a
  rollback note.
