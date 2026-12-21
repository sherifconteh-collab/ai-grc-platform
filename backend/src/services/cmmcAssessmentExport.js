'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { UPLOADS_DIR } = require('../config/paths');
const JSZip = require('jszip');
const PDFDocument = require('pdfkit');
const { toCsvDocument } = require('../utils/csv');
const service = require('./cmmcAssessmentService');
const assessorData=require('./cmmcAssessorData');
const oscal=require('./cmmcOscalExport');
const { canonical, sha384, reject, uuid, transaction, packageFor, expectedState, audit } = service;
const MAX_FILE_BYTES = 25 * 1024 * 1024;
const MAX_TOTAL_BYTES = 100 * 1024 * 1024;
const MAX_FILES = 100;
const LEGACY_NOTICE = 'CMMC Level 2 preparation package. Provisional self-assessment, not certification, authorization, or an assessor decision. Provider inheritance, assessor links, decisions and POA&M closeout workflows are not included.';
const NOTICE = 'CMMC preparation and customer-recorded lifecycle package (source-mapped Level 1 or Level 2). Internal records do not issue certification, verify assessor accreditation, or submit results/affirmations to SPRS.';
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));

// Evidence files live under UPLOADS_DIR in this edition (no object storage).
// Refuse any stored path that resolves outside it.
function localEvidencePath(filePath) {
  if (!filePath) return null;
  const root = path.resolve(UPLOADS_DIR);
  const resolved = path.resolve(filePath);
  if (!resolved.startsWith(`${root}${path.sep}`)) return null;
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- resolved path is constrained to the uploads directory.
  return fs.existsSync(resolved) ? resolved : null;
}

// evidence.integrity_hash_sha256 holds SHA-384 here (migration 128); legacy
// rows may still carry SHA-256. Pick the algorithm from the stored digest.
function digestFor(bytes, stored) {
  const algorithm = typeof stored === 'string' && stored.length === 64 ? 'sha256' : 'sha384';
  return crypto.createHash(algorithm).update(bytes).digest('hex');
}

async function storedBytes(file) {
  const local = localEvidencePath(file.file_path);
  if (!local) reject(410, 'Evidence bytes are no longer available');
  const chunks = [];
  let length = 0;
  try {
    for await (const chunk of fs.createReadStream(local)) {
      length += chunk.length;
      if (length > MAX_FILE_BYTES) reject(422, 'Evidence exceeds the 25 MiB per-file export limit');
      chunks.push(chunk);
    }
  } catch (error) {
    if (error instanceof service.AssessmentError) throw error;
    reject(410, 'Evidence bytes are no longer available');
  }
  const bytes = Buffer.concat(chunks);
  const digest = digestFor(bytes, file.integrity_hash_sha256);
  if (digest !== file.integrity_hash_sha256 || Number(file.file_size) !== bytes.length) reject(409, 'Evidence integrity check failed; no package was released');
  return bytes;
}

async function snapshotFor(db, org, pkg, snapshotId) {
  if (!uuid(snapshotId)) reject(404, 'Score snapshot not found');
  const { rows } = await db.query('SELECT * FROM cmmc_score_snapshots WHERE organization_id=$1 AND package_id=$2 AND id=$3', [org, pkg.id, snapshotId]);
  const snapshot = rows[0];
  if (!snapshot) reject(404, 'Score snapshot not found');
  if (sha384({ input: snapshot.input_snapshot, result: snapshot.result }) !== snapshot.sha384) reject(409, 'Score snapshot integrity check failed');
  return snapshot;
}

async function evidenceFiles(db, org, snapshot, historical = false) {
  const evidence = new Map();
  for (const response of snapshot.input_snapshot.responses) {
    for (const file of response.evidence) evidence.set(file.id, file);
  }
  if (evidence.size > MAX_FILES) reject(422, 'Preparation exports support at most 100 evidence files');
  if (!evidence.size) return [];
  if (!historical && [...evidence.values()].some(file => file.changed)) reject(409, 'Changed evidence requires a new response and independent review');
  const { rows } = await db.query(`SELECT id,file_path,file_size,integrity_hash_sha256,COALESCE(retention_until < CURRENT_DATE,false) AS expired
    FROM evidence WHERE organization_id=$1 AND id=ANY($2::uuid[]) ORDER BY id LIMIT 101`, [org, [...evidence.keys()]]);
  if (rows.length !== evidence.size) reject(410, 'Referenced evidence is no longer available');
  let total = 0;
  const files = [];
  for (const row of rows) {
    const original = evidence.get(row.id);
    if (row.integrity_hash_sha256 !== original.integrity_hash_sha256 || Number(row.file_size) !== Number(original.file_size)) reject(409, 'Evidence metadata changed after scoring; create a new score snapshot');
    if (!historical && row.expired) reject(409, 'Expired evidence cannot be included in a new preparation export');
    if (!Number.isSafeInteger(Number(row.file_size)) || Number(row.file_size) < 0 || Number(row.file_size) > MAX_FILE_BYTES) reject(422, 'Evidence exceeds the per-file export limit');
    total += Number(row.file_size);
    if (total > MAX_TOTAL_BYTES) reject(422, 'Evidence exceeds the 100 MiB total export limit');
    files.push({ name: `evidence/${row.id}.bin`, metadata: original, bytes: await storedBytes(row) });
  }
  return files;
}

function documentRows(snapshot) {
  const input = snapshot.input_snapshot;
  const responses = new Map(input.responses.map(row => [row.objective_id, row]));
  return input.catalog.map(objective => ({
    practice: objective.practice_id, label: objective.objective_label, text: objective.objective_text,
    determination: responses.get(objective.id)?.determination || 'not_assessed',
    statement: responses.get(objective.id)?.implementation_statement || '',
    methods: responses.get(objective.id)?.methods || [],
    responder_id: responses.get(objective.id)?.responder_id || null,
    reviewer_id: responses.get(objective.id)?.reviewer_id || null,
    reviewed_version: responses.get(objective.id)?.reviewed_version || null,
    evidence_ids: (responses.get(objective.id)?.evidence || []).map(file => file.id)
  }));
}

async function sspPdf(name, scope, rows, date, notice) {
  return new Promise((resolve, rejectPdf) => {
    const doc = new PDFDocument({ info: { Title: `Preparation SSP: ${name}`, CreationDate: date, ModDate: date }, compress: true });
    const chunks = [];
    doc.on('data', chunk => chunks.push(chunk));
    doc.on('error', rejectPdf);
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    let pages = 1;
    doc.on('pageAdded', () => { if (++pages > 500) throw new service.AssessmentError(422, 'Preparation SSP exceeds the 500-page export limit'); });
    try {
      doc.fontSize(16).text(`Preparation SSP: ${name}`);
      doc.fontSize(9).text(notice).moveDown();
      doc.text(`Boundary: ${scope?.boundary_text || 'Not recorded'}`).moveDown();
      for (const row of rows) {
        doc.fontSize(11).text(`${row.practice} ${row.label}: ${row.determination}`);
        doc.fontSize(9).text(row.text).text(row.statement || 'No implementation statement recorded.').moveDown();
      }
      doc.end();
    } catch (error) { doc.destroy(); rejectPdf(error); }
  });
}

async function textPdf(title,lines,date) {
  return new Promise((resolve,rejectPdf)=>{
    const doc=new PDFDocument({info:{Title:title,CreationDate:date,ModDate:date},compress:true}),chunks=[];
    doc.on('data',chunk=>chunks.push(chunk));doc.on('error',rejectPdf);doc.on('end',()=>resolve(Buffer.concat(chunks)));
    let pages=1;doc.on('pageAdded',()=>{if(++pages>500)throw new service.AssessmentError(422,'Responsibility matrix exceeds the 500-page export limit');});
    try {doc.fontSize(14).text(title);for(const line of lines)doc.fontSize(9).text(String(line)).moveDown();doc.end();}
    catch(error){doc.destroy();rejectPdf(error);}
  });
}
async function addAssessorEntries(entries,snapshot,data,rows,date,notice) {
  const put=(name,value)=>entries.set(name,Buffer.from(canonical(value)));
  const docs=oscal.buildDocuments(snapshot,data,notice);
  for(const [name,document] of Object.entries(docs))put(name,document);
  put('assessment/oscal-validation.json',{version:oscal.VERSION,schema:oscal.provenance.schema_url,schema_sha384:oscal.provenance.files['oscal_complete_schema.json'],documents:Object.keys(docs),notice:'Official JSON Schema structure validated locally. This is not assessor accreditation, certification, semantic adequacy or an authorization.'});
  if(Array.isArray(data.phases))put('audit/phase-history.json',data.phases);
  put('scoring/rule-set.json',snapshot.input_snapshot.rules);
  put('scope/providers.json',snapshot.input_snapshot.scope?.providers || []);
  entries.set('scope/assets.csv',Buffer.from(toCsvDocument(['asset_name','asset_id','category','in_scope','reason'],snapshot.input_snapshot.scope?.assets || [])));
  entries.set('scope/providers.csv',Buffer.from(toCsvDocument(['provider_id','provider_type','name','in_scope','reason','authorization_reference','inherited_practices','shared_practices','customer_responsibilities'],(snapshot.input_snapshot.scope?.providers || []).map(row=>({...row,inherited_practices:(row.inherited_practices || []).join(';'),shared_practices:(row.shared_practices || []).join(';')})))));
  entries.set('assessment/objectives.csv',Buffer.from(toCsvDocument(['practice','objective','determination','methods','implementation_statement','responsibility','scope_provider_id','responder_id','reviewer_id','evidence_ids'],rows.map(row=>({practice:row.practice,objective:row.label,determination:row.determination,methods:row.methods.join(';'),implementation_statement:row.statement,responsibility:row.responsibility,scope_provider_id:row.scope_provider_id,responder_id:row.responder_id,reviewer_id:row.reviewer_id,evidence_ids:row.evidence_ids.join(';')})))));
  put('poam/items.json',data.poams);
  entries.set('poam/items.csv',Buffer.from(toCsvDocument(['id','title','description','status','priority','remediation_plan','due_date','closed_at'],data.poams)));
  const milestones=data.poams.flatMap(row=>row.milestones || []);
  entries.set('poam/milestones.csv',Buffer.from(toCsvDocument(['id','poam_item_id','description','target_date','status','completed_date','sort_order'],milestones)));
  put('poam/status.json',{linked_actions:data.poams.length,oscal_document_included:data.poams.length>0,notice:data.poams.length?'Only explicitly linked source actions are included.':'No linked actions. OSCAL 1.1.2 requires a nonempty poam-items array; no fake action or closure is invented, so no OSCAL POAM instance is emitted.'});
  put('audit/package-events.json',{captured_at:data.captured_at,events:data.audit,notice:'CMMC package events through the frozen export cutoff; export creation/download events occur afterward.'});
  const responsibility=assessorData.matrix(snapshot,data);put('responsibility/matrix.json',responsibility);
  entries.set('responsibility/matrix.pdf',await textPdf('Recorded CMMC responsibility matrix',[responsibility.notice,...responsibility.objectives.map(row=>`${row.practice_id} ${row.objective_label}: ${row.responsibility}; ${row.provider_name || 'Organization'}; ${row.determination}. Customer responsibility: ${row.customer_responsibilities || 'Not separately recorded.'}`)],date));
}

async function archive(snapshot, exportData, files) {
  const notice=exportData.notice||LEGACY_NOTICE;
  const rows = documentRows(snapshot);
  if(exportData.assessor) for(const row of rows) {const response=snapshot.input_snapshot.responses.find(r=>r.objective_id===snapshot.input_snapshot.catalog.find(o=>o.practice_id===row.practice&&o.objective_label===row.label)?.id);row.responsibility=response?.responsibility || 'organization';row.scope_provider_id=response?.scope_provider_id || null;}
  const title = snapshot.input_snapshot.package.name;
  if (canonical(rows).length > 2 * 1024 * 1024) reject(422, 'Assessment text exceeds the preparation-export limit');
  const date = new Date(snapshot.created_at);
  const entries = new Map([
    ['README.txt', Buffer.from(notice + '\nHistorical packages describe their recorded inputs, not current compliance.\n')],
    ['scope/scope.json', Buffer.from(canonical(snapshot.input_snapshot.scope))],
    ['assessment/objectives.json', Buffer.from(canonical(rows))],
    ['assessment/objectives.csv', Buffer.from(toCsvDocument(['practice','objective','determination','methods','implementation_statement','responder_id','reviewer_id','evidence_ids'], rows.map(row => ({ practice: row.practice, objective: row.label, determination: row.determination, methods: row.methods.join(';'), implementation_statement: row.statement, responder_id: row.responder_id, reviewer_id: row.reviewer_id, evidence_ids: row.evidence_ids.join(';') }))))],
    ['assessment/score.json', Buffer.from(canonical({ ...snapshot.result, coverage: snapshot.input_snapshot.coverage, notice: notice }))],
    ['audit/response-history.json', Buffer.from(canonical(exportData.history))],
    ['evidence/index.json', Buffer.from(canonical(files.map(file => ({ path: file.name, ...file.metadata, sha384: sha384(file.bytes) }))))],
    ['ssp/ssp.html', Buffer.from(`<!doctype html><html lang="en"><meta charset="utf-8"><title>Preparation SSP</title><h1>${escapeHtml(title)}</h1><p>${escapeHtml(notice)}</p><h2>Boundary</h2><p>${escapeHtml(snapshot.input_snapshot.scope?.boundary_text)}</p>${rows.map(row => `<section><h2>${escapeHtml(row.practice)} ${escapeHtml(row.label)}</h2><p>${escapeHtml(row.text)}</p><p>${escapeHtml(row.determination)}</p><pre>${escapeHtml(row.statement)}</pre></section>`).join('')}</html>`)],
    ['ssp/ssp.pdf', await sspPdf(title, snapshot.input_snapshot.scope, rows, date, notice)]
  ]);
  if(exportData.lifecycle) entries.set('assessment/lifecycle.json',Buffer.from(canonical(exportData.lifecycle)));
  if(exportData.assessor) await addAssessorEntries(entries,snapshot,exportData.assessor,rows,date,notice);
  for (const file of files) entries.set(file.name, file.bytes);
  const manifest = Buffer.from(canonical({
    format: exportData.assessor ? 'cmmc-assessor.v2' : 'cmmc-preparation.v1', ...(exportData.assessor ? {package_id:snapshot.input_snapshot.package.id} : {}), notice: notice, score_snapshot_id: snapshot.id,
    scope_version_id: snapshot.scope_version_id, assessment_revision: snapshot.assessment_revision,
    score_sha384: snapshot.sha384, rule_set: snapshot.result.ruleSet,
    files: [...entries].map(([name, bytes]) => ({ path: name, bytes: bytes.length, sha384: sha384(bytes) })).sort((a, b) => a.path.localeCompare(b.path))
  }));
  entries.set('manifest.json', manifest);
  entries.set('manifest.sha384', Buffer.from(sha384(manifest) + '  manifest.json\n'));
  const zip = new JSZip();
  // Fixed ZIP timestamps/order and pinned PDF dates make repeat downloads identical.
  for (const [name, bytes] of [...entries].sort(([a], [b]) => a.localeCompare(b))) zip.file(name, bytes, { date: new Date('2000-01-01T00:00:00Z'), createFolders: false });
  const bytes = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 6 }, platform: 'UNIX' });
  return { bytes, manifest_sha384: sha384(manifest), archive_sha384: sha384(bytes) };
}

async function createExport(org, id, actor, body) {
  return transaction(async db => {
    const pkg = await packageFor(db, org, id, true);
    expectedState(pkg, body);
    const snapshot = await snapshotFor(db, org, pkg, body.score_snapshot_id);
    const current = await service.loadCatalog(db, pkg.level);
    if (sha384(snapshot.input_snapshot.rules) !== sha384(current.rules) || sha384(snapshot.input_snapshot.catalog) !== sha384(current.objectives)) reject(409, 'Catalog or rule version changed; create a current assessment snapshot');
    if (snapshot.scope_version_id !== pkg.current_scope_version_id || snapshot.assessment_revision !== pkg.assessment_revision) reject(409, 'Create a current score snapshot before exporting');
    const history = await db.query(`SELECT actor_id,event_type,snapshot,created_at FROM cmmc_objective_response_history
      WHERE organization_id=$1 AND package_id=$2 AND scope_version_id=$3 AND created_at<=$4 ORDER BY created_at,id LIMIT 5001`, [org, pkg.id, snapshot.scope_version_id, snapshot.created_at]);
    if (history.rows.length > 5000) reject(422, 'Preparation history exceeds the supported export limit');
    const files = await evidenceFiles(db, org, snapshot);
    const lifecycle=(await db.query('SELECT id,kind,scope_version_id,assessment_revision,score_snapshot_id,payload,created_by,created_at FROM cmmc_lifecycle_records WHERE organization_id=$1 AND package_id=$2 AND scope_version_id=$3 ORDER BY created_at,id LIMIT 501',[org,pkg.id,pkg.current_scope_version_id])).rows;
    if(lifecycle.length>500)reject(422,'Lifecycle records exceed export limit');
    const captured=await assessorData.capture(db,org,pkg,actor,lifecycle);
    const exportData = normalizedExport({ history: history.rows, lifecycle, notice: NOTICE, assessor:captured });
    if(canonical(exportData).length>8*1024*1024)reject(422,'Assessor source data exceeds the 8 MiB metadata limit');
    const built = await archive(snapshot, exportData, files);
    const { rows } = await db.query(`INSERT INTO cmmc_package_exports(organization_id,package_id,score_snapshot_id,export_snapshot,manifest_sha384,archive_sha384,created_by)
      VALUES($1,$2,$3,$4::jsonb,$5,$6,$7) RETURNING id,score_snapshot_id,manifest_sha384,archive_sha384,created_at`, [org, pkg.id, snapshot.id, canonical(exportData), built.manifest_sha384, built.archive_sha384, actor]);
    await db.query(`INSERT INTO artifact_signatures(organization_id,resource_type,resource_id,algorithm,digest,signed_by) VALUES($1,'audit_package',$2,'sha384',$3,$4)`,[org,rows[0].id,built.manifest_sha384,actor]);
    await audit(db, org, actor, 'cmmc_preparation_export_created', pkg.id, { export_id: rows[0].id, manifest_sha384: built.manifest_sha384 });
    return { ...rows[0], notice: NOTICE };
  });
}

// Normalize SQL timestamps before storing so future rendering is byte-stable.
const normalizedExport = value => JSON.parse(canonical(value));

async function downloadExport(org, id, exportId, actor, authorize) {
  return transaction(async db => {
    const pkg = await packageFor(db, org, id, Boolean(authorize));
    if (!uuid(exportId)) reject(404, 'Preparation export not found');
    const { rows } = await db.query('SELECT * FROM cmmc_package_exports WHERE organization_id=$1 AND package_id=$2 AND id=$3', [org, pkg.id, exportId]);
    if (!rows[0]) reject(404, 'Preparation export not found');
    const record = rows[0];
    if(authorize)await authorize(db,pkg,record);
    const snapshot = await snapshotFor(db, org, pkg, record.score_snapshot_id);
    const built = await archive(snapshot, record.export_snapshot, await evidenceFiles(db, org, snapshot, true));
    if (built.manifest_sha384 !== record.manifest_sha384 || built.archive_sha384 !== record.archive_sha384) reject(409, 'Preparation export integrity check failed');
    if(authorize)await authorize(db,pkg,record);
    await audit(db, org, actor, 'cmmc_preparation_export_downloaded', pkg.id, { export_id: record.id, archive_sha384: record.archive_sha384 });
    return built;
  });
}

module.exports = { createExport, downloadExport, archive, documentRows, NOTICE };
