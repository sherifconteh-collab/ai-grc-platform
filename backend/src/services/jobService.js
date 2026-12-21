// @tier: community
const fs = require('fs');
const path = require('path');
const { createHash } = require('crypto');
const pool = require('../config/database');
const { processPendingWebhookDeliveries } = require('./webhookService');
const { generateReportFile } = require('./scheduledReportService');
const { sendReportEmail } = require('./emailService');
const { validateRecipients } = require('./reportRecipientPolicy');
const { log, serializeError } = require('../utils/logger');
const { BASELINE_SCOPE_PREDICATE } = require('./baselineScope');
const { UPLOADS_DIR } = require('../config/paths');

const SCHEDULE_INTERVAL_MS = Object.freeze({
  daily: 24 * 60 * 60 * 1000,
  weekly: 7 * 24 * 60 * 60 * 1000,
  monthly: 30 * 24 * 60 * 60 * 1000,
  quarterly: 91 * 24 * 60 * 60 * 1000
});

async function enqueueJob({ organizationId = null, jobType, payload = {}, createdBy = null, runAfter = null }) {
  const result = await pool.query(
    `INSERT INTO platform_jobs (
       organization_id, job_type, payload, status, run_after, created_by
     )
     VALUES ($1, $2, $3::jsonb, 'queued', COALESCE($4, NOW()), $5)
     RETURNING *`,
    [organizationId, jobType, JSON.stringify(payload || {}), runAfter, createdBy]
  );
  return result.rows[0];
}

async function runRetentionCleanup({ organizationId }) {
  const policyResult = await pool.query(
    `SELECT id, retention_days
     FROM data_retention_policies
     WHERE organization_id = $1
       AND active = true
       AND auto_enforce = true
       AND resource_type = 'evidence'
     ORDER BY retention_days ASC`,
    [organizationId]
  );

  if (policyResult.rows.length === 0) {
    return { removed: 0, skipped: 0, reason: 'No active evidence retention policy.' };
  }

  const strictestDays = Math.min(...policyResult.rows.map((p) => Number(p.retention_days || 365)));

  const candidates = await pool.query(
    `SELECT e.id, e.file_path
     FROM evidence e
     WHERE e.organization_id = $1
       AND (
         e.retention_until < CURRENT_DATE
         OR e.created_at < NOW() - ($2 || ' days')::interval
       )`,
    [organizationId, String(strictestDays)]
  );

  let removed = 0;
  let skipped = 0;

  for (const row of candidates.rows) {
    const holdResult = await pool.query(
      `SELECT 1
       FROM legal_holds
       WHERE organization_id = $1
         AND active = true
         AND resource_type = 'evidence'
         AND (resource_id IS NULL OR resource_id = $2)
       LIMIT 1`,
      [organizationId, row.id]
    );

    if (holdResult.rows.length > 0) {
      skipped += 1;
      continue;
    }

    await pool.query(
      `DELETE FROM evidence
       WHERE organization_id = $1 AND id = $2`,
      [organizationId, row.id]
    );

    if (row.file_path && fs.existsSync(row.file_path)) {
      try {
        fs.unlinkSync(row.file_path);
      } catch (error) {
        // Ignore file delete errors, DB record is removed.
      }
    }

    removed += 1;
  }

  return { removed, skipped, policy_days: strictestDays };
}

// AU-11 (Audit Record Retention).
//
// Audit records previously had no retention path at all: data_retention_policies
// names 'audit_logs' as an intended resource_type, but enforcement only ever
// looked at evidence, so records accumulated indefinitely. Two properties make
// deleting audit records different from deleting evidence, and both are
// enforced here rather than left to the caller.
//
// 1. A floor. Retention that can be set arbitrarily low is an attacker's
//    delete button: set the policy to one day, wait, and the trail is gone
//    within policy. AUDIT_LOG_MIN_RETENTION_DAYS raises the floor for a
//    deployment (FedRAMP High wants 1095), and AUDIT_RETENTION_ABSOLUTE_FLOOR
//    is the value no policy or environment variable can go below.
//
// 2. The append-only trigger. Purging necessarily disables the protection
//    added for AU-9, which is the one moment the table is writable. The window
//    is therefore held inside a single transaction -- so a failure rolls the
//    trigger back on -- kept as narrow as possible, and the purge itself is
//    written to the audit trail so the deletion is visible in the record it
//    modified.
//
// Legal holds are honored: a hold covering audit_logs suspends the purge
// entirely rather than deleting around it, because a partial purge under hold
// is harder to explain to an assessor than none at all.
const AUDIT_RETENTION_ABSOLUTE_FLOOR_DAYS = 90;

async function runAuditLogRetention({ organizationId }) {
  const configuredFloor = Number(process.env.AUDIT_LOG_MIN_RETENTION_DAYS || 365);
  const floorDays = Math.max(
    AUDIT_RETENTION_ABSOLUTE_FLOOR_DAYS,
    Number.isFinite(configuredFloor) ? configuredFloor : 365
  );

  const policyResult = await pool.query(
    `SELECT id, retention_days
       FROM data_retention_policies
      WHERE organization_id = $1
        AND active = true
        AND auto_enforce = true
        AND resource_type = 'audit_logs'
      ORDER BY retention_days ASC`,
    [organizationId]
  );

  if (policyResult.rows.length === 0) {
    return { removed: 0, reason: 'No active audit_logs retention policy.' };
  }

  const holdResult = await pool.query(
    `SELECT 1
       FROM legal_holds
      WHERE organization_id = $1
        AND active = true
        AND resource_type = 'audit_logs'
      LIMIT 1`,
    [organizationId]
  );
  if (holdResult.rows.length > 0) {
    return { removed: 0, reason: 'Legal hold active on audit_logs; purge suspended.' };
  }

  const requestedDays = Math.min(...policyResult.rows.map((p) => Number(p.retention_days || floorDays)));
  const effectiveDays = Math.max(floorDays, requestedDays);
  const floorApplied = effectiveDays !== requestedDays;

  const client = await pool.connect();
  let removed = 0;
  try {
    await client.query('BEGIN');

    const { rows: [{ count }] } = await client.query(
      `SELECT COUNT(*)::int AS count
         FROM audit_logs
        WHERE organization_id = $1
          AND created_at < NOW() - ($2 || ' days')::interval`,
      [organizationId, String(effectiveDays)]
    );

    // AU-9(3): the purge is about to orphan the oldest survivor's prev_hash,
    // because the record it points at is one of the rows being deleted. That
    // is a legitimate discontinuity, but a hash chain cannot tell a legitimate
    // break from a tampered one on its own -- so record the boundary here and
    // let scripts/verify-audit-chain.js match breaks against these records.
    let boundaryHash = null;
    if (count > 0) {
      const { rows: [boundary] } = await client.query(
        `SELECT record_hash
           FROM audit_logs
          WHERE organization_id = $1
            AND created_at < NOW() - ($2 || ' days')::interval
          ORDER BY created_at DESC, id DESC
          LIMIT 1`,
        [organizationId, String(effectiveDays)]
      );
      boundaryHash = boundary ? boundary.record_hash : null;

      // The narrowest possible window in which audit_logs is writable.
      await client.query('ALTER TABLE audit_logs DISABLE TRIGGER audit_logs_no_update');
      try {
        const del = await client.query(
          `DELETE FROM audit_logs
            WHERE organization_id = $1
              AND created_at < NOW() - ($2 || ' days')::interval`,
          [organizationId, String(effectiveDays)]
        );
        removed = del.rowCount || 0;
      } finally {
        await client.query('ALTER TABLE audit_logs ENABLE TRIGGER audit_logs_no_update');
      }

      // Record the purge in the trail it just modified. Inside the same
      // transaction, so a rollback discards the claim along with the deletion.
      await client.query(
        `INSERT INTO audit_logs
           (organization_id, event_type, resource_type, details, success, outcome, source_system, created_at)
         VALUES ($1, 'audit.retention_purge', 'audit_log', $2::jsonb, true, 'success', 'retention-job', NOW())`,
        [organizationId, JSON.stringify({
          removed,
          effective_retention_days: effectiveDays,
          requested_retention_days: requestedDays,
          floor_days: floorDays,
          floor_applied: floorApplied,
          policy_ids: policyResult.rows.map((p) => p.id),
          // AU-9(3): the hash of the last record this purge removed. The chain
          // verifier uses it to distinguish this expected break from tampering.
          chain_boundary_hash: boundaryHash,
          chain_break: true
        })]
      );
    }

    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    log('error', 'audit.retention_purge_failed',
      { organizationId, effectiveDays, error: serializeError(error) });
    throw error;
  } finally {
    client.release();
  }

  if (floorApplied) {
    log('warn', 'audit.retention_floor_applied', {
      organizationId,
      requestedDays,
      effectiveDays,
      floorDays
    });
  }

  return { removed, effective_retention_days: effectiveDays, floor_applied: floorApplied };
}

async function runJob(jobRow) {
  const payload = jobRow.payload || {};
  switch (jobRow.job_type) {
    case 'webhook_flush':
      return processPendingWebhookDeliveries({
        organizationId: jobRow.organization_id || payload.organizationId || null,
        limit: payload.limit || 50
      });
    case 'retention_cleanup':
      if (!jobRow.organization_id) {
        return { removed: 0, skipped: 0, reason: 'No organization_id on job.' };
      }
      return runRetentionCleanup({ organizationId: jobRow.organization_id });
    case 'audit_log_retention':
      if (!jobRow.organization_id) {
        return { removed: 0, reason: 'No organization_id on job.' };
      }
      return runAuditLogRetention({ organizationId: jobRow.organization_id });
    case 'integration_sync':
      // Background connector sync is not implemented; never report a sync
      // that did not happen. Connectors run on demand via the integrations hub.
      return {
        noop: true,
        synced: false,
        connector_id: payload.connectorId || null,
        reason: 'Background integration sync is not implemented; use POST /integrations-hub/connectors/:id/run.'
      };
    case 'evidence_auto_collect':
      if (!jobRow.organization_id) {
        return { noop: true, reason: 'No organization_id on job.' };
      }
      return runScheduledEvidenceCollection({ organizationId: jobRow.organization_id });
    case 'compliance_snapshot':
      return runComplianceSnapshot({ organizationId: jobRow.organization_id || null });
    case 'scheduled_report_run':
      return runScheduledReport({ scheduledReportId: payload.scheduledReportId, organizationId: jobRow.organization_id });
    default:
      return { noop: true, reason: `Unsupported job type: ${jobRow.job_type}` };
  }
}


async function runComplianceSnapshot({ organizationId }) {
  const today = new Date().toISOString().split('T')[0];
  const orgFilter = organizationId ? 'AND of2.organization_id = $2' : '';
  const params = organizationId ? [today, organizationId] : [today];
  const result = await pool.query(
    `INSERT INTO compliance_snapshots
       (organization_id, framework_id, snapshot_date,
        total_controls, implemented, partial, not_implemented, compliance_pct)
     SELECT
       of2.organization_id,
       of2.framework_id,
       $1::date AS snapshot_date,
       COUNT(fc.id)::int AS total_controls,
       -- 'verified' counts as implemented here. It was previously omitted, so
       -- the trend snapshots this job writes reported a lower percentage than
       -- the compliance gate did for the same organization on the same day,
       -- despite the two describing the same measure. Verifying a control made
       -- the trend line go down.
       COUNT(ci.id) FILTER (WHERE ci.status IN ('implemented', 'verified', 'satisfied_via_crosswalk'))::int AS implemented,
       COUNT(ci.id) FILTER (WHERE ci.status = 'partial')::int AS partial,
       COUNT(ci.id) FILTER (WHERE ci.status NOT IN ('implemented', 'verified', 'satisfied_via_crosswalk', 'partial') OR ci.id IS NULL)::int AS not_implemented,
       CASE WHEN COUNT(fc.id) > 0
            THEN ROUND((COUNT(ci.id) FILTER (WHERE ci.status IN ('implemented', 'verified', 'satisfied_via_crosswalk'))::numeric
                        / COUNT(fc.id)::numeric) * 100, 2)
            ELSE 0
       END AS compliance_pct
     FROM organization_frameworks of2
     JOIN frameworks f ON f.id = of2.framework_id
     JOIN framework_controls fc ON fc.framework_id = of2.framework_id
     JOIN organizations o ON o.id = of2.organization_id
     LEFT JOIN control_implementations ci
       ON ci.control_id = fc.id AND ci.organization_id = of2.organization_id
     WHERE true ` + orgFilter + BASELINE_SCOPE_PREDICATE + `
     GROUP BY of2.organization_id, of2.framework_id
     ON CONFLICT (organization_id, framework_id, snapshot_date) DO UPDATE
       SET total_controls   = EXCLUDED.total_controls,
           implemented      = EXCLUDED.implemented,
           partial          = EXCLUDED.partial,
           not_implemented  = EXCLUDED.not_implemented,
           compliance_pct   = EXCLUDED.compliance_pct`,
    params
  );
  return { snapshots_written: result.rowCount, date: today };
}

async function runScheduledReport({ scheduledReportId, organizationId }) {
  if (!scheduledReportId || !organizationId) {
    return { noop: true, reason: 'scheduledReportId and organizationId required' };
  }
  const reportResult = await pool.query(
    `SELECT sr.*, o.name AS organization_name
       FROM scheduled_reports sr
       JOIN organizations o ON o.id = sr.organization_id
      WHERE sr.id = $1 AND sr.organization_id = $2`,
    [scheduledReportId, organizationId]
  );
  if (reportResult.rows.length === 0) {
    return { noop: true, reason: 'Scheduled report not found' };
  }
  const report = reportResult.rows[0];
  const nextRunAt = new Date(Date.now() + (SCHEDULE_INTERVAL_MS[report.schedule] || SCHEDULE_INTERVAL_MS.monthly));

  let delivered = false;
  let deliveryError = null;

  // #941: re-validate the stored recipients at send time. A list that was
  // valid when saved can stop satisfying the policy (recipient left the org,
  // allow-list narrowed), and the route checks cannot cover rows written
  // before this change. Fail closed: a disallowed recipient blocks the whole
  // delivery — silently dropping addresses would hide a misdelivery, and
  // delivering to a disallowed address would breach the policy.
  let allowedRecipients = [];
  try {
    let storedRecipients = report.recipients;
    if (typeof storedRecipients === 'string') {
      try {
        storedRecipients = JSON.parse(storedRecipients);
      } catch (err) {
        storedRecipients = [storedRecipients];
      }
    }
    const validation = await validateRecipients(pool, organizationId, storedRecipients || []);
    if (validation.rejected.length > 0) {
      const rejected = validation.rejected.map((r) => r.email || 'invalid recipient').join(', ');
      throw new Error(`Recipients must belong to your organization unless their domain is allow-listed: ${rejected}`);
    }
    allowedRecipients = validation.allowed;
  } catch (error) {
    deliveryError = error.message;
    log('error', 'scheduled_report.recipients_rejected', { scheduledReportId, error: error.message });
  }

  if (!deliveryError) {
    try {
      const file = await generateReportFile({
        organizationId,
        orgName: report.organization_name,
        reportType: report.report_type,
        format: report.format
      });
      delivered = await sendReportEmail({
        orgId: organizationId,
        recipients: allowedRecipients,
        subject: `ControlWeave scheduled report: ${report.name}`,
        reportName: report.name,
        attachment: file
      });
    } catch (error) {
      deliveryError = error.message;
      log('error', 'scheduled_report.run_failed', { scheduledReportId, error: error.message });
    }
  }


  await pool.query(
    'UPDATE scheduled_reports SET last_run_at = NOW(), next_run_at = $2 WHERE id = $1',
    [scheduledReportId, nextRunAt]
  );

  return {
    executed: true,
    report_id: scheduledReportId,
    report_type: report.report_type,
    delivered,
    delivery_error: deliveryError,
    next_run_at: nextRunAt.toISOString()
  };
}

async function runScheduledEvidenceCollection({ organizationId }) {
  const splunkService = require('./splunkService');

  const uploadsDir = UPLOADS_DIR;
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }

  // Atomically claim up to 20 due rules using FOR UPDATE SKIP LOCKED so that
  // concurrent job workers cannot process the same rule twice.
  const claimed = await pool.query(
    `WITH due AS (
       SELECT id FROM evidence_collection_rules
       WHERE organization_id = $1
         AND enabled = true
         AND schedule <> 'manual'
         AND next_run_at <= NOW()
       ORDER BY next_run_at ASC
       LIMIT 20
       FOR UPDATE SKIP LOCKED
     )
     UPDATE evidence_collection_rules
     SET last_run_status = 'running',
         last_run_at     = NOW(),
         last_run_error  = NULL,
         updated_at      = NOW()
     FROM due
     WHERE evidence_collection_rules.id = due.id
     RETURNING evidence_collection_rules.*`,
    [organizationId]
  );

  let triggered = 0;
  let failed = 0;

  for (const rule of claimed.rows) {
    try {
      let evidenceId = null;
      let resultCount = 0;

      if (rule.source_type === 'splunk') {
        const settings = await splunkService.getOrgSplunkSettings(organizationId);
        if (!settings.baseUrl || !settings.apiToken) {
          throw new Error('Splunk not configured');
        }
        const sc = rule.source_config || {};
        const searchResult = await splunkService.runSearch(
          { baseUrl: settings.baseUrl, apiToken: settings.apiToken, defaultIndex: settings.defaultIndex },
          { search: sc.search, earliestTime: sc.earliest_time, latestTime: sc.latest_time, maxEvents: sc.max_events }
        );

        resultCount = searchResult.results.length;
        const evidencePayload = {
          auto_collected: true,
          rule_id: rule.id,
          rule_name: rule.name,
          source: 'splunk',
          imported_at: new Date().toISOString(),
          query: {
            search: searchResult.search,
            earliest_time: sc.earliest_time || '-24h@h',
            latest_time: sc.latest_time || 'now',
            sid: searchResult.sid
          },
          summary: { result_count: resultCount },
          results: searchResult.results
        };

        const fileBody = Buffer.from(JSON.stringify(evidencePayload, null, 2), 'utf8');
        const fileHash = createHash('sha384').update(fileBody).digest('hex');
        const safeName = String(rule.name || 'auto').replace(/[^a-zA-Z0-9-_ ]/g, '').trim().substring(0, 80);
        const fileName = `${safeName}-${new Date().toISOString().split('T')[0]}.json`;
        const diskName = `${Date.now()}-${Math.round(Math.random() * 1e9)}-auto.json`;
        const filePath = path.join(uploadsDir, diskName);
        fs.writeFileSync(filePath, fileBody);

        const retentionDays = Number(process.env.EVIDENCE_DEFAULT_RETENTION_DAYS || 365);
        const retentionDate = new Date();
        retentionDate.setDate(retentionDate.getDate() + Math.max(1, retentionDays));
        const retentionUntil = retentionDate.toISOString().split('T')[0];

        const ins = await pool.query(
          `INSERT INTO evidence (
             organization_id, uploaded_by, file_name, file_path, file_size, mime_type,
             description, tags, integrity_hash_sha256, evidence_version, retention_until,
             integrity_verified_at
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 1, $10, NOW())
           RETURNING id`,
          [
            organizationId,
            rule.created_by,
            fileName,
            filePath,
            fileBody.length,
            'application/json',
            `Auto-collected from Splunk by rule "${rule.name}" (${resultCount} event${resultCount === 1 ? '' : 's'})`,
            Array.isArray(rule.tags) ? rule.tags : [],
            fileHash,
            retentionUntil
          ]
        );
        evidenceId = ins.rows[0].id;

        const controlIds = Array.isArray(rule.control_ids) ? rule.control_ids : [];
        if (controlIds.length > 0) {
          const validRows = await pool.query(
            'SELECT id FROM framework_controls WHERE id = ANY($1::uuid[])',
            [controlIds]
          );
          for (const row of validRows.rows) {
            await pool.query(
              `INSERT INTO evidence_control_links (evidence_id, control_id, notes, organization_id)
               SELECT $1, $2, $3, e.organization_id FROM evidence e WHERE e.id = $1
               ON CONFLICT DO NOTHING`,
              [evidenceId, row.id, `Auto-linked by rule "${rule.name}"`]
            );
          }
        }
      } else {
        throw new Error(`source_type "${rule.source_type}" not supported in scheduled collection`);
      }

      const nextRunAt = computeNextRunAt(rule.schedule);
      await pool.query(
        `UPDATE evidence_collection_rules
         SET last_run_status = 'success', last_run_error = NULL,
             last_evidence_id = $2, next_run_at = $3, updated_at = NOW()
         WHERE id = $1`,
        [rule.id, evidenceId, nextRunAt]
      );
      triggered++;
    } catch (err) {
      const nextRunAt = computeNextRunAt(rule.schedule);
      await pool.query(
        `UPDATE evidence_collection_rules
         SET last_run_status = 'error', last_run_error = $2, next_run_at = $3, updated_at = NOW()
         WHERE id = $1`,
        [rule.id, String(err.message || err).slice(0, 1000), nextRunAt]
      );
      failed++;
    }
  }

  return { triggered, failed, rules_processed: claimed.rows.length };
}

function computeNextRunAt(schedule) {
  const now = new Date();
  if (schedule === 'daily') { now.setDate(now.getDate() + 1); return now.toISOString(); }
  if (schedule === 'weekly') { now.setDate(now.getDate() + 7); return now.toISOString(); }
  if (schedule === 'monthly') { now.setMonth(now.getMonth() + 1); return now.toISOString(); }
  return null;
}

async function processPendingJobs({ organizationId = null, limit = 20 } = {}) {
  const boundedLimit = Math.max(1, Math.min(100, Number(limit) || 20));
  const params = [];
  let where = `
    status = 'queued'
    AND run_after <= NOW()
  `;

  if (organizationId) {
    params.push(organizationId);
    where += ` AND organization_id = $${params.length}`;
  }

  params.push(boundedLimit);

  const jobsResult = await pool.query(
    `SELECT *
     FROM platform_jobs
     WHERE ${where}
     ORDER BY created_at ASC
     LIMIT $${params.length}`,
    params
  );

  let completed = 0;
  let failed = 0;
  const details = [];

  for (const job of jobsResult.rows) {
    await pool.query(
      `UPDATE platform_jobs
       SET status = 'running',
           attempts = attempts + 1,
           started_at = NOW(),
           updated_at = NOW()
       WHERE id = $1`,
      [job.id]
    );

    try {
      const result = await runJob(job);
      await pool.query(
        `UPDATE platform_jobs
         SET status = 'completed',
             result = $2::jsonb,
             finished_at = NOW(),
             updated_at = NOW()
         WHERE id = $1`,
        [job.id, JSON.stringify(result || {})]
      );
      completed += 1;
      details.push({ id: job.id, status: 'completed', result });
    } catch (error) {
      const maxAttempts = Number(job.max_attempts || 5);
      const nextStatus = Number(job.attempts || 0) + 1 >= maxAttempts ? 'failed' : 'queued';
      await pool.query(
        `UPDATE platform_jobs
         SET status = $2,
             error_message = $3,
             run_after = CASE WHEN $2 = 'queued' THEN NOW() + interval '5 minutes' ELSE run_after END,
             finished_at = CASE WHEN $2 = 'failed' THEN NOW() ELSE NULL END,
             updated_at = NOW()
         WHERE id = $1`,
        [job.id, nextStatus, String(error.message || error).slice(0, 2000)]
      );
      failed += 1;
      details.push({ id: job.id, status: nextStatus, error: error.message });
    }
  }

  return {
    attempted: jobsResult.rows.length,
    completed,
    failed,
    details
  };
}

module.exports = {
  enqueueJob,
  processPendingJobs,
  runRetentionCleanup,
  runAuditLogRetention,
  runScheduledReport
};
