const express = require('express');
const crypto = require('crypto');
const { z } = require('zod');
const { query, withTransaction } = require('../config/db');
const { validateBody } = require('../middleware/validate');
const { ApiError } = require('../middleware/errorHandler');
const { computeDedupeKey } = require('../utils/dedupe');
const { enqueueAutomationEvent } = require('../jobs/automationQueue');

const router = express.Router();

function verifySignature(req) {
  const signature = req.headers['x-clientsphere-signature'];
  const secret = process.env.WEBHOOK_SHARED_SECRET;
  if (!signature || !secret || !req.rawBody) return false;
  // HMAC the exact raw bytes received (captured by express.json's `verify`
  // hook) — never the re-serialized parsed object, whose key order can
  // differ from what the sender actually signed.
  const expected = crypto.createHmac('sha256', secret).update(req.rawBody).digest('hex');
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const leadCaptureSchema = z.object({
  externalId: z.string().min(1),
  firstName: z.string().min(1),
  lastName: z.string().optional(),
  email: z.string().email().optional(),
  phone: z.string().optional(),
  companyName: z.string().optional(),
  orgId: z.string().uuid(),
});

/**
 * External lead-capture endpoint (e.g. a marketing landing page / form
 * provider). Verified by HMAC signature, and idempotent on (source,
 * externalId) so a provider's at-least-once retry never creates duplicates.
 */
router.post('/lead-capture', validateBody(leadCaptureSchema), async (req, res, next) => {
  try {
    if (!verifySignature(req)) throw new ApiError(401, 'invalid_signature', 'Webhook signature verification failed');
    const b = req.body;

    const result = await withTransaction(async (client) => {
      const existingEvent = await client.query('SELECT id FROM webhook_events WHERE source=$1 AND external_id=$2', ['lead_capture_form', b.externalId]);
      if (existingEvent.rows.length) {
        return { duplicateEvent: true };
      }
      await client.query(
        `INSERT INTO webhook_events (org_id, source, external_id, payload, processed_at) VALUES ($1,$2,$3,$4,now())`,
        [b.orgId, 'lead_capture_form', b.externalId, JSON.stringify(b)]
      );
      const dedupeKey = computeDedupeKey({ email: b.email, firstName: b.firstName, lastName: b.lastName, companyName: b.companyName });
      const existingLead = dedupeKey ? await client.query('SELECT id FROM leads WHERE org_id=$1 AND dedupe_key=$2', [b.orgId, dedupeKey]) : { rows: [] };
      if (existingLead.rows.length) return { duplicateLead: true, leadId: existingLead.rows[0].id };

      const leadResult = await client.query(
        `INSERT INTO leads (org_id, first_name, last_name, email, phone, company_name, source, dedupe_key) VALUES ($1,$2,$3,$4,$5,$6,'webhook_lead_capture',$7) RETURNING *`,
        [b.orgId, b.firstName, b.lastName, b.email, b.phone, b.companyName, dedupeKey]
      );
      return { lead: leadResult.rows[0] };
    });

    if (result.lead) {
      await enqueueAutomationEvent({ orgId: b.orgId, triggerType: 'record_created', entityType: 'lead', entityId: result.lead.id });
    }
    res.status(202).json(result);
  } catch (err) {
    next(err);
  }
});

const telephonySchema = z.object({
  externalId: z.string().min(1),
  orgId: z.string().uuid(),
  contactPhone: z.string(),
  direction: z.enum(['inbound', 'outbound']),
  durationSeconds: z.number().int().min(0),
  outcome: z.string().optional(),
});

/** Mock telephony provider webhook — logs the call as an Activity. */
router.post('/telephony', validateBody(telephonySchema), async (req, res, next) => {
  try {
    if (!verifySignature(req)) throw new ApiError(401, 'invalid_signature', 'Webhook signature verification failed');
    const b = req.body;
    const created = await withTransaction(async (client) => {
      const existingEvent = await client.query('SELECT id FROM webhook_events WHERE source=$1 AND external_id=$2', ['telephony_mock', b.externalId]);
      if (existingEvent.rows.length) return { duplicateEvent: true };
      await client.query(`INSERT INTO webhook_events (org_id, source, external_id, payload, processed_at) VALUES ($1,$2,$3,$4,now())`, [b.orgId, 'telephony_mock', b.externalId, JSON.stringify(b)]);
      const contactResult = await client.query('SELECT id, owner_id FROM contacts WHERE org_id=$1 AND phone=$2 LIMIT 1', [b.orgId, b.contactPhone]);
      const contact = contactResult.rows[0];
      const activityResult = await client.query(
        `INSERT INTO activities (org_id, type, subject, body, related_type, related_id, owner_id, status, completed_at)
         VALUES ($1,'call',$2,$3,'contact',$4,$5,'completed', now()) RETURNING *`,
        [b.orgId, `${b.direction} call (${b.durationSeconds}s)`, b.outcome || null, contact ? contact.id : null, contact ? contact.owner_id : null]
      );
      return { activity: activityResult.rows[0] };
    });
    res.status(202).json(created);
  } catch (err) {
    next(err);
  }
});

const integrationSchema = z.object({
  type: z.enum(['email', 'calendar', 'telephony', 'webhook_lead_capture']),
  consentGiven: z.boolean(),
  config: z.record(z.any()).default({}),
});

router.get('/integrations', require('../middleware/auth').requireAuth, require('../middleware/rbac').requirePermission('automation:read', 'automation:*'), async (req, res, next) => {
  try {
    const result = await query('SELECT * FROM integrations WHERE org_id=$1', [req.user.orgId]);
    res.json({ data: result.rows });
  } catch (err) {
    next(err);
  }
});

router.post('/integrations', require('../middleware/auth').requireAuth, require('../middleware/rbac').requirePermission('automation:*'), validateBody(integrationSchema), async (req, res, next) => {
  try {
    const b = req.body;
    if (!b.consentGiven) throw new ApiError(400, 'consent_required', 'Explicit consent is required to enable this integration (sandbox only)');
    const result = await query(
      `INSERT INTO integrations (org_id, type, status, consent_given, config) VALUES ($1,$2,'connected',$3,$4) RETURNING *`,
      [req.user.orgId, b.type, b.consentGiven, JSON.stringify(b.config)]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
