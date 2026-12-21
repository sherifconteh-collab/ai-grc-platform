'use strict';

const { z } = require('zod');
const a = require('./cmmcAssessmentService');
const policy = require('../config/cmmcLifecyclePolicy');
const { getRoleFallbackPermissions } = require('../middleware/auth');
const uuid = z.uuid();
const printable = max => z.string().trim().min(1).max(max).refine(value => !/[\x00-\x1f]/.test(value));
const base = z.strictObject({ expected_revision: z.number().int().nonnegative(), scope_version_id: uuid });
const definitions = {
  provider: base.extend({ provider_id: uuid, objective_ids: z.array(uuid).min(1).max(100), responsibility: z.enum(['shared','inherited']), description: printable(4000), evidence_ids: z.array(uuid).min(1).max(50) }),
  poam: base.extend({ response_id: uuid, response_version: z.number().int().positive(), poam_item_id: uuid, score_snapshot_id: uuid, notes: printable(4000) }),
  decision: base.extend({ score_snapshot_id: uuid, result: z.enum(['conditional','final']), assessment_type: z.enum(['self','external']), reference: printable(500), notes: printable(4000) }),
  affirmation: base.extend({ decision_id: uuid, official_name: printable(200), official_title: printable(200), official_contact: printable(300), attests_authority: z.literal(true), attests_implementation: z.literal(true), sprs_reference: printable(500).optional() }),
  withdrawal: base.extend({ decision_id: uuid, reason: printable(4000) }),
  closeout: base.extend({ decision_id: uuid, score_snapshot_id: uuid, notes: printable(4000) }),
  assessor_grant: base.extend({ user_id: uuid, expires_at: z.iso.datetime(), purpose: printable(1000) }),
  assessor_revoke: base.extend({ grant_id: uuid, reason: printable(4000) }),
};
const reject = a.reject;
function parse(kind, input) {
  const value = definitions[kind]?.safeParse(input);
  if (!value?.success) reject(400, 'Invalid lifecycle record or assessment context');
  return value.data;
}
function human(req) { if (req.serviceAccount) reject(403, 'Lifecycle decisions and attestations require a human user'); }
// Call after taking the package lock: cached request permissions may predate a
// role change committed while this operation was waiting.
async function authorize(db, req, required) {
  const org = req.user.organization_id;
  const user = (await db.query('SELECT role FROM users WHERE id=$1 AND organization_id=$2 AND is_active=true', [req.user.id, org])).rows[0];
  if (!user) reject(403, 'Active organization membership required');
  const rows = (await db.query(`SELECT DISTINCT p.name FROM user_roles ur JOIN users u ON u.id=ur.user_id
    JOIN role_permissions rp ON rp.role_id=ur.role_id JOIN permissions p ON p.id=rp.permission_id
    WHERE ur.user_id=$1 AND u.organization_id=$2`, [req.user.id, org])).rows;
  const permissions = user.role==='admin' ? ['*'] : rows.length ? rows.map(row=>row.name) : getRoleFallbackPermissions(user.role);
  if (!required.every(name=>permissions.includes('*')||permissions.includes(name))) reject(403, 'Current CMMC lifecycle permissions required');
  req.user={...req.user,role:user.role,permissions};
}
function writePermissions(kind, scoped) {
  if (scoped) return ['cmmc.assessor.read','cmmc.affirm'];
  const required=['assessments.write','evidence.read'];
  if(kind==='provider') required.push('tprm.read');
  else if(kind==='poam') required.push('controls.read','controls.write');
  else required.push('audit.write');
  if(['decision','closeout','affirmation','withdrawal'].includes(kind)) required.push('cmmc.affirm');
  if(kind.startsWith('assessor_')) required.push('settings.manage');
  return required;
}
function scopeParams(org, pkg) { return [org,pkg.id,pkg.current_scope_version_id]; }
async function rowsFor(db, org, pkg) {
  const { rows } = await db.query(`SELECT * FROM cmmc_lifecycle_records WHERE organization_id=$1 AND package_id=$2 AND scope_version_id=$3 ORDER BY created_at DESC,id DESC LIMIT 501`, scopeParams(org,pkg));
  if(rows.length>500) reject(422,'Lifecycle history exceeds supported scope; create a new scope for further records');
  return rows;
}
function latestDecision(rows) { return rows.find(row=>['decision','closeout'].includes(row.kind)); }
const yearsAfter = (date, years) => { const next = new Date(date); next.setUTCFullYear(next.getUTCFullYear()+years); return next.toISOString(); };
function disposition(pkg, rows, now = Date.now()) {
  const decision = latestDecision(rows);
  if (!decision) return { state: 'not_recorded', notice: 'Internal records only; no SPRS submission or certification is issued.' };
  const withdrawn = rows.some(row=>row.kind==='withdrawal'&&row.payload.decision_id===decision.id);
  const stale = decision.assessment_revision!==pkg.assessment_revision;
  const affirmation = rows.find(row=>row.kind==='affirmation'&&row.payload.decision_id===decision.id&&row.assessment_revision===pkg.assessment_revision);
  const effective = new Date(decision.payload.status_date || decision.created_at);
  const expires = decision.payload.result==='conditional' ? new Date(effective.getTime()+policy[pkg.level].closeoutDays*86400000).toISOString() : yearsAfter(effective,policy[pkg.level].validityYears);
  const affirmationDue = affirmation ? yearsAfter(affirmation.created_at,policy[pkg.level].affirmationYears) : null;
  const state = withdrawn ? 'withdrawn' : stale ? 'stale' : now>=Date.parse(expires) ? 'expired' : !affirmation ? 'affirmation_required' : now>=Date.parse(affirmationDue) ? 'affirmation_lapsed' : decision.payload.result;
  return { state, decision_id: decision.id, assessment_type: decision.payload.assessment_type, status_date: effective.toISOString(), expires_at: expires, affirmation_due: affirmationDue, retention_until: yearsAfter(effective,policy[pkg.level].retentionYears), sprs_submission_recorded: Boolean(affirmation?.payload.sprs_reference), notice: 'Customer-recorded internal lifecycle; external assessor authority and SPRS submission are not independently verified.' };
}
async function scoreFor(db,org,pkg,id) {
  const row=(await db.query('SELECT * FROM cmmc_score_snapshots WHERE organization_id=$1 AND package_id=$2 AND id=$3',[org,pkg.id,id])).rows[0];
  if(!row) reject(404,'Score snapshot not found');
  if(row.scope_version_id!==pkg.current_scope_version_id||row.assessment_revision!==pkg.assessment_revision) reject(409,'Score is stale; score the current scope and responses');
  if(a.sha384({input:row.input_snapshot,result:row.result})!==row.sha384) reject(409,'Score integrity check failed');
  const current=await a.stateFor(db,org,pkg);
  if(!current.coverage.ready_for_remediation||a.sha384(current.catalog)!==a.sha384(row.input_snapshot.catalog)||a.sha384(current.rules)!==a.sha384(row.input_snapshot.rules)) reject(409,'Current reviewed objectives and evidence are required');
  return row;
}
async function add(db, org, pkg, actor, kind, payload, scoreId) {
  const row=(await db.query(`INSERT INTO cmmc_lifecycle_records(organization_id,package_id,scope_version_id,assessment_revision,kind,score_snapshot_id,payload,created_by)
    VALUES($1,$2,$3,$4,$5,$6,$7::jsonb,$8)RETURNING *`,[org,pkg.id,pkg.current_scope_version_id,pkg.assessment_revision,kind,scoreId||null,a.canonical({...payload,policy}),actor])).rows[0];
  await a.audit(db,org,actor,`cmmc_${kind}_recorded`,pkg.id,{record_id:row.id,scope_version_id:pkg.current_scope_version_id,assessment_revision:pkg.assessment_revision});
  return row;
}
function closeoutWindowOpen(record,level,now=Date.now()) {
  const started=Date.parse(record.created_at);
  return level==='level_2'&&record.payload.result==='conditional'&&Number.isFinite(started)&&now<started+policy.level_2.closeoutDays*86400000;
}
async function currentDecision(db,org,pkg,rows,id,allowConditional=false) {
  const row=rows.find(item=>item.id===id&&['decision','closeout'].includes(item.kind));
  if(!row||latestDecision(rows)?.id!==id||rows.some(item=>item.kind==='withdrawal'&&item.payload.decision_id===id)) reject(409,'An active latest decision is required');
  if(!allowConditional&&row.assessment_revision!==pkg.assessment_revision) reject(409,'Decision is stale');
  return row;
}
async function record(req,kind,assessorOnly=false) {
  human(req);const input=parse(kind,req.body),org=req.user.organization_id;
  return a.transaction(async db=>{
    const pkg=await a.packageFor(db,org,req.params.id,true);
    const scoped=assessorOnly||input.assessment_type==='external';
    await authorize(db,req,writePermissions(kind,scoped));
    if(scoped&&!await activeGrant(db,org,pkg,req.user.id))reject(404,'Assessor package not found');
    a.expectedState(pkg,input);
    const rows=await rowsFor(db,org,pkg);
    if(rows.length>=500)reject(422,'This scope reached its lifecycle record limit; existing history remains readable and exportable');
    const payload={...input};delete payload.expected_revision;delete payload.scope_version_id;delete payload.score_snapshot_id;
    let score;
    if(kind==='provider') {
      const provider=(await db.query('SELECT id FROM tprm_vendors WHERE id=$1 AND organization_id=$2',[input.provider_id,org])).rows[0];
      if(!provider)reject(404,'Provider record not found');
      const {objectives}=await a.loadCatalog(db,pkg.level);
      if(new Set(input.objective_ids).size!==input.objective_ids.length||input.objective_ids.some(id=>!objectives.some(o=>o.id===id)))reject(400,'Provider claims require distinct objectives in the selected level');
      const evidence=await a.evidenceFor(db,org,input.evidence_ids);
      if(evidence.some(e=>e.expired||!/^(?:[0-9a-f]{96}|[0-9a-f]{64})$/i.test(e.integrity_hash_sha256||'')))reject(409,'Provider claims require current hashed evidence');
      payload.evidence_fingerprints=evidence.map(e=>({id:e.id,digest:e.integrity_hash_sha256}));payload.notice='Recorded responsibility claim; objectives are not automatically MET';
    }
    if(kind==='poam') {
      if(pkg.level!=='level_2')reject(409,'Level 1 does not permit POAM');
      score=await scoreFor(db,org,pkg,input.score_snapshot_id);
      const response=score.input_snapshot.responses.find(r=>r.id===input.response_id&&r.version===input.response_version);
      const objective=response&&score.input_snapshot.catalog.find(o=>o.id===response.objective_id);
      const unmet=objective&&score.result.unmet.find(p=>p.practice===objective.practice_id);
      if(!response||response.determination!=='not_met'||!unmet?.poamEligible||!score.result.conditionalEligible)reject(409,'Objective is not eligible for a conditional POAM');
      const item=(await db.query('SELECT id,status FROM poam_items WHERE id=$1 AND organization_id=$2',[input.poam_item_id,org])).rows[0];
      if(!item||!['open','in_progress','pending_review','pending_auditor_review','auditor_approved','auditor_rejected'].includes(item.status))reject(409,'An open organization POAM item is required');
      payload.objective_id=response.objective_id;payload.practice_id=objective.practice_id;
    }
    if(kind==='decision'||kind==='closeout') {
      score=await scoreFor(db,org,pkg,input.score_snapshot_id);
      if(score.input_snapshot.responses.some(r=>r.responder_id===req.user.id))reject(403,'A different human must record the assessment decision');
      if(!['remediate','affirm_or_request','assessor_review','decision','maintain'].includes(pkg.phase))reject(409,'Complete self-assessment before recording a decision');
      if(kind==='decision') {
        if(pkg.level==='level_1'&&input.assessment_type!=='self')reject(409,'Level 1 permits self-assessment decisions only');
        if(input.result==='final'&&!score.result.allMet)reject(409,'Final record requires all requirements MET');
        if(input.result==='conditional') {
          if(pkg.level!=='level_2'||score.result.allMet||!score.result.conditionalEligible)reject(409,'Conditional record requires eligible Level 2 unmet requirements');
          for(const r of score.input_snapshot.responses.filter(r=>r.determination==='not_met')) {
            if(!rows.some(link=>link.kind==='poam'&&link.assessment_revision===pkg.assessment_revision&&link.payload.response_id===r.id&&link.payload.response_version===r.version))reject(409,'Every unmet objective requires a current eligible POAM link');
          }
        }
        if(input.assessment_type==='external'&&!await activeGrant(db,org,pkg,req.user.id))reject(403,'An active scope-specific assessor grant is required for an external decision');
      } else {
        const initial=await currentDecision(db,org,pkg,rows,input.decision_id,true);
        if(!closeoutWindowOpen(initial,pkg.level))reject(409,'An unexpired conditional decision is required for closeout');
        if(assessorOnly&&initial.payload.assessment_type!=='external')reject(403,'Scoped assessor closeout requires an external decision');
        if(initial.payload.assessment_type==='external'&&!await activeGrant(db,org,pkg,req.user.id))reject(403,'An active scope-specific assessor grant is required for external closeout');
        if(!score.result.allMet)reject(409,'Closeout requires all requirements MET after remediation');
        const links=rows.filter(r=>r.kind==='poam'&&r.assessment_revision===initial.assessment_revision);
        if(!links.length)reject(409,'Conditional decision has no POAM links');
        const ids=[...new Set(links.map(link=>link.payload.poam_item_id))].sort();
        // Lock the referenced rows in a consistent order until the closeout and
        // its audit commit. A concurrent reopen cannot race the decision.
        const items=(await db.query(`SELECT id,status,closed_at,updated_at,reviewed_by FROM poam_items
          WHERE organization_id=$1 AND id=ANY($2::uuid[]) ORDER BY id FOR SHARE`,[org,ids])).rows;
        if(items.length!==ids.length||items.some(item=>!['completed','closed'].includes(item.status)))reject(409,'All linked POAM items must be closed');
        payload.poam_closeout_sources=items;
        payload.poam_closeout_sha384=a.sha384(items);
        payload.result='final';payload.assessment_type=initial.payload.assessment_type;payload.status_date=initial.created_at;
      }
    }
    if(kind==='affirmation'||kind==='withdrawal') {
      const decision=await currentDecision(db,org,pkg,rows,input.decision_id);
      if(kind==='affirmation') await scoreFor(db,org,pkg,decision.score_snapshot_id);
    }
    if(kind==='assessor_grant') {
      const actor=(await db.query('SELECT id FROM users WHERE id=$1 AND organization_id=$2 AND is_active',[input.user_id,org])).rows[0];
      if(!actor)reject(404,'Assessor user is unavailable in this organization');
      const permissions=(await db.query(`SELECT DISTINCT p.name FROM user_roles ur JOIN role_permissions rp ON rp.role_id=ur.role_id JOIN permissions p ON p.id=rp.permission_id JOIN users u ON u.id=ur.user_id WHERE ur.user_id=$1 AND u.organization_id=$2 AND u.role<>'admin'`,[input.user_id,org])).rows.map(row=>row.name);
      if(!permissions.includes('cmmc.assessor.read')||permissions.some(name=>['*','assessments.read','assessments.write','evidence.read','audit.write'].includes(name)))reject(409,'Assign the scoped CMMC assessor role without broader assessment or evidence permissions before granting access');
      const expires=Date.parse(input.expires_at);
      if(expires<=Date.now()||expires>Date.now()+30*86400000)reject(400,'Assessor access must expire within thirty days');
    }
    if(kind==='assessor_revoke'&&!rows.some(row=>row.id===input.grant_id&&row.kind==='assessor_grant'))reject(404,'Assessor grant not found');
    const row=await add(db,org,pkg,req.user.id,kind,payload,score?.id);
    if(['decision','closeout','withdrawal'].includes(kind))await db.query('UPDATE cmmc_packages SET status=$1,updated_by=$2,updated_at=NOW() WHERE id=$3 AND organization_id=$4',[kind==='withdrawal'?'withdrawn':payload.result,req.user.id,pkg.id,org]);
    return row;
  });
}
async function activeGrant(db,org,pkg,user) {
  return (await db.query(`SELECT g.id FROM cmmc_lifecycle_records g WHERE g.organization_id=$1 AND g.package_id=$2 AND g.scope_version_id=$3 AND g.kind='assessor_grant'
    AND g.payload->>'user_id'=$4 AND (g.payload->>'expires_at')::timestamptz>clock_timestamp()
    AND NOT EXISTS(SELECT 1 FROM cmmc_lifecycle_records r WHERE r.organization_id=g.organization_id AND r.package_id=g.package_id AND r.kind='assessor_revoke' AND r.payload->>'grant_id'=g.id::text)
    ORDER BY g.created_at DESC,g.id DESC LIMIT 1`,[org,pkg.id,pkg.current_scope_version_id,user])).rows[0];
}
async function get(req,assessorOnly=false) {
  if(assessorOnly)human(req);
  const org=req.user.organization_id;
  return a.transaction(async db=>{
    const pkg=await a.packageFor(db,org,req.params.id,true);
    await authorize(db,req,assessorOnly?['cmmc.assessor.read']:['assessments.read','evidence.read']);
    if(assessorOnly&&!await activeGrant(db,org,pkg,req.user.id))reject(404,'Assessor package not found');
    const records=await rowsFor(db,org,pkg);
    const state=assessorOnly?await a.stateFor(db,org,pkg):undefined;
    const scores=assessorOnly?(await db.query('SELECT id,result,sha384,created_at,scope_version_id,assessment_revision,true AS current FROM cmmc_score_snapshots WHERE organization_id=$1 AND package_id=$2 AND scope_version_id=$3 AND assessment_revision=$4 ORDER BY created_at DESC,id DESC LIMIT 50',[org,pkg.id,pkg.current_scope_version_id,pkg.assessment_revision])).rows:undefined;
    const exports=assessorOnly?(await db.query('SELECT e.id,e.score_snapshot_id,e.manifest_sha384,e.archive_sha384,e.created_at FROM cmmc_package_exports e JOIN cmmc_score_snapshots s ON s.id=e.score_snapshot_id AND s.organization_id=e.organization_id WHERE e.organization_id=$1 AND e.package_id=$2 AND s.scope_version_id=$3 AND s.assessment_revision=$4 ORDER BY e.created_at DESC,e.id DESC LIMIT 50',[org,pkg.id,pkg.current_scope_version_id,pkg.assessment_revision])).rows:undefined;
    if(assessorOnly) await a.audit(db,org,req.user.id,'cmmc_assessor_scope_read',pkg.id,{scope_version_id:pkg.current_scope_version_id});
    return { package:pkg, records:assessorOnly?records.filter(row=>!row.kind.startsWith('assessor_')):records, disposition:disposition(pkg,records), policy, ...(state?{assessment:state,scores,exports}:{}) };
  });
}
async function factsFor(db,org,pkg) {
  const rows=await rowsFor(db,org,pkg);
  const score=(await db.query('SELECT id FROM cmmc_score_snapshots WHERE organization_id=$1 AND package_id=$2 AND scope_version_id=$3 AND assessment_revision=$4 ORDER BY created_at DESC,id DESC LIMIT 1',[org,pkg.id,pkg.current_scope_version_id,pkg.assessment_revision])).rows[0];
  let scoreCurrent=false;
  if(score) {
    try { await scoreFor(db,org,pkg,score.id); scoreCurrent=true; }
    catch(error) { if(!(error instanceof a.AssessmentError))throw error; }
  }
  const exported=scoreCurrent&&(await db.query('SELECT id FROM cmmc_package_exports WHERE organization_id=$1 AND package_id=$2 AND score_snapshot_id=$3 LIMIT 1',[org,pkg.id,score.id])).rows.length>0;
  const decision=latestDecision(rows);
  const state=disposition(pkg,rows);
  return { current_score:scoreCurrent, current_export:Boolean(exported), current_decision:Boolean(scoreCurrent&&decision&&decision.assessment_revision===pkg.assessment_revision&&!['withdrawn','expired','stale','affirmation_lapsed'].includes(state.state)), disposition:state };
}
async function options(req) {
  const org=req.user.organization_id,permissions=req.user.permissions||[],holds=name=>permissions.includes('*')||permissions.includes(name);
  return a.transaction(async db=>{
    await a.packageFor(db,org,req.params.id);
    const vendors=holds('tprm.read')?(await db.query('SELECT id,vendor_name AS name FROM tprm_vendors WHERE organization_id=$1 ORDER BY vendor_name,id LIMIT 100',[org])).rows:[];
    const poams=holds('controls.read')?(await db.query('SELECT id,title AS name,status FROM poam_items WHERE organization_id=$1 ORDER BY title,id LIMIT 100',[org])).rows:[];
    const assessors=holds('settings.manage')?(await db.query(`SELECT DISTINCT u.id,COALESCE(NULLIF(concat_ws(' ',u.first_name,u.last_name),''),'Scoped assessor') AS name FROM users u JOIN user_roles ur ON ur.user_id=u.id JOIN role_permissions rp ON rp.role_id=ur.role_id JOIN permissions p ON p.id=rp.permission_id WHERE u.organization_id=$1 AND u.is_active AND u.role<>'admin' AND p.name='cmmc.assessor.read' ORDER BY name,u.id LIMIT 100`,[org])).rows:[];
    return {vendors,poams,assessors};
  },true);
}
async function downloadAssessor(req) {
  human(req);const org=req.user.organization_id;
  return require('./cmmcAssessmentExport').downloadExport(org,req.params.id,req.params.exportId,req.user.id,async(db,pkg,exported)=>{
    await authorize(db,req,['cmmc.assessor.read']);
    if(!await activeGrant(db,org,pkg,req.user.id))reject(404,'Assessor package not found');
    const score=(await db.query('SELECT id FROM cmmc_score_snapshots WHERE id=$1 AND organization_id=$2 AND package_id=$3 AND scope_version_id=$4 AND assessment_revision=$5',[exported.score_snapshot_id,org,pkg.id,pkg.current_scope_version_id,pkg.assessment_revision])).rows[0];
    if(!score)reject(404,'Assessor export is outside the current granted scope');
  });
}
module.exports={record,get,factsFor,disposition,activeGrant,downloadAssessor,options,authorize,closeoutWindowOpen};
