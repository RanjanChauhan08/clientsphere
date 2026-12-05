# Domain-Specific Capstone Challenge

> "A contact may be associated with multiple companies, and multiple
> representatives may collaborate on an opportunity. Preserve relationship
> integrity and enforce team visibility rules."

## How this is satisfied
1. **Contact ↔ multiple companies:** `contact_companies` is a true M2M join
   table (`role`, `is_primary`), not a single `company_id` foreign key on
   `contacts`. Proven in `backend/tests/03_relational_model.test.js`
   ("a contact associated with two companies preserves both relationships
   independently") and surfaced in the frontend (`/contacts` detail payload
   includes every linked company).
2. **Multiple reps collaborating on one opportunity:** `opportunities` keeps
   a single accountable `owner_id`, plus `opportunity_team_members` (M2M)
   for collaborators — both relationships coexist, see
   `backend/src/routes/opportunities.routes.js`.
3. **Relationship integrity:** every join row is protected by a foreign key
   with `ON DELETE CASCADE` (deleting a contact/company cleans up its join
   rows; it never leaves an orphaned reference), and the M2M tables use
   composite primary keys (`PRIMARY KEY (contact_id, company_id)`), so the
   same pair can't be linked twice.
4. **Team visibility rules:** `services/visibilityScope.js` — a `sales_rep`
   only ever sees records they own or that belong to a team they're a
   `team_members` row for; `crm_admin`/`sales_manager`/`marketing_user` see
   the full org. Enforced in SQL `WHERE` clauses (so it can't be bypassed by
   a client that skips a UI check), proven in
   `backend/tests/04_access_control.test.js`.

## Controlled failure / live-review readiness
`docs/incident-rca.md` and `docs/assessments/15-crm-incident-simulation.md`
document a real, reproduced-and-fixed concurrency incident in exactly this
area (company resolution during lead conversion) — this is the project's
answer to "the evaluator may introduce a controlled failure or edge case."
