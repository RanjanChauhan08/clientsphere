const express = require('express');
const multer = require('multer');
const axios = require('axios');
const { query, withTransaction } = require('../config/db');
const { requirePermission } = require('../middleware/rbac');
const { ApiError } = require('../middleware/errorHandler');
const { computeDedupeKey } = require('../utils/dedupe');

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

/**
 * Import wizard backend: the uploaded CSV is sent to the Python intelligence
 * service for normalization, validation, and duplicate-candidate detection
 * (Assessment 05). Express then does the authoritative, transactional
 * insert/skip against Postgres and owns the final dedupe decision.
 */
router.post('/leads', requirePermission('imports:*'), upload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) throw new ApiError(400, 'missing_file', 'A CSV file is required under the "file" field');

    const base = process.env.INTELLIGENCE_SERVICE_URL || 'http://localhost:8000';
    let processed;
    try {
      const { data } = await axios.post(`${base}/leads/import/normalize`, { csv: req.file.buffer.toString('utf-8') });
      processed = data;
    } catch (err) {
      throw new ApiError(502, 'intelligence_service_unavailable', 'The import normalization service is unreachable', { originalError: err.message });
    }

    const report = { validRows: [], invalidRows: [], duplicateRows: [] };

    const importRecord = await withTransaction(async (client) => {
      for (const row of processed.rows) {
        if (row.errors && row.errors.length) {
          report.invalidRows.push({ row: row.original, errors: row.errors });
          continue;
        }
        if (row.duplicate_in_batch) {
          report.duplicateRows.push({ row, reason: 'duplicate_within_uploaded_file' });
          continue;
        }
        const dedupeKey = computeDedupeKey({ email: row.email, firstName: row.first_name, lastName: row.last_name, companyName: row.company_name });
        const existing = dedupeKey
          ? await client.query('SELECT id FROM leads WHERE org_id=$1 AND dedupe_key=$2', [req.user.orgId, dedupeKey])
          : { rows: [] };
        if (existing.rows.length) {
          report.duplicateRows.push({ row, existingLeadId: existing.rows[0].id });
          continue;
        }
        const inserted = await client.query(
          `INSERT INTO leads (org_id, first_name, last_name, email, phone, company_name, source, score, score_factors, dedupe_key, owner_id)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
          [req.user.orgId, row.first_name, row.last_name, row.email, row.phone, row.company_name, row.source || 'csv_import', row.score || 0, JSON.stringify(row.score_factors || {}), dedupeKey, req.user.id]
        );
        report.validRows.push({ leadId: inserted.rows[0].id, email: row.email });
      }

      const result = await client.query(
        `INSERT INTO imports (org_id, filename, entity_type, status, total_rows, success_rows, failed_rows, duplicate_rows, report, created_by)
         VALUES ($1,$2,'lead','completed',$3,$4,$5,$6,$7,$8) RETURNING *`,
        [
          req.user.orgId,
          req.file.originalname,
          processed.rows.length,
          report.validRows.length,
          report.invalidRows.length,
          report.duplicateRows.length,
          JSON.stringify(report),
          req.user.id,
        ]
      );
      return result.rows[0];
    });

    res.status(201).json(importRecord);
  } catch (err) {
    next(err);
  }
});

router.get('/:id', requirePermission('imports:*'), async (req, res, next) => {
  try {
    const result = await query('SELECT * FROM imports WHERE id=$1 AND org_id=$2', [req.params.id, req.user.orgId]);
    if (!result.rows[0]) throw new ApiError(404, 'not_found', 'Import not found');
    res.json(result.rows[0]);
  } catch (err) {
    next(err);
  }
});

router.get('/', requirePermission('imports:*'), async (req, res, next) => {
  try {
    const result = await query('SELECT id, filename, status, total_rows, success_rows, failed_rows, duplicate_rows, created_at FROM imports WHERE org_id=$1 ORDER BY created_at DESC', [req.user.orgId]);
    res.json({ data: result.rows });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
