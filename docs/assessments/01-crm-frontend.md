# Assessment 01 — CRM Frontend

**Objective:** Lead/contact/company profiles, relationship views, pipeline Kanban, opportunity detail, activity timeline, import wizard, sales dashboards.

## What was built
- `frontend/` — Next.js 14 (App Router) + TypeScript + Tailwind + TanStack Query.
- Pages: `/` (dashboard with live stats), `/leads`, `/contacts`, `/companies`,
  `/opportunities` (drag-and-drop Kanban across real pipeline stages),
  `/activities` (timeline + task completion), `/import` (CSV wizard with a
  per-row success/fail/duplicate report).
- `lib/api.ts` is the single fetch client: attaches the JWT, never swallows
  backend error codes, and is itself unit-tested (`tests/api.test.ts`).
- Relationship view: a Contact's detail payload includes every Company it's
  linked to (not just one), proving the many-to-many model surfaces in the UI.

## How acceptance criteria are met
- **Backend-enforced, not UI-simulated:** every page is a thin client over
  the Express API; validation, dedupe, RBAC, and stage-transition rules all
  live in `backend/src/routes/*` and `middleware/*`, never in the frontend.
- **Runs from documented setup:** see root `README.md` → "Local development".
- **Tests:** `frontend/tests/api.test.ts` (Vitest + Testing Library, 3 tests,
  passing — see `docs/assessments/evidence/frontend-vitest.txt`).
  `frontend/e2e/login_and_lead.spec.ts` is a Playwright e2e spec covering the
  full login → create-lead journey; run with `npm run test:e2e` once
  `npx playwright install` and the stack are up (not executed inside this
  sandbox — see `docs/deployment.md` for why).
- **Production build:** `npm run build` compiles with zero TypeScript errors
  (captured in `evidence/frontend-build.txt`).

## Known limitations / honest scope notes
- The Kanban uses native HTML5 drag-and-drop rather than a drag library —
  functionally complete, visually simpler.
- No pixel-perfect design system; Tailwind utility classes only.
