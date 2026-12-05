# Assessment 08 — CRM External Integrations

**Objective:** Integrate email/calendar sandbox, telephony mock/webhook, external lead-capture endpoint. Store consent and integration status appropriately.

## What was built
- `backend/src/routes/webhooks.routes.js`:
  - `POST /webhooks/lead-capture` — public, **HMAC-SHA256 signature
    verified** over the raw request body (`x-clientsphere-signature`
    header, constant-time comparison via `crypto.timingSafeEqual`).
    **Idempotent**: `webhook_events` has a `UNIQUE(source, external_id)`
    constraint, so a provider's at-least-once retry never creates a
    duplicate lead.
  - `POST /webhooks/telephony` — same signature + idempotency pattern;
    mock telephony events are logged as a completed `call` Activity linked
    to the matching contact.
  - `POST/GET /integrations` — connects email/calendar/telephony/webhook
    integrations; **requires explicit `consentGiven: true`** or the request
    is rejected (400 `consent_required`) — consent is stored, not assumed.
- Per the brief's own instruction ("Use synthetic data and sandbox
  services... do not process real payments/medical/identity data"), email
  and calendar are **sandboxed** (status + consent tracking only, no real
  OAuth to a live mailbox) and telephony is a **documented mock** — this is
  disclosed here, not presented as a completed production integration.

## How acceptance criteria are met
- **Tests:** `backend/tests/08_webhooks_integrations.test.js` — a bad/missing
  signature is rejected (401), a signed webhook is idempotent on retry (one
  lead, not two), and connecting an integration without consent is rejected
  (400). Passing — see evidence file.

## Known limitations (explicitly disclosed, not hidden)
- No real third-party OAuth flow is implemented; `integrations.config` is a
  JSONB placeholder for where real provider tokens would go.
- Telephony/webhook *outbound* dispatch (as opposed to inbound receipt) is
  mocked in the automation engine (Assessment 07).
