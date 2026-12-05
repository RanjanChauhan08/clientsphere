# Assessment 03 — CRM Relational Model

**Objective:** Model many-to-many contacts/companies, opportunity teams, ownership, activities, custom fields, dedup keys, and audit history.

## What was built
- `database/migrations/001_init.sql` — full schema. Key design choices:
  - `contact_companies` (M2M, with `role` + `is_primary`) — a contact can
    belong to several companies, directly answering the capstone's domain
    challenge.
  - `opportunity_team_members` (M2M) — several reps collaborate on one
    opportunity alongside a single accountable `owner_id`.
  - `custom_fields JSONB` on contacts/companies for schema-less extension
    without a migration per custom field.
  - Partial unique indexes (`WHERE dedupe_key IS NOT NULL`) on
    leads/contacts/companies enforce dedup *at the database level*, not just
    in application code.
  - `audit_log` records every create/update/delete/convert with `before`/`after`
    JSONB snapshots.
- See `docs/er-diagram.md` for the full Mermaid ER diagram and the
  capstone design note.

## How acceptance criteria are met
- **Concurrency / duplicate requests:** dedupe is a DB-level unique
  constraint (race-safe), not an application-level "check then insert".
- **Tests:** `backend/tests/03_relational_model.test.js` — duplicate lead
  rejected with 409, every create/update produces an audit row with correct
  before/after state, and a contact linked to two companies keeps both
  relationships independently queryable. Passing — see evidence file.

## Known limitations
- `audit_log` captures row-level before/after; it does not yet diff
  individual JSONB custom-field keys (whole-object snapshot only).
