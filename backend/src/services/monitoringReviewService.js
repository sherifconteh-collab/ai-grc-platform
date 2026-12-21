'use strict';
const policy = require('./monitoringPolicyService');
const poamGate = require('./poamGateService');
const crosswalk = require('./crosswalkCreditService');
const { transaction,refuse,isUuid,inputFor,event } = policy;
async function reviewSuggestion(org,id,actor,role,body,approve) {
 if (!isUuid(id)) refuse(404,'Pending control assessment not found');
 if (body?.notes !== undefined && (typeof body.notes !== 'string' || body.notes.length > 4000)) refuse(400,'Review notes must be at most 4000 characters');
 let notification=null;
 const result = await transaction(async db => {
  const row = (await db.query("SELECT * FROM pending_control_assessments WHERE organization_id=$1 AND id=$2 AND status='pending' FOR UPDATE", [org,id])).rows[0];
  if (!row) refuse(404,'Pending control assessment not found or already reviewed');
  if (body?.expected_updated_at && new Date(body.expected_updated_at).getTime() !== new Date(row.updated_at).getTime()) refuse(409,'Suggestion changed; reload before review');
  if (approve && row.ai_suggested_status === 'verified' && !['admin','auditor'].includes(role)) refuse(403,'Only auditors or admins can approve Verified status');
  if (row.monitoring_run_id) {
   if (!body?.expected_updated_at || !body?.notes?.trim()) refuse(400,'Current suggestion version and review notes are required');
   const run = (await db.query('SELECT * FROM monitoring_reassessment_runs WHERE organization_id=$1 AND id=$2', [org,row.monitoring_run_id])).rows[0];
   if (!run) refuse(409,'Reassessment provenance is unavailable');
   await db.query('SELECT id FROM monitoring_reassessment_policies WHERE organization_id=$1 AND id=$2 FOR SHARE', [org,run.policy_id]);
   if (approve) {
    const input = await inputFor(db,run);
    if (input.file_name !== row.provenance.evidence_name || input.description !== row.provenance.evidence_description) refuse(409,'Evidence summary changed after assessment; reject and reassess');
    if (input.error) refuse(409,'Policy, author permission or evidence is no longer current; reject and collect new evidence');
    if (input.current_status !== row.current_status) refuse(409,'Implementation status changed after assessment; reject and reassess');
   }
   await event(db,run,approve ? 'human_approved' : 'human_rejected',{ actor_id:actor });
  }
  if (approve) {
   // Insert ensures the absent-row case is locked too; rollback on stale input.
   await db.query("INSERT INTO control_implementations(organization_id,control_id,status) VALUES($1,$2,'not_started') ON CONFLICT(control_id,organization_id) DO NOTHING", [org,row.control_id]);
   const current = (await db.query('SELECT status FROM control_implementations WHERE organization_id=$1 AND control_id=$2 FOR UPDATE', [org,row.control_id])).rows[0];
   if (current.status !== row.current_status) refuse(409,'Implementation status changed after assessment; reload and reassess');
   const claimsCompliance = poamGate.isComplianceTransition(current.status,row.ai_suggested_status);
   if (claimsCompliance && (typeof body?.poam_justification !== 'string' || !body.poam_justification.trim() || body.poam_justification.length > 8000)) {
    const rejection=new policy.MonitoringError(400,poamGate.justificationRequiredResponse().error);rejection.requiresPoam=true;throw rejection;
   }
   await db.query("UPDATE control_implementations SET status=$3::varchar,updated_at=NOW(),implementation_date=CASE WHEN $3='implemented' THEN CURRENT_DATE ELSE implementation_date END WHERE organization_id=$1 AND control_id=$2", [org,row.control_id,row.ai_suggested_status]);
   if (claimsCompliance) {
    const poamItem=await poamGate.recordComplianceTransition(db,{orgId:org,userId:actor,controlId:row.control_id,previousStatus:current.status,newStatus:row.ai_suggested_status,justification:body.poam_justification.trim()});
    notification={orgId:org,userId:actor,controlId:row.control_id,previousStatus:current.status,newStatus:row.ai_suggested_status,poamItem};
   }
   const wasCrediting=crosswalk.CREDITING_STATUSES.includes(current.status),isCrediting=crosswalk.CREDITING_STATUSES.includes(row.ai_suggested_status);
   if(wasCrediting && !isCrediting) await crosswalk.withdrawCredits(db,{organizationId:org,sourceControlId:row.control_id});
   // Forward crediting on approval waits for the crosswalk refactor that
   // extracts applyCreditsForSource from routes/controls.js; withdrawal works today.

  }
  await db.query(`UPDATE pending_control_assessments SET status=$3,reviewed_by=$4,reviewed_at=NOW(),review_notes=$5,updated_at=NOW() WHERE organization_id=$1 AND id=$2`, [org,id,approve ? 'approved' : 'rejected',actor,body?.notes || null]);
  await db.query(`INSERT INTO audit_logs(organization_id,user_id,event_type,resource_type,resource_id,details,success) VALUES($1,$2,$3,'control',$4,$5::jsonb,true)`, [org,actor,approve ? 'control_status_changed' : 'control_assessment_rejected',row.control_id,JSON.stringify({ old_status:row.current_status,status:approve ? row.ai_suggested_status : row.current_status,source:row.monitoring_run_id ? 'monitoring_policy' : 'ai_suggested',monitoring_run_id:row.monitoring_run_id,pending_control_assessment_id:id })]);
  return { id,applied_status:approve ? row.ai_suggested_status : null };
 });
 if(notification) await poamGate.notifyComplianceTransition(notification);
 if(approve) require('./llmService').invalidateAICache(org);
 return result;
}
module.exports = { reviewSuggestion };
