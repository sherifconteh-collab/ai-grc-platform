'use strict';
const a=require('./cmmcAssessmentService');
async function requireSourcePermission(db,org,actor,name) {
  await require('./cmmcLifecycleRecordsService').authorize(db,{user:{id:actor,organization_id:org}},[name]);
}
async function capture(db,org,pkg,actor,lifecycle) {
  const ids=[...new Set(lifecycle.filter(row=>row.kind==='poam').map(row=>row.payload.poam_item_id))].sort();
  let poams=[];
  if(ids.length) {
    await requireSourcePermission(db,org,actor,'controls.read');
    poams=(await db.query(`SELECT id,title,description,status,priority,remediation_plan,due_date,closure_notes,
      closed_at,owner_id,created_at,updated_at FROM poam_items WHERE organization_id=$1 AND id=ANY($2::uuid[]) ORDER BY id FOR SHARE`,[org,ids])).rows;
    if(poams.length!==ids.length)a.reject(410,'Linked POAM source is no longer available');
    const milestones=(await db.query(`SELECT m.id,m.poam_item_id,m.description,m.target_date,m.status,m.completed_date,m.sort_order,m.created_at,m.updated_at
      FROM poam_milestones m JOIN poam_items p ON p.id=m.poam_item_id AND p.organization_id=m.organization_id
      WHERE m.organization_id=$1 AND m.poam_item_id=ANY($2::uuid[]) ORDER BY m.poam_item_id,m.sort_order,m.id LIMIT 5001`,[org,ids])).rows;
    if(milestones.length>5000)a.reject(422,'POAM milestones exceed assessor export limit');
    poams=poams.map(row=>({...row,milestones:milestones.filter(m=>m.poam_item_id===row.id)}));
  }
  const cutoff=(await db.query('SELECT clock_timestamp() AS captured_at')).rows[0].captured_at;
  const audit=(await db.query(`SELECT id,user_id,event_type,resource_type,resource_id,details,success,created_at
    FROM audit_logs WHERE organization_id=$1 AND resource_type='cmmc_package' AND resource_id=$2 AND created_at<=$3
    ORDER BY created_at,id LIMIT 5001`,[org,pkg.id,cutoff])).rows;
  if(audit.length>5000)a.reject(422,'Package audit history exceeds assessor export limit');
  const phases=(await db.query('SELECT id,from_phase,to_phase,action,notes,artifacts,performed_by,performed_at FROM cmmc_phase_history WHERE organization_id=$1 AND package_id=$2 ORDER BY performed_at,id LIMIT 5001',[org,pkg.id])).rows;
  if(phases.length>5000)a.reject(422,'Phase history exceeds assessor export limit');
  return {phases,version:'cmmc-assessor-data.v1',captured_at:cutoff,poams,audit,
    provider_claims:lifecycle.filter(row=>row.kind==='provider'),notice:'Source records are frozen at export creation. Recorded responsibility does not automatically establish MET or certify a provider.'};
}
function matrix(snapshot,data) {
  const input=snapshot.input_snapshot, responses=new Map(input.responses.map(row=>[row.objective_id,row]));
  const providers=new Map((input.scope?.providers || []).map(row=>[row.id,row]));
  return {notice:data.notice,scope_version_id:snapshot.scope_version_id,
    providers:[...providers.values()],recorded_claims:data.provider_claims,
    objectives:input.catalog.map(objective=>{const response=responses.get(objective.id), provider=providers.get(response?.scope_provider_id);return {
      objective_id:objective.id,practice_id:objective.practice_id,objective_label:objective.objective_label,
      determination:response?.determination || 'not_assessed',responsibility:response?.responsibility || 'organization',
      scope_provider_id:response?.scope_provider_id || null,provider_name:provider?.name || null,
      authorization_reference:provider?.authorization_reference || null,customer_responsibilities:provider?.customer_responsibilities || null
    };})};
}
module.exports={capture,matrix,requireSourcePermission};
