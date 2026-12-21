'use strict';

const crypto = require('crypto');
const pool = require('../config/database');
const catalogSource = require('../../scripts/lib/frameworks/cmmc_objectives');
const { FAR_REQUIREMENTS, buildLevel1RuleSet } = require('../config/cmmcLevel1RuleSet');
const { buildLevel2RuleSet } = require('../config/cmmcLevel2RuleSet');
const { scorePackage, validateRuleSet, DETERMINATIONS } = require('./cmmcScoringService');

class AssessmentError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const reject = (status, message) => { throw new AssessmentError(status, message); };
const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
function normalized(value) {
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(normalized);
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map(key => [key, normalized(value[key])]));
  return value;
}
const canonical = value => JSON.stringify(normalized(value));
const sha384 = value => crypto.createHash('sha384').update(typeof value === 'string' || Buffer.isBuffer(value) ? value : canonical(value)).digest('hex');

async function transaction(task, readOnly = false) {
  const db = await pool.connect();
  try {
    await db.query(readOnly ? 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY' : 'BEGIN');
    const result = await task(db);
    await db.query('COMMIT');
    return result;
  } catch (error) {
    await db.query('ROLLBACK').catch(() => {});
    throw error;
  } finally { db.release(); }
}

async function packageFor(db, org, id, lock = false) {
  if (!uuid(id)) reject(404, 'CMMC package not found');
  const { rows } = await db.query(`SELECT * FROM cmmc_packages WHERE organization_id=$1 AND id=$2${lock ? ' FOR UPDATE' : ''}`, [org, id]);
  if (!rows[0]) reject(404, 'CMMC package not found');
  return rows[0];
}

async function loadCatalog(db, level = 'level_2') {
  const { rows } = await db.query("SELECT id,practice_id,requirement_id,objective_label,objective_text,sort_order,source_version FROM cmmc_objectives WHERE framework_code='cmmc_2.0' ORDER BY sort_order,practice_id,objective_label LIMIT 1001");
  const expected = new Map(catalogSource.objectives.map(row => [`${row.practice}|${row.label}`, row]));
  if (rows.length !== expected.size) reject(409, 'CMMC objective catalog is missing or incomplete; run the verified objective seed');
  for (const row of rows) {
    const source = expected.get(`${row.practice_id}|${row.objective_label}`);
    if (!source || source.requirement !== row.requirement_id || source.text !== row.objective_text || row.source_version !== catalogSource.sourceCatalogVersion) {
      reject(409, 'CMMC objective catalog differs from its verified source version');
    }
  }
  const mapping = Object.fromEntries(catalogSource.objectives.map(row => [row.requirement, row.practice]));
  const rules = buildLevel2RuleSet(mapping);
  if (Object.keys(mapping).length !== 110 || validateRuleSet(rules, rows.map(row => ({ practice: row.practice_id, label: row.objective_label }))).length) {
    reject(409, 'CMMC rule and objective catalogs are inconsistent');
  }
  if (level === 'level_1') {
    const selected = rows.filter(row => FAR_REQUIREMENTS[row.requirement_id]).map(row => ({ ...row, practice_id: FAR_REQUIREMENTS[row.requirement_id], objective_text: row.objective_text.replace(/\bCUI\b/g, 'FCI').replace(/controlled unclassified information/gi, 'Federal contract information') }));
    if (new Set(selected.map(row => row.requirement_id)).size !== 17) reject(409, 'Level 1 source mapping is incomplete');
    return { objectives: selected, rules: buildLevel1RuleSet() };
  }
  return { objectives: rows, rules };
}

async function audit(db, org, actor, event, id, details) {
  await db.query(`INSERT INTO audit_logs(organization_id,user_id,event_type,resource_type,resource_id,details,success,outcome,source_system)
    VALUES($1,$2,$3,'cmmc_package',$4,$5::jsonb,true,'success','controlweave')`, [org, actor, event, id, canonical(details)]);
}

function expectedState(pkg, body) {
  if (!body || !Number.isSafeInteger(body.expected_revision) || body.expected_revision < 0 || !uuid(body.scope_version_id)) {
    reject(400, 'expected_revision and scope_version_id are required');
  }
  if (pkg.current_scope_version_id !== body.scope_version_id || pkg.assessment_revision !== body.expected_revision) {
    reject(409, 'Assessment or scope changed; reload before saving');
  }
}

async function evidenceFor(db, org, ids) {
  if (!Array.isArray(ids) || ids.length > 50 || ids.some(id => !uuid(id)) || new Set(ids).size !== ids.length) reject(400, 'evidence_ids must contain at most 50 distinct UUIDs');
  if (!ids.length) return [];
  const { rows } = await db.query(`SELECT id,file_name,file_size,integrity_hash_sha256,retention_until,
    COALESCE(retention_until < CURRENT_DATE,false) AS expired FROM evidence WHERE organization_id=$1 AND id=ANY($2::uuid[]) ORDER BY id LIMIT 51`, [org, ids]);
  if (rows.length !== ids.length) reject(400, 'Evidence must belong to the package organization');
  return rows;
}

function parseResponse(body, objectiveIds) {
  if (!body || !uuid(body.objective_id) || !objectiveIds.has(body.objective_id)) reject(400, 'Unknown assessment objective');
  if (!DETERMINATIONS.includes(body.determination)) reject(400, 'Invalid objective determination');
  if (!Array.isArray(body.methods) || body.methods.length > 3 || new Set(body.methods).size !== body.methods.length || body.methods.some(method => !['examine','interview','test'].includes(method))) reject(400, 'Invalid assessment methods');
  if (typeof body.implementation_statement !== 'string' || body.implementation_statement.length > 12000) reject(400, 'Implementation statement must be at most 12000 characters');
  if (body.determination !== 'not_assessed' && !body.implementation_statement.trim()) reject(400, 'Determined objectives require an implementation statement or rationale');
  if (['met','not_met'].includes(body.determination) && !body.methods.length) reject(400, 'Met/not-met objectives require an assessment method');
  if (body.determination === 'met' && !body.evidence_ids?.length) reject(400, 'Met objectives require linked evidence');
  return { ...body, implementation_statement: body.implementation_statement.trim() };
}

async function history(db, org, pkg, actor, response, evidenceIds, event) {
  await db.query(`INSERT INTO cmmc_objective_response_history(organization_id,package_id,scope_version_id,response_id,actor_id,event_type,snapshot)
    VALUES($1,$2,$3,$4,$5,$6,$7::jsonb)`, [org, pkg.id, pkg.current_scope_version_id, response.id, actor, event, canonical({ ...response, evidence_ids: evidenceIds })]);
}

async function advanceRevision(db, org, pkg, actor, event, details) {
  const { rows } = await db.query(`UPDATE cmmc_packages SET assessment_revision=assessment_revision+1,updated_by=$3,updated_at=NOW()
    WHERE organization_id=$1 AND id=$2 RETURNING assessment_revision`, [org, pkg.id, actor]);
  await audit(db, org, actor, event, pkg.id, details);
  return rows[0].assessment_revision;
}

async function saveResponses(org, id, actor, body, req = {user:{organization_id:org,id:actor}}) {
  return transaction(async db => {
    const pkg = await packageFor(db, org, id, true);
    expectedState(pkg, body);
    if (!['self_assess','remediate'].includes(pkg.phase)) reject(409, 'Responses can be edited only in self_assess or remediate');
    const { objectives } = await loadCatalog(db, pkg.level);
    if (!Array.isArray(body.responses) || !body.responses.length || body.responses.length > 50) reject(400, 'Supply 1–50 objective responses per save');
    if (new Set(body.responses.map(row => row?.objective_id)).size !== body.responses.length) reject(400, 'Duplicate objectives in save request');
    const objectiveIds = new Set(objectives.map(row => row.id));
    const saved = [];
    for (const input of body.responses) {
      const response = parseResponse(input, objectiveIds);
      Object.assign(response,await require('./cmmcScopeSources').validateResponse(db,org,pkg,response,req));
      const evidence = await evidenceFor(db, org, response.evidence_ids);
      if (evidence.some(row => row.expired || !/^(?:[0-9a-f]{96}|[0-9a-f]{64})$/i.test(row.integrity_hash_sha256 || ''))) reject(409, 'Linked evidence must be current and have an integrity hash');
      const { rows } = await db.query(`INSERT INTO cmmc_objective_responses(organization_id,package_id,scope_version_id,objective_id,determination,methods,implementation_statement,responder_id,responsibility,scope_provider_id)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
        ON CONFLICT(organization_id,package_id,scope_version_id,objective_id) DO UPDATE SET
          determination=EXCLUDED.determination,methods=EXCLUDED.methods,implementation_statement=EXCLUDED.implementation_statement,
          responder_id=EXCLUDED.responder_id,responsibility=EXCLUDED.responsibility,scope_provider_id=EXCLUDED.scope_provider_id,version=cmmc_objective_responses.version+1,reviewer_id=NULL,reviewed_version=NULL,reviewed_at=NULL,review_notes=NULL,updated_at=NOW()
        RETURNING *`, [org, pkg.id, pkg.current_scope_version_id, response.objective_id, response.determination, response.methods, response.implementation_statement, actor,response.responsibility,response.scope_provider_id]);
      const row = rows[0];
      await db.query('DELETE FROM cmmc_objective_evidence WHERE organization_id=$1 AND response_id=$2', [org, row.id]);
      for (const doc of evidence) await db.query('INSERT INTO cmmc_objective_evidence(organization_id,response_id,evidence_id,integrity_hash_sha256,file_size) VALUES($1,$2,$3,$4,$5)', [org, row.id, doc.id, doc.integrity_hash_sha256, doc.file_size]);
      await history(db, org, pkg, actor, row, response.evidence_ids, 'response_saved');
      saved.push(row.id);
    }
    return { assessment_revision: await advanceRevision(db, org, pkg, actor, 'cmmc_objectives_saved', { response_ids: saved }), response_ids: saved };
  });
}

async function reviewOne(db, org, pkg, responseId, actor, body) {
  if (!uuid(responseId)) reject(404, 'Objective response not found');
  if (typeof body.notes !== 'string' || !body.notes.trim() || body.notes.length > 4000) reject(400, 'Review notes are required (maximum 4000 characters)');
  const { rows } = await db.query('SELECT * FROM cmmc_objective_responses WHERE organization_id=$1 AND package_id=$2 AND scope_version_id=$3 AND id=$4 FOR UPDATE', [org, pkg.id, pkg.current_scope_version_id, responseId]);
  const row = rows[0];
  if (!row) reject(404, 'Objective response not found');
  await require('./cmmcScopeSources').validateResponse(db,org,pkg,row,null,false);
  if (row.responder_id === actor) reject(403, 'A different person must review this response; administrator status does not override this requirement');
  if (row.determination === 'not_assessed') reject(409, 'An unassessed objective cannot be approved');
  if (row.reviewer_id) reject(409, 'This response version has already been reviewed');
  const links = await db.query('SELECT evidence_id,integrity_hash_sha256,file_size FROM cmmc_objective_evidence WHERE organization_id=$1 AND response_id=$2 ORDER BY evidence_id LIMIT 51', [org, row.id]);
  const evidenceIds = links.rows.map(entry => entry.evidence_id);
  const evidence = await evidenceFor(db, org, evidenceIds);
  if (evidence.some(doc => { const link = links.rows.find(row => row.evidence_id === doc.id); return link.integrity_hash_sha256 !== doc.integrity_hash_sha256 || Number(link.file_size) !== Number(doc.file_size); })) reject(409, 'Evidence changed after the response was saved; save and review the current evidence');
  if ((row.determination === 'met' && !evidence.length) || evidence.some(doc => doc.expired || !/^(?:[0-9a-f]{96}|[0-9a-f]{64})$/i.test(doc.integrity_hash_sha256 || ''))) reject(409, 'Current evidence with integrity hashes is required before review');
  const updated = await db.query(`UPDATE cmmc_objective_responses SET reviewer_id=$3,reviewed_version=version,reviewed_at=NOW(),review_notes=$4
    WHERE organization_id=$1 AND id=$2 RETURNING *`, [org, row.id, actor, body.notes.trim()]);
  await history(db, org, pkg, actor, updated.rows[0], evidenceIds, 'response_reviewed');
  return row.id;
}

async function reviewResponses(org, id, actor, body) {
  return transaction(async db => {
    const pkg = await packageFor(db, org, id, true);
    expectedState(pkg, body);
    if (!['self_assess','remediate'].includes(pkg.phase)) reject(409, 'Review requires self_assess or remediate phase');
    if (!Array.isArray(body.responses) || !body.responses.length || body.responses.length > 50) reject(400, 'Supply 1–50 response reviews');
    if (new Set(body.responses.map(row => row?.response_id)).size !== body.responses.length) reject(400, 'Duplicate response reviews');
    const ids = [];
    for (const review of body.responses) ids.push(await reviewOne(db, org, pkg, review?.response_id, actor, review || {}));
    return { assessment_revision: await advanceRevision(db, org, pkg, actor, 'cmmc_objectives_reviewed', { response_ids: ids }) };
  });
}

async function reviewResponse(org, id, responseId, actor, body) {
  return reviewResponses(org, id, actor, { ...body, responses: [{ response_id: responseId, notes: body?.notes }] });
}

async function stateFor(db, org, pkg) {
  const catalog = await loadCatalog(db, pkg.level);
  const responses = await db.query('SELECT * FROM cmmc_objective_responses WHERE organization_id=$1 AND package_id=$2 AND scope_version_id=$3 ORDER BY objective_id LIMIT 1001', [org, pkg.id, pkg.current_scope_version_id]);
  const evidence = await db.query(`SELECT l.response_id,e.id,e.file_name,e.file_size,e.integrity_hash_sha256,e.retention_until,
    (l.integrity_hash_sha256 IS DISTINCT FROM e.integrity_hash_sha256 OR l.file_size IS DISTINCT FROM e.file_size) AS changed,
    COALESCE(e.retention_until < CURRENT_DATE,false) AS expired
    FROM cmmc_objective_evidence l JOIN cmmc_objective_responses r ON r.id=l.response_id AND r.organization_id=l.organization_id
    JOIN evidence e ON e.id=l.evidence_id AND e.organization_id=l.organization_id
    WHERE l.organization_id=$1 AND r.package_id=$2 AND r.scope_version_id=$3 ORDER BY r.id,e.id LIMIT 22001`, [org, pkg.id, pkg.current_scope_version_id]);
  if (responses.rows.length > catalog.objectives.length || evidence.rows.length > 22000) reject(422, 'Assessment exceeds supported bounds');
  const byResponse = new Map();
  for (const doc of evidence.rows) {
    if (!byResponse.has(doc.response_id)) byResponse.set(doc.response_id, []);
    byResponse.get(doc.response_id).push(doc);
  }
  const scopeRows = await db.query('SELECT id,version_number,boundary_text,cui_data_flows,personnel,facilities,change_reason,created_at FROM cmmc_scope_versions WHERE organization_id=$1 AND package_id=$2 AND id=$3', [org, pkg.id, pkg.current_scope_version_id]);
  const scopeAssets = await db.query('SELECT asset_name,category,in_scope,reason,asset_id FROM cmmc_scope_assets WHERE organization_id=$1 AND scope_version_id=$2 ORDER BY asset_name,id LIMIT 501', [org, pkg.current_scope_version_id]);
  if (scopeAssets.rows.length > 500) reject(422, 'Scope exceeds the supported asset limit');
  if (responses.rows.some(row => !catalog.objectives.some(objective => objective.id === row.objective_id))) reject(409, 'Responses reference an objective outside the current catalog');
  const items = responses.rows.map(row => ({ ...row, evidence: byResponse.get(row.id) || [] }));
  const byObjective = new Map(items.map(row => [row.objective_id, row]));
  const incomplete = catalog.objectives.filter(row => !byObjective.has(row.id) || byObjective.get(row.id).determination === 'not_assessed').length;
  const unreviewed = items.filter(row => row.determination !== 'not_assessed' && (!row.reviewer_id || row.reviewed_version !== row.version)).length;
  const evidenceProblems = items.filter(row => (row.determination === 'met' && !row.evidence.length) || row.evidence.some(doc => doc.expired || doc.changed || !/^(?:[0-9a-f]{96}|[0-9a-f]{64})$/i.test(doc.integrity_hash_sha256 || ''))).map(row => row.objective_id);
  return {
    package: pkg, scope: scopeRows.rows[0] ? { ...scopeRows.rows[0], assets: scopeAssets.rows,providers:await require('./cmmcScopeSources').providersFor(db,org,pkg.current_scope_version_id) } : null, catalog: catalog.objectives, rules: catalog.rules, responses: items,
    coverage: { total: catalog.objectives.length, incomplete, unreviewed, evidence_problems: evidenceProblems, ready_for_remediation: incomplete === 0 && unreviewed === 0 && evidenceProblems.length === 0 },
    notice: 'Source-mapped Level 1 or Level 2 preparation and provisional self-assessment only; not a certification or assessor decision.'
  };
}

async function getAssessment(org, id) {
  return transaction(async db => stateFor(db, org, await packageFor(db, org, id)), true);
}

async function createScore(org, id, actor, body) {
  return transaction(async db => {
    const pkg = await packageFor(db, org, id, true);
    expectedState(pkg, body);
    if (!pkg.current_scope_version_id) reject(409, 'Create an assessment scope before scoring');
    const state = await stateFor(db, org, pkg);
    const result = scorePackage({ ruleSet: state.rules,
      objectives: state.catalog.map(row => ({ practice: row.practice_id, label: row.objective_label })),
      responses: state.responses.map(row => {
        const objective = state.catalog.find(item => item.id === row.objective_id);
        return { practice_id: objective.practice_id, objective_label: objective.objective_label, determination: row.determination };
      })
    });
    const ruleHash = sha384(state.rules);
    await db.query('INSERT INTO cmmc_rule_sets(code,version,level,citation,data,sha384) VALUES($1,$2,$3,$4,$5::jsonb,$6) ON CONFLICT(code,version) DO NOTHING', [state.rules.code, state.rules.version, state.rules.level, state.rules.citation, canonical(state.rules), ruleHash]);
    const rules = await db.query('SELECT id,sha384,data FROM cmmc_rule_sets WHERE code=$1 AND version=$2', [state.rules.code, state.rules.version]);
    if (rules.rows[0].sha384 !== ruleHash || sha384(rules.rows[0].data) !== ruleHash) reject(409, 'Persisted rule version differs from reviewed rules');
    const input = { ...state, package: { id: pkg.id, name: pkg.name, level: pkg.level, engagement_id: pkg.engagement_id, scope_version_id: pkg.current_scope_version_id, assessment_revision: pkg.assessment_revision } };
    const digest = sha384({ input, result });
    const { rows } = await db.query(`INSERT INTO cmmc_score_snapshots(organization_id,package_id,scope_version_id,assessment_revision,rule_set_id,input_snapshot,result,sha384,created_by)
      VALUES($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8,$9) RETURNING id,scope_version_id,assessment_revision,result,sha384,created_at`, [org, pkg.id, pkg.current_scope_version_id, pkg.assessment_revision, rules.rows[0].id, canonical(input), canonical(result), digest, actor]);
    await audit(db, org, actor, 'cmmc_score_snapshot_created', pkg.id, { snapshot_id: rows[0].id, sha384: digest, coverage: state.coverage });
    return { ...rows[0], coverage: state.coverage };
  });
}

async function listScores(org, id) {
  return transaction(async db => {
    const pkg = await packageFor(db, org, id);
    const catalog = await loadCatalog(db, pkg.level);
    const { rows } = await db.query("SELECT id,scope_version_id,assessment_revision,result,sha384,created_at,input_snapshot->'catalog' AS catalog_snapshot,input_snapshot->'rules' AS rules_snapshot FROM cmmc_score_snapshots WHERE organization_id=$1 AND package_id=$2 ORDER BY created_at DESC,id LIMIT 50", [org, pkg.id]);
    return rows.map(({ catalog_snapshot, rules_snapshot, ...row }) => ({ ...row, current: row.scope_version_id === pkg.current_scope_version_id && row.assessment_revision === pkg.assessment_revision && sha384(catalog_snapshot) === sha384(catalog.objectives) && sha384(rules_snapshot) === sha384(catalog.rules) }));
  }, true);
}

module.exports = { AssessmentError, reject, uuid, canonical, sha384, transaction, packageFor, loadCatalog, audit, expectedState, evidenceFor, stateFor, getAssessment, saveResponses, reviewResponse, reviewResponses, createScore, listScores };
