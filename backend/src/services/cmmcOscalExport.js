'use strict';

const { createHash } = require('crypto');
const Ajv = require('ajv');
const addFormats = require('ajv-formats');
const schema = require('../config/oscal/v1.1.2/oscal_complete_schema.json');
const provenance = require('../config/oscal/v1.1.2/PROVENANCE.json');
const NS = 'https://controlweave.com/ns/cmmc/preparation';
const VERSION = '1.1.2';
let validateSchema;

// Stable document/object identities preserve byte-for-byte historical downloads.
function stableUuid(snapshotId, name) {
  // RFC 4122 v5 mandates SHA-1 for UUID namespace/name identity only. All
  // security/evidence digests remain SHA-384; this is not a signature/hash claim.
  const namespace=Buffer.from(snapshotId.replace(/-/g,''),'hex');
  const hex = createHash('sha1').update(namespace).update(name).digest('hex').slice(0,32).split('');
  hex[12]='5'; hex[16]=((parseInt(hex[16],16)&3)|8).toString(16);
  const text=hex.join(''); return `${text.slice(0,8)}-${text.slice(8,12)}-${text.slice(12,16)}-${text.slice(16,20)}-${text.slice(20)}`;
}
const prop = (name,value) => ({ name, ns:NS, value:String(value) });
const optional = (name, values) => values.length ? { [name]:values } : {};
function validate(document) {
  if (!validateSchema) {
    const ajv = new Ajv({ allErrors:true, strict:false });
    addFormats(ajv); validateSchema=ajv.compile(schema);
  }
  if (!validateSchema(document)) {
    const error=new Error('CMMC OSCAL document failed official NIST schema validation');
    error.code='CMMC_OSCAL_SCHEMA_INVALID';
    error.validationErrors=validateSchema.errors.map(row=>({path:row.instancePath,message:row.message}));
    throw error;
  }
  return true;
}

function metadata(snapshot, title, notice) {
  return { title, 'last-modified':new Date(snapshot.created_at).toISOString(), version:`scope-${snapshot.scope_version_id}-assessment-${snapshot.assessment_revision}`,
    'oscal-version':VERSION, props:[prop('score-snapshot-id',snapshot.id),prop('score-sha384',snapshot.sha384),prop('preparation-only','true')], remarks:notice };
}
const controlId = objective => objective.practice_id.toLowerCase();
const objectiveId = objective => `objective-${objective.id}`;
function catalogDocument(snapshot, notice) {
  const grouped = new Map();
  for (const objective of snapshot.input_snapshot.catalog) {
    if (!grouped.has(objective.practice_id)) grouped.set(objective.practice_id,[]);
    grouped.get(objective.practice_id).push(objective);
  }
  return { catalog:{ uuid:stableUuid(snapshot.id,'catalog'), metadata:metadata(snapshot,'Recorded CMMC objective catalog',notice),
    controls:[...grouped].map(([practice, objectives])=>({ id:practice.toLowerCase(),title:practice,
      parts:objectives.map(objective=>({id:objectiveId(objective),name:'assessment-objective',prose:objective.objective_text,
        props:[prop('objective-label',objective.objective_label),prop('source-version',objective.source_version || 'Recorded catalog snapshot')]})) })) } };
}

function sspDocument(snapshot, notice) {
  const input=snapshot.input_snapshot, scope=input.scope || {}, pkg=input.package;
  const component=stableUuid(snapshot.id,'system-component'), byPractice=new Map();
  for (const row of input.catalog) {
    if (!byPractice.has(row.practice_id)) byPractice.set(row.practice_id,[]);
    byPractice.get(row.practice_id).push(row);
  }
  const responses=new Map(input.responses.map(row=>[row.objective_id,row]));
  const actors=[...new Set([snapshot.created_by,...input.responses.flatMap(row=>[row.responder_id,row.reviewer_id])].filter(Boolean))].sort();
  return { 'system-security-plan':{ uuid:stableUuid(snapshot.id,'ssp'),metadata:metadata(snapshot,`Preparation SSP: ${pkg.name}`,notice),
    'import-profile':{href:'../assessment/catalog.json',remarks:'Exact recorded source catalog included in this archive; not a claim of an agency-approved profile.'},
    'system-characteristics':{
      'system-ids':[{id:pkg.id, 'identifier-type':`${NS}/package-id`}], 'system-name':pkg.name,
      description:scope.boundary_text || 'No boundary text was recorded.',
      'system-information':{'information-types':[{title:pkg.level==='level_1'?'Customer-declared FCI scope':'Customer-declared CMMC Level 2 scope',description:'Customer-recorded assessment scope; no FIPS categorization or controlled-data handling authorization is asserted.'}]},
      status:{state:'other',remarks:'Operational status is not established by this preparation export.'},
      'authorization-boundary':{description:scope.boundary_text || 'No boundary text was recorded.'}
    },
    'system-implementation':{users:actors.map(id=>({uuid:id,title:`Recorded assessment actor ${id}`})),
      components:[{uuid:component,type:'this-system',title:pkg.name,description:scope.boundary_text || 'Customer-recorded assessment system',status:{state:'other',remarks:'Operational status not evaluated.'}}]},
    'control-implementation':{description:'Recorded implementation statements. Inherited/shared claims do not automatically establish a MET determination.',
      'implemented-requirements':[...byPractice].map(([practice, objectives])=>({uuid:stableUuid(snapshot.id,`requirement:${practice}`),'control-id':practice.toLowerCase(),
        statements:objectives.map(objective=>{const response=responses.get(objective.id);return {'statement-id':objectiveId(objective),uuid:stableUuid(snapshot.id,`statement:${objective.id}`),
          props:[prop('determination',response?.determination || 'not_assessed')],
          'by-components':[{uuid:stableUuid(snapshot.id,`component-statement:${objective.id}`),'component-uuid':component,description:response?.implementation_statement || 'No implementation statement was recorded.'}]};})}))}
  }};
}

function selections(snapshot, recordedOnly=false) {
  const responses=new Map(snapshot.input_snapshot.responses.map(row=>[row.objective_id,row]));
  const objectives=snapshot.input_snapshot.catalog.filter(row=>!recordedOnly || ['met','not_met','not_applicable'].includes(responses.get(row.id)?.determination));
  return {'control-selections':[{description:recordedOnly?'Only practices with a recorded objective determination; unassessed objectives are not represented as completed assessments.':'Recorded assessment scope.',
    ...optional('include-controls',[...new Set(objectives.map(controlId))].map(id=>({'control-id':id})))}],
    ...optional('control-objective-selections',objectives.length?[{'include-objectives':objectives.map(row=>({'objective-id':objectiveId(row)}))}]:[])};
}
function assessmentPlan(snapshot, notice) {
  return {'assessment-plan':{uuid:stableUuid(snapshot.id,'assessment-plan'),metadata:metadata(snapshot,'Recorded assessment scope and methods',notice),
    'import-ssp':{href:'../ssp/oscal-ssp.json',remarks:'Export reconstruction of recorded scope, not an assertion that a separate assessor approved a formal plan.'},'reviewed-controls':selections(snapshot)}};
}
function assessmentResults(snapshot, notice) {
  const input=snapshot.input_snapshot, responses=new Map(input.responses.map(row=>[row.objective_id,row]));
  const findings=[],observations=[];
  for (const objective of input.catalog) {
    const response=responses.get(objective.id);
    if (!response) continue;
    const observationId=stableUuid(snapshot.id,`observation:${objective.id}`);
    if (response.methods?.length) observations.push({uuid:observationId,description:response.implementation_statement || 'No implementation narrative recorded.',
      methods:response.methods.map(method=>method.toUpperCase()),collected:new Date(snapshot.created_at).toISOString(),
      props:[prop('objective-id',objectiveId(objective)),prop('recorded-determination',response.determination)],
      ...optional('relevant-evidence',(response.evidence || []).map(file=>({href:`../evidence/${file.id}.bin`,description:`Recorded evidence ${file.id}; integrity hashes in evidence/index.json.`})))});
    // OSCAL finding status is binary. Do not turn not-assessed or not-applicable
    // into a fabricated successful or unsuccessful assessment finding.
    if (!['met','not_met'].includes(response.determination)) continue;
    findings.push({uuid:stableUuid(snapshot.id,`finding:${objective.id}`),title:`${objective.practice_id} ${objective.objective_label}`,
      description:response.implementation_statement || 'No implementation narrative recorded.',
      props:[prop('recorded-determination',response.determination),prop('response-version',response.version)],
      target:{type:'objective-id','target-id':objectiveId(objective),status:{state:response.determination==='met'?'satisfied':'not-satisfied',reason:response.determination==='met'?'pass':'fail'}},
      ...(response.methods?.length?{'related-observations':[{'observation-uuid':observationId}]}:{})});
  }
  return {'assessment-results':{uuid:stableUuid(snapshot.id,'assessment-results'),metadata:metadata(snapshot,'Recorded CMMC assessment results',notice),
    'import-ap':{href:'oscal-assessment-plan.json'},results:[{uuid:stableUuid(snapshot.id,'result'),title:'Customer-recorded objective results',
      description:'Original determinations, including not-applicable/not-assessed, are preserved in objectives.json. Binary OSCAL findings are emitted only for actual MET/NOT MET responses; no certification determination is made.',
      start:new Date(snapshot.created_at).toISOString(),end:new Date(snapshot.created_at).toISOString(),'reviewed-controls':selections(snapshot,true),
      ...optional('observations',observations),...optional('findings',findings)}]}};
}
function poamDocument(snapshot, data, notice) {
  const rows=data.poams || [];
  if (!rows.length) return null;
  const risks=rows.map(row=>({uuid:stableUuid(snapshot.id,`risk:${row.id}`),title:row.title,
    description:row.description || row.title,statement:row.remediation_plan || 'No remediation plan was recorded.',
    status:row.status==='closed'?'closed':row.status==='in_progress'?'remediating':'open',
    props:[prop('poam-source-id',row.id),prop('source-status',row.status),...((row.milestones || []).map(m=>prop(`milestone-${m.id}`,JSON.stringify(m))))],
    ...(row.due_date?{deadline:`${String(row.due_date).slice(0,10)}T00:00:00Z`}:{})}));
  return {'plan-of-action-and-milestones':{uuid:stableUuid(snapshot.id,'poam'),metadata:metadata(snapshot,'Linked POA&M source records',notice),
    'import-ssp':{href:'../ssp/oscal-ssp.json'},risks,
    'poam-items':rows.map(row=>({uuid:row.id,title:row.title,description:row.description || row.title,
      props:[prop('source-status',row.status),prop('source-priority',row.priority)],'related-risks':[{'risk-uuid':stableUuid(snapshot.id,`risk:${row.id}`)}]}))}};
}
function buildDocuments(snapshot, data, notice) {
  const docs={
    'assessment/catalog.json':catalogDocument(snapshot,notice),
    'ssp/oscal-ssp.json':sspDocument(snapshot,notice),
    'assessment/oscal-assessment-plan.json':assessmentPlan(snapshot,notice),
    'assessment/oscal-assessment-results.json':assessmentResults(snapshot,notice)
  };
  const poam=poamDocument(snapshot,data,notice); if(poam) docs['poam/oscal-poam.json']=poam;
  for(const document of Object.values(docs)) validate(document);
  return docs;
}
module.exports={buildDocuments,validate,stableUuid,VERSION,provenance};
