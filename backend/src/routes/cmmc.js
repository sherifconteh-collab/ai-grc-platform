/**
 * CMMC assessment workflow routes: packages, phase history and scope versions.
 * Specification: docs/execution/cmmc-assessment/SPEC.md. Same layered limiters as rmf.js.
 * Self-assessment support only: nothing here records or implies a certification.
 */

const express = require('express');
const router = express.Router();
const pool = require('../config/database');
const rateLimit = require('express-rate-limit');
const { authenticate, requirePermission } = require('../middleware/auth');
const { createRateLimiter } = require('../middleware/rateLimit');
const auditService = require('../services/auditService');
const assessmentService = require('../services/cmmcAssessmentService');
const { log } = require('../utils/logger');
const { trimStr, parseTransitionRequest, checkMove } = require('../services/packageLifecycle');
const { PHASES, STATUSES, LEVELS, SCOPE_CATEGORIES, gateProblems } = require('../services/cmmcLifecycleService');

router.use(rateLimit({ windowMs: 15 * 60 * 1000, max: 120 }));
router.use(authenticate);
router.use(createRateLimiter({
  label: 'cmmc',
  windowMs: 15 * 60 * 1000,
  max: 120,
  keyGenerator: (req) => `org:${req.user?.organization_id || req.ip}`
}));

const MAX_ASSETS = 500;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function audit(req, eventType, resourceId, details) {
  try {
    await auditService.logFromRequest(req, { eventType, resourceType: 'cmmc_package', resourceId, details });
  } catch (error) {
    log('warn', 'cmmc.audit_failed', { eventType });
  }
}

function fail(res, status, error) {
  return res.status(status).json({ success: false, error });
}

function isUuid(value) {
  return typeof value === 'string' && UUID_PATTERN.test(value);
}

async function loadPackage(orgId, id, client = pool, lock = false) {
  if (!isUuid(id)) return null;
  const result = await client.query(
    `SELECT * FROM cmmc_packages WHERE id = $1 AND organization_id = $2${lock ? ' FOR UPDATE' : ''}`,
    [id, orgId]
  );
  return result.rows[0] || null;
}

async function ensureOrgSystem(orgId, systemId) {
  const result = await pool.query('SELECT id FROM organization_systems WHERE id = $1 AND organization_id = $2', [systemId, orgId]);
  return result.rows.length > 0;
}

// GET /cmmc/summary
router.get('/summary', requirePermission('assessments.read'), async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT phase, COUNT(*)::int AS packages FROM cmmc_packages WHERE organization_id = $1 GROUP BY phase`,
      [req.user.organization_id]
    );
    const byPhase = Object.fromEntries(PHASES.map((phase) => [phase, 0]));
    for (const row of result.rows) byPhase[row.phase] = row.packages;
    res.json({ success: true, data: { by_phase: byPhase, total: result.rows.reduce((sum, row) => sum + row.packages, 0) } });
  } catch (error) {
    log('error', 'cmmc.summary_failed', { error: error.message });
    fail(res, 500, 'Failed to load CMMC summary');
  }
});

// GET /cmmc/packages
router.get('/packages', requirePermission('assessments.read'), async (req, res) => {
  try {
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 50));
    const offset = (Math.max(1, parseInt(req.query.page, 10) || 1) - 1) * limit;
    const result = await pool.query(
      `SELECT cp.*, (SELECT COUNT(*)::int FROM cmmc_phase_history h WHERE h.package_id = cp.id) AS transition_count
       FROM cmmc_packages cp WHERE cp.organization_id = $1
       ORDER BY cp.updated_at DESC LIMIT $2 OFFSET $3`,
      [req.user.organization_id, limit, offset]
    );
    res.json({ success: true, data: result.rows });
  } catch (error) {
    log('error', 'cmmc.packages.list_failed', { error: error.message });
    fail(res, 500, 'Failed to load CMMC packages');
  }
});

// POST /cmmc/packages
router.post('/packages', requirePermission('assessments.write'), async (req, res) => {
  const orgId = req.user.organization_id;
  const name = trimStr(req.body.name);
  const level = trimStr(req.body.level)?.toLowerCase() || 'level_2';
  const systemId = trimStr(req.body.system_id);
  try {
    if (!name) return fail(res, 400, 'name is required');
    if (!LEVELS.includes(level)) return fail(res, 400, `level must be one of: ${LEVELS.join(', ')}`);
    // Validated before a transaction connection is checked out so a small pool cannot deadlock on itself.
    if (systemId && (!isUuid(systemId) || !(await ensureOrgSystem(orgId, systemId)))) return fail(res, 404, 'System not found in this organization');
  } catch (error) {
    log('error', 'cmmc.package.create_failed', { error: error.message });
    return fail(res, 500, 'Failed to create CMMC package');
  }
  const client = await pool.connect();
  let released = false;
  const release = () => {
    if (!released) {
      released = true;
      client.release();
    }
  };
  try {
    await client.query('BEGIN');
    const inserted = await client.query(
      `INSERT INTO cmmc_packages (organization_id, system_id, name, description, level, created_by, updated_by)
       VALUES ($1, $2, $3, $4, $5, $6, $6) RETURNING *`,
      [orgId, systemId, name, trimStr(req.body.description, 2000), level, req.user.id]
    );
    const pkg = inserted.rows[0];
    await client.query(
      `INSERT INTO cmmc_phase_history (package_id, organization_id, from_phase, to_phase, action, notes, performed_by)
       VALUES ($1, $2, NULL, 'prepare_scope', 'advance', 'Package created', $3)`,
      [pkg.id, orgId, req.user.id]
    );
    await client.query('COMMIT');
    release();
    await audit(req, 'cmmc_package_created', pkg.id, { level });
    res.status(201).json({ success: true, data: pkg });
  } catch (error) {
    if (!released) await client.query('ROLLBACK').catch(() => {});
    if (error.code === '23505') return fail(res, 409, 'A package already exists for this system and level');
    log('error', 'cmmc.package.create_failed', { error: error.message });
    fail(res, 500, 'Failed to create CMMC package');
  } finally {
    release();
  }
});

// Bind the existing audit workspace before assessment work starts. It keeps its
// own PBC/workpaper/finding/signoff permissions and is never an assessor grant.
router.put('/packages/:id/engagement', requirePermission('assessments.write'), async (req, res) => {
  try {
    const org = req.user.organization_id;
    const result = await assessmentService.transaction(async db => {
      const pkg = await assessmentService.packageFor(db, org, req.params.id, true);
      await require('../services/cmmcLifecycleRecordsService').authorize(db, req, ['assessments.write']);
      if (!Number.isSafeInteger(req.body.expected_revision) || req.body.expected_revision !== pkg.assessment_revision) assessmentService.reject(409, 'Assessment changed; reload before linking an engagement');
      if (pkg.phase !== 'prepare_scope') assessmentService.reject(409, 'Link an engagement before beginning self-assessment');
      const id = req.body.engagement_id;
      if (id !== null && !assessmentService.uuid(id)) assessmentService.reject(400, 'engagement_id must be a UUID or null');
      if (id && !(await db.query('SELECT id FROM audit_engagements WHERE organization_id=$1 AND id=$2 FOR SHARE', [org, id])).rowCount) assessmentService.reject(404, 'Audit engagement not found');
      const updated = await db.query('UPDATE cmmc_packages SET engagement_id=$3,assessment_revision=assessment_revision+1,updated_by=$4,updated_at=NOW() WHERE organization_id=$1 AND id=$2 RETURNING *', [org, pkg.id, id, req.user.id]);
      await assessmentService.audit(db, org, req.user.id, 'cmmc_engagement_linked', pkg.id, { previous_engagement_id: pkg.engagement_id, engagement_id: id });
      return updated.rows[0];
    });
    res.json({ success: true, data: result });
  } catch (error) {
    if (error instanceof assessmentService.AssessmentError) return fail(res, error.status, error.message);
    log('error', 'cmmc.engagement.link_failed', { error: error.message });
    fail(res, 500, 'Failed to link audit engagement');
  }
});

// GET /cmmc/packages/:id
router.get('/packages/:id', requirePermission('assessments.read'), async (req, res) => {
  try {
    const pkg = await loadPackage(req.user.organization_id, req.params.id);
    if (!pkg) return fail(res, 404, 'CMMC package not found');
    res.json({ success: true, data: pkg });
  } catch (error) {
    log('error', 'cmmc.package.read_failed', { error: error.message });
    fail(res, 500, 'Failed to load CMMC package');
  }
});

// PUT /cmmc/packages/:id
router.put('/packages/:id', requirePermission('assessments.write'), async (req, res) => {
  try {
    const orgId = req.user.organization_id;
    const pkg = await loadPackage(orgId, req.params.id);
    if (!pkg) return fail(res, 404, 'CMMC package not found');
    const pick = (field, max) => (req.body[field] !== undefined ? trimStr(req.body[field], max) : pkg[field]);
    const name = pick('name', 255);
    if (!name) return fail(res, 400, 'name cannot be empty');
    const result = await pool.query(
      `UPDATE cmmc_packages SET name = $3, description = $4, affirming_official = $5, affirming_official_title = $6,
              assessor_org = $7, updated_by = $8, updated_at = NOW()
       WHERE id = $1 AND organization_id = $2 RETURNING *`,
      [pkg.id, orgId, name, pick('description', 2000), pick('affirming_official', 255),
        pick('affirming_official_title', 255), pick('assessor_org', 255), req.user.id]
    );
    await audit(req, 'cmmc_package_updated', pkg.id, {});
    res.json({ success: true, data: result.rows[0] });
  } catch (error) {
    log('error', 'cmmc.package.update_failed', { error: error.message });
    fail(res, 500, 'Failed to update CMMC package');
  }
});

// DELETE /cmmc/packages/:id (only before any assessment work has started)
router.delete('/packages/:id', requirePermission('assessments.write'), async (req, res) => {
  try {
    const orgId = req.user.organization_id;
    if (!isUuid(req.params.id)) return fail(res, 404, 'CMMC package not found');
    // The phase is part of the DELETE predicate so a concurrent transition cannot be erased.
    const deleted = await pool.query(
      `DELETE FROM cmmc_packages WHERE id = $1 AND organization_id = $2 AND phase = 'prepare_scope' AND NOT EXISTS (SELECT 1 FROM cmmc_objective_responses r WHERE r.organization_id=$2 AND r.package_id=$1) AND NOT EXISTS (SELECT 1 FROM cmmc_score_snapshots s WHERE s.organization_id=$2 AND s.package_id=$1) RETURNING id, name`,
      [req.params.id, orgId]
    );
    if (!deleted.rows.length) {
      const pkg = await loadPackage(orgId, req.params.id);
      return pkg ? fail(res, 409, 'Only an unassessed package still in prepare_scope can be deleted') : fail(res, 404, 'CMMC package not found');
    }
    await audit(req, 'cmmc_package_deleted', deleted.rows[0].id, { name: deleted.rows[0].name });
    res.json({ success: true });
  } catch (error) {
    log('error', 'cmmc.package.delete_failed', { error: error.message });
    fail(res, 500, 'Failed to delete CMMC package');
  }
});

function parseScopeAssets(raw) {
  if (raw === undefined) return { assets: [] };
  if (!Array.isArray(raw) || raw.length > MAX_ASSETS) return { error: `assets must be an array of at most ${MAX_ASSETS} entries` };
  const assets = [];
  for (const entry of raw) {
    const asset_name = trimStr(entry && entry.asset_name);
    const category = trimStr(entry && entry.category)?.toLowerCase();
    if (!asset_name) return { error: 'each asset needs an asset_name' };
    if (!SCOPE_CATEGORIES.includes(category)) return { error: `asset category must be one of: ${SCOPE_CATEGORIES.join(', ')}` };
    const in_scope = entry.in_scope === undefined ? category !== 'out_of_scope' : entry.in_scope === true;
    if(entry.asset_id!=null&&!assessmentService.uuid(entry.asset_id))return {error:'Invalid linked asset identity'};
    assets.push({ asset_name, category, in_scope, reason: trimStr(entry.reason, 1000),asset_id:entry.asset_id||null });
  }
  return { assets };
}

const jsonList = value => {
  if(value===undefined)return '[]';
  if(!Array.isArray(value)||value.length>200)throw new assessmentService.AssessmentError(400,'Scope flows, people and facilities must be arrays of at most 200 entries');
  return JSON.stringify(value);
};

router.get('/packages/:id/scope-options',requirePermission('assessments.read'),async(req,res)=>{
 try{res.json({success:true,data:await require('../services/cmmcScopeSources').options(req)});}
 catch(error){if(error instanceof assessmentService.AssessmentError)return fail(res,error.status,error.message);return fail(res,500,'Scope sources are unavailable');}
});

// GET /cmmc/packages/:id/scope-versions
router.get('/packages/:id/scope-versions', requirePermission('assessments.read'), async (req, res) => {
  try {
    const orgId = req.user.organization_id;
    const pkg = await loadPackage(orgId, req.params.id);
    if (!pkg) return fail(res, 404, 'CMMC package not found');
    const versions = await pool.query(
      `SELECT sv.*, COALESCE((SELECT json_agg(a ORDER BY a.asset_name) FROM cmmc_scope_assets a
                              WHERE a.scope_version_id = sv.id AND a.organization_id = $2), '[]'::json) AS assets,COALESCE((SELECT json_agg(sp.snapshot||jsonb_build_object('id',sp.id,'provider_id',sp.provider_id,'provider_type',sp.provider_type) ORDER BY sp.id) FROM cmmc_scope_providers sp WHERE sp.scope_version_id=sv.id AND sp.organization_id=$2),'[]'::json) AS providers
       FROM cmmc_scope_versions sv WHERE sv.package_id = $1 AND sv.organization_id = $2
       ORDER BY sv.version_number DESC LIMIT 100`,
      [pkg.id, orgId]
    );
    res.json({ success: true, data: versions.rows, current_scope_version_id: pkg.current_scope_version_id });
  } catch (error) {
    log('error', 'cmmc.scope.list_failed', { error: error.message });
    fail(res, 500, 'Failed to load scope versions');
  }
});

// POST /cmmc/packages/:id/scope-versions (append-only; becomes the current version)
router.post('/packages/:id/scope-versions', requirePermission('assessments.write'), async (req, res) => {
  const client = await pool.connect();
  let released = false;
  const release = () => {
    if (!released) {
      released = true;
      client.release();
    }
  };
  try {
    const orgId = req.user.organization_id;
    const boundary = trimStr(req.body.boundary_text, 20000);
    const parsed = parseScopeAssets(req.body.assets);
    if (!boundary) return fail(res, 400, 'boundary_text is required');
    if (parsed.error) return fail(res, 400, parsed.error);

    await client.query('BEGIN');
    const pkg = await loadPackage(orgId, req.params.id, client, true);
    if (!pkg) {
      await client.query('ROLLBACK');
      return fail(res, 404, 'CMMC package not found');
    }
    const providerSnapshots=await require('../services/cmmcScopeSources').prepare(client,req,pkg,parsed.assets,req.body.providers);
    const next = await client.query(
      'SELECT COALESCE(MAX(version_number), 0) + 1 AS n FROM cmmc_scope_versions WHERE package_id = $1 AND organization_id = $2',
      [pkg.id, orgId]
    );
    const inserted = await client.query(
      `INSERT INTO cmmc_scope_versions (package_id, organization_id, version_number, boundary_text,
                                        cui_data_flows, personnel, facilities, change_reason, created_by)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7::jsonb, $8, $9) RETURNING *`,
      [pkg.id, orgId, next.rows[0].n, boundary, jsonList(req.body.cui_data_flows), jsonList(req.body.personnel),
        jsonList(req.body.facilities), trimStr(req.body.change_reason, 2000), req.user.id]
    );
    const version = inserted.rows[0];
    for (const asset of parsed.assets) {
      await client.query(
        `INSERT INTO cmmc_scope_assets (scope_version_id, organization_id, asset_name, category, in_scope, reason,asset_id)
         VALUES ($1, $2, $3, $4, $5, $6,$7)`,
        [version.id, orgId, asset.asset_name, asset.category, asset.in_scope, asset.reason,asset.asset_id]
      );
    }
    for(const provider of providerSnapshots)await client.query('INSERT INTO cmmc_scope_providers(organization_id,scope_version_id,provider_id,provider_type,snapshot)VALUES($1,$2,$3,$4,$5::jsonb)',[orgId,version.id,provider.provider_id,provider.provider_type,JSON.stringify(provider)]);
    await client.query(
      'UPDATE cmmc_packages SET current_scope_version_id = $3, updated_by = $4, updated_at = NOW() WHERE id = $1 AND organization_id = $2',
      [pkg.id, orgId, version.id, req.user.id]
    );
    await assessmentService.audit(client,orgId,req.user.id,'cmmc_scope_version_created',pkg.id,{version:version.version_number,scope_version_id:version.id,assets:parsed.assets.length,providers:providerSnapshots.length});
    await client.query('COMMIT');
    release();
    res.status(201).json({ success: true, data: version });
  } catch (error) {
    if (!released) await client.query('ROLLBACK').catch(() => {});
    if(error instanceof assessmentService.AssessmentError)return fail(res,error.status,error.message);
    log('error', 'cmmc.scope.create_failed', { error: error.message });
    fail(res, 500, 'Failed to create scope version');
  } finally {
    release();
  }
});

async function loadGateFacts(client, orgId, pkg) {
  if (!pkg.current_scope_version_id) return { scopeVersion: null, inScopeAssetCount: 0 };
  const scope = await client.query(
    'SELECT id, boundary_text FROM cmmc_scope_versions WHERE id = $1 AND organization_id = $2',
    [pkg.current_scope_version_id, orgId]
  );
  const assets = await client.query(
    'SELECT COUNT(*)::int AS n FROM cmmc_scope_assets WHERE scope_version_id = $1 AND organization_id = $2 AND in_scope = TRUE',
    [pkg.current_scope_version_id, orgId]
  );
  return { scopeVersion: scope.rows[0] || null, inScopeAssetCount: assets.rows[0].n };
}

// POST /cmmc/packages/:id/transition (enforced: gates return 409 with the unmet conditions)
router.post('/packages/:id/transition', requirePermission('assessments.write'), async (req, res) => {
  const client = await pool.connect();
  let released = false;
  const release = () => {
    if (!released) {
      released = true;
      client.release();
    }
  };
  try {
    const orgId = req.user.organization_id;
    // Status is derived from the lifecycle; conditional, final and the like come from recorded
    // decisions (a later PR), never from a transition request.
    if (req.body && req.body.status !== undefined) return fail(res, 400, 'status cannot be set directly');
    const request = parseTransitionRequest(req.body, { targetField: 'to_phase', phases: PHASES, statuses: STATUSES });
    if (request.error) return fail(res, 400, request.error);

    await client.query('BEGIN');
    const pkg = await loadPackage(orgId, req.params.id, client, true);
    if (!pkg) {
      await client.query('ROLLBACK');
      return fail(res, 404, 'CMMC package not found');
    }
    const problems = checkMove({ phases: PHASES, from: pkg.phase, to: request.target, action: request.action });
    if (!problems.length && request.action === 'advance') {
      let facts = pkg.phase === 'prepare_scope' ? await loadGateFacts(client, orgId, pkg) : {};
      if (pkg.phase === 'self_assess') {
        try { facts = { coverage: (await assessmentService.stateFor(client, orgId, pkg)).coverage }; }
        catch (error) {
          if (!(error instanceof assessmentService.AssessmentError)) throw error;
          facts = { assessment_error: error.message };
        }
      }
      if(['remediate','affirm_or_request','assessor_review','decision'].includes(pkg.phase)) facts=await require('../services/cmmcLifecycleRecordsService').factsFor(client,orgId,pkg);
      problems.push(...gateProblems({ from: pkg.phase, to: request.target, action: request.action, facts }));
    }
    if (!problems.length && request.action === 'revert' && ['decision', 'maintain'].includes(pkg.phase) && !request.notes) {
      problems.push('reverting from decision or maintain requires a note');
    }
    if (problems.length) {
      await client.query('ROLLBACK');
      return res.status(409).json({ success: false, error: 'Transition not allowed', unmet: problems });
    }

    await client.query(
      `INSERT INTO cmmc_phase_history (package_id, organization_id, from_phase, to_phase, action, notes, performed_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [pkg.id, orgId, pkg.phase, request.target, request.action, request.notes, req.user.id]
    );
    const updated = await client.query(
      `UPDATE cmmc_packages SET phase = $3, status = CASE WHEN status = 'not_started' THEN 'in_progress' ELSE status END,
              updated_by = $4, updated_at = NOW()
       WHERE id = $1 AND organization_id = $2 RETURNING *`,
      [pkg.id, orgId, request.target, req.user.id]
    );
    await client.query('COMMIT');
    release();
    await audit(req, 'cmmc_package_transition', pkg.id, { from: pkg.phase, to: request.target, action: request.action });
    res.json({ success: true, data: updated.rows[0] });
  } catch (error) {
    if (!released) await client.query('ROLLBACK').catch(() => {});
    log('error', 'cmmc.package.transition_failed', { error: error.message });
    fail(res, 500, 'Failed to transition CMMC package');
  } finally {
    release();
  }
});

// GET /cmmc/packages/:id/history
router.get('/packages/:id/history', requirePermission('assessments.read'), async (req, res) => {
  try {
    const orgId = req.user.organization_id;
    const pkg = await loadPackage(orgId, req.params.id);
    if (!pkg) return fail(res, 404, 'CMMC package not found');
    const result = await pool.query(
      `SELECT h.*, u.first_name || ' ' || u.last_name AS performed_by_name
       FROM cmmc_phase_history h LEFT JOIN users u ON u.id = h.performed_by
       WHERE h.package_id = $1 AND h.organization_id = $2 ORDER BY h.performed_at DESC, h.id LIMIT 500`,
      [pkg.id, orgId]
    );
    res.json({ success: true, data: result.rows });
  } catch (error) {
    log('error', 'cmmc.history.failed', { error: error.message });
    fail(res, 500, 'Failed to load history');
  }
});

// This endpoint deliberately has no organization-wide assessments.read grant.
// The scoped role carries only cmmc.assessor.read; the service checks scope,
// recipient, expiry and revocation on every read/decision.
const lifecycleRecords = require('../services/cmmcLifecycleRecordsService');
function assessorHandle(task) {
  return async(req,res)=>{
    try { await task(req,res); }
    catch(error) {
      if(error instanceof assessmentService.AssessmentError) return fail(res,error.status,error.message);
      log('error','cmmc.assessor_failed',{code:error.code||'unexpected'});
      return fail(res,500,'CMMC assessor operation failed');
    }
  };
}
router.get('/packages/:id/assessor',requirePermission('cmmc.assessor.read'),assessorHandle(async(req,res)=>{
  res.json({success:true,data:await lifecycleRecords.get(req,true)});
}));
router.post('/packages/:id/assessor/decision',requirePermission('cmmc.assessor.read'),requirePermission('cmmc.affirm'),assessorHandle(async(req,res)=>{
  if(req.body.assessment_type!=='external') return fail(res,400,'Assessor decision must identify an external assessment');
  res.status(201).json({success:true,data:await lifecycleRecords.record(req,'decision')});
}));

router.post('/packages/:id/assessor/closeout',requirePermission('cmmc.assessor.read'),requirePermission('cmmc.affirm'),assessorHandle(async(req,res)=>{
  res.status(201).json({success:true,data:await lifecycleRecords.record(req,'closeout',true)});
}));
router.get('/packages/:id/assessor/exports/:exportId/download',requirePermission('cmmc.assessor.read'),assessorHandle(async(req,res)=>{
  const archive=await lifecycleRecords.downloadAssessor(req);
  res.setHeader('Content-Type','application/zip');res.setHeader('Content-Disposition','attachment; filename="cmmc-assessor-package.zip"');
  res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('X-Archive-SHA384',archive.archive_sha384);res.send(archive.bytes);
}));

module.exports = router;
