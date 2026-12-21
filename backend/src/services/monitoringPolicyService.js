'use strict';
const pool = require('../config/database');
const { getRoleFallbackPermissions } = require('../middleware/auth');
const isUuid = value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
class MonitoringError extends Error { constructor(status, message) { super(message); this.status = status; } }
const refuse = (status, message) => { throw new MonitoringError(status, message); };
async function transaction(task) {
 const db = await pool.connect();
 try { await db.query('BEGIN'); const result = await task(db); await db.query('COMMIT'); return result; }
 catch (error) { await db.query('ROLLBACK').catch(() => {}); throw error; }
 finally { db.release(); }
}
async function audit(db, org, actor, event, id, details = {}) {
 await db.query(`INSERT INTO audit_logs(organization_id,user_id,event_type,resource_type,resource_id,details,success)
 VALUES($1,$2,$3,'monitoring_policy',$4,$5::jsonb,true)`, [org,actor,event,id,JSON.stringify(details)]);
}
async function event(db, run, name, details = {}) {
 await db.query('INSERT INTO monitoring_reassessment_attempts(organization_id,run_id,event,details) VALUES($1,$2,$3,$4::jsonb)', [run.organization_id,run.id,name,JSON.stringify(details)]);
}
async function authorAllowed(db, org, actor) {
 const users = await db.query('SELECT role,is_active FROM users WHERE organization_id=$1 AND id=$2', [org,actor]);
 if (!users.rows[0]?.is_active) return false;
 if (users.rows[0].role === 'admin') return true;
 const permissions = await db.query(`SELECT DISTINCT p.name FROM user_roles ur JOIN role_permissions rp ON rp.role_id=ur.role_id
 JOIN permissions p ON p.id=rp.permission_id WHERE ur.user_id=$1`, [actor]);
 const names = permissions.rows.length ? permissions.rows.map(row => row.name) : getRoleFallbackPermissions(users.rows[0].role);
 return ['implementations.write','evidence.read','ai.use'].every(name => names.includes(name) || names.includes('*'));
}
async function listPolicies(org) {
 return (await pool.query(`SELECT p.*,r.name AS rule_name,r.enabled AS rule_enabled FROM monitoring_reassessment_policies p
 JOIN evidence_collection_rules r ON r.id=p.rule_id AND r.organization_id=p.organization_id WHERE p.organization_id=$1 ORDER BY p.created_at DESC,p.id LIMIT 100`, [org])).rows;
}
async function savePolicy(org, actor, body) {
 if (!body || !isUuid(body.rule_id) || !Array.isArray(body.control_ids) || body.control_ids.length < 1 || body.control_ids.length > 25 || body.control_ids.some(id => !isUuid(id)) || new Set(body.control_ids).size !== body.control_ids.length || !Number.isInteger(body.max_age_hours) || body.max_age_hours < 1 || body.max_age_hours > 720 || typeof body.enabled !== 'boolean' || !Number.isInteger(body.expected_version) || body.expected_version < 0) refuse(400,'Rule, 1–25 distinct mapped controls, freshness (1–720 hours), enabled and expected_version are required');
 return transaction(async db => {
  const rule = (await db.query('SELECT id,control_ids,enabled FROM evidence_collection_rules WHERE organization_id=$1 AND id=$2 FOR UPDATE', [org,body.rule_id])).rows[0];
  if (!rule) refuse(404,'Evidence collection rule not found');
  if (body.control_ids.some(id => !(rule.control_ids || []).includes(id))) refuse(400,'Policy controls must be mapped to this collection rule');
  if (body.enabled && !rule.enabled) refuse(409,'Enable the collection rule before enabling reassessment');
  const current = (await db.query('SELECT * FROM monitoring_reassessment_policies WHERE organization_id=$1 AND rule_id=$2 FOR UPDATE', [org,rule.id])).rows[0];
  if ((current?.version || 0) !== body.expected_version) refuse(409,'Policy changed; reload before saving');
  const row = (await db.query(`INSERT INTO monitoring_reassessment_policies(organization_id,rule_id,control_ids,max_age_hours,enabled,authorized_by)
   VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(organization_id,rule_id) DO UPDATE SET control_ids=$3,max_age_hours=$4,enabled=$5,authorized_by=$6,version=monitoring_reassessment_policies.version+1,updated_at=NOW() RETURNING *`, [org,rule.id,body.control_ids,body.max_age_hours,body.enabled,actor])).rows[0];
  await db.query(`WITH cancelled AS (UPDATE monitoring_reassessment_runs SET status='cancelled',lease_token=NULL,lease_until=NULL,error_code='policy_changed',updated_at=NOW()
   WHERE organization_id=$1 AND policy_id=$2 AND status IN ('queued','running','retry','blocked','failed') RETURNING id)
   INSERT INTO monitoring_reassessment_attempts(organization_id,run_id,event,details) SELECT $1,id,'cancelled','{"error_code":"policy_changed"}'::jsonb FROM cancelled`, [org,row.id]);
  await audit(db,org,actor,'monitoring_policy_saved',row.id,{ version:row.version, enabled:row.enabled, control_ids:row.control_ids });
  return row;
 });
}
async function listRuns(org, before) {
 if (before && !isUuid(before)) refuse(400,'Invalid history cursor');
 return (await pool.query(`SELECT r.*,fc.control_id AS control_code,e.file_name FROM monitoring_reassessment_runs r
 JOIN framework_controls fc ON fc.id=r.control_id JOIN evidence e ON e.id=r.evidence_id AND e.organization_id=r.organization_id
 WHERE r.organization_id=$1 AND ($2::uuid IS NULL OR (r.created_at,r.id)<(SELECT created_at,id FROM monitoring_reassessment_runs WHERE organization_id=$1 AND id=$2))
 ORDER BY r.created_at DESC,r.id DESC LIMIT 50`, [org,before || null])).rows;
}
async function runHistory(org,id) {
 if (!isUuid(id)) refuse(404,'Reassessment run not found');
 if (!(await pool.query('SELECT id FROM monitoring_reassessment_runs WHERE organization_id=$1 AND id=$2', [org,id])).rows.length) refuse(404,'Reassessment run not found');
 return (await pool.query('SELECT event,details,created_at FROM monitoring_reassessment_attempts WHERE organization_id=$1 AND run_id=$2 ORDER BY created_at DESC,id DESC LIMIT 100', [org,id])).rows;
}
async function inputFor(db, run) {
 const rows = await db.query(`SELECT p.enabled,p.version,p.max_age_hours,p.control_ids,p.authorized_by,r.enabled AS rule_enabled,r.control_ids AS rule_controls,
 e.file_name,e.description,e.integrity_hash_sha256,e.file_size,e.created_at,e.retention_until,fc.control_id AS control_code,fc.title,
 COALESCE(ci.status,'not_started') AS current_status,
 (e.created_at>=NOW()-p.max_age_hours*interval '1 hour' AND e.created_at<=NOW() AND (e.retention_until IS NULL OR e.retention_until>=CURRENT_DATE)) AS fresh,
 EXISTS(SELECT 1 FROM evidence_control_links l WHERE l.organization_id=$1 AND l.evidence_id=e.id AND l.control_id=$4) AS linked
 FROM monitoring_reassessment_policies p JOIN evidence_collection_rules r ON r.id=p.rule_id AND r.organization_id=p.organization_id
 JOIN evidence e ON e.id=$3 AND e.organization_id=p.organization_id JOIN framework_controls fc ON fc.id=$4
 LEFT JOIN control_implementations ci ON ci.organization_id=p.organization_id AND ci.control_id=fc.id
 WHERE p.organization_id=$1 AND p.id=$2`, [run.organization_id,run.policy_id,run.evidence_id,run.control_id]);
 const input = rows.rows[0];
 if (!input || !input.enabled || !input.rule_enabled || input.version !== run.policy_version || !input.control_ids.includes(run.control_id) || !input.rule_controls.includes(run.control_id)) return { error:'policy_or_rule_revoked' };
 if (!await authorAllowed(db,run.organization_id,input.authorized_by)) return { error:'author_permission_revoked' };
 if (new Date(input.created_at).getTime() !== new Date(run.evidence_created_at).getTime() || !input.linked || !input.fresh || input.integrity_hash_sha256 !== run.evidence_digest || Number(input.file_size) !== Number(run.evidence_size) || !/^(?:[0-9a-f]{96}|[0-9a-f]{64})$/i.test(input.integrity_hash_sha256 || '')) return { error:'evidence_stale_or_changed' };
 return input;
}
async function retryRun(org,id,actor) {
 if (!isUuid(id)) refuse(404,'Reassessment run not found');
 return transaction(async db => {
  const run = (await db.query('SELECT * FROM monitoring_reassessment_runs WHERE organization_id=$1 AND id=$2 FOR UPDATE', [org,id])).rows[0];
  if (!run) refuse(404,'Reassessment run not found');
  const expired = run.status === 'running' && new Date(run.lease_until).getTime() < Date.now();
  if (!['blocked','failed'].includes(run.status) && !expired) refuse(409,'Only blocked, failed or expired runs can be recovered');
  const input = await inputFor(db,run);
  if (input.error) refuse(409,'Run inputs were revoked or expired; collect new evidence under an enabled current policy');
  await db.query(`UPDATE monitoring_reassessment_runs SET status='queued',attempts=0,lease_token=NULL,lease_until=NULL,error_code=NULL,updated_at=NOW() WHERE organization_id=$1 AND id=$2`, [org,id]);
  const job = (await db.query(`INSERT INTO platform_jobs(organization_id,job_type,payload,max_attempts) VALUES($1,'monitoring_reassessment',$2::jsonb,3) RETURNING id`, [org,JSON.stringify({ runId:id })])).rows[0];
  await db.query('UPDATE monitoring_reassessment_runs SET job_id=$3 WHERE organization_id=$1 AND id=$2', [org,id,job.id]);
  await event(db,run,'recovered',{ actor_id:actor });
  await audit(db,org,actor,'monitoring_run_recovered',id);
  return { id,status:'queued' };
 });
}
module.exports = { MonitoringError,refuse,isUuid,transaction,audit,event,authorAllowed,listPolicies,savePolicy,listRuns,runHistory,inputFor,retryRun };
