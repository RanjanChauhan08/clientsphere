# Assessment 13 — CRM API Documentation

**Objective:** Document lead, contact, company, opportunity, activity, import, automation, and webhook APIs including pagination and errors.

## What was built
- `docs/api/openapi.yaml` — OpenAPI 3.0.3 spec covering all 18 route groups
  (auth, leads incl. convert/score, contacts, companies, pipelines,
  opportunities incl. transition, activities incl. complete, imports,
  automation rules/executions, webhooks). Documents the shared pagination
  shape (`Pagination` schema) and the shared error envelope (`Error`
  schema) once, referenced everywhere, plus per-endpoint error codes
  (409 duplicate, 401 bad signature, 400 invalid stage, etc.) that match
  what the test suite actually asserts.
- `docs/api/postman_collection.json` — a working Postman collection with a
  `baseUrl` + `accessToken` collection variable; the Login request has a
  test script that captures `accessToken` automatically so every
  subsequent request in the collection is pre-authenticated.

## How acceptance criteria are met
- **Validity, verified in this environment:** the OpenAPI file parses
  cleanly with a YAML/OpenAPI loader (`docs/assessments/evidence/openapi-valid.txt`);
  the Postman collection is valid JSON
  (`docs/assessments/evidence/postman-valid.txt`).
- **Accuracy:** every documented path/method/status code corresponds to an
  actual route in `backend/src/routes/*` and an actual assertion in the
  test suite — this doc was written *from* the code and tests, not from
  memory of the spec.

## Known limitations
- Request/response bodies are typed at a representative level (key fields),
  not a field-for-field exhaustive schema for every nested object
  (e.g. `score_factors`' exact shape is documented in prose in Assessment
  05/06, not as a strict JSON Schema here).
