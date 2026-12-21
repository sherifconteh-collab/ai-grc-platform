'use strict';
const crypto=require('crypto');
const fs=require('fs');
const path=require('path');
const JSZip=require('jszip');
const m=require('../../src/services/cmmcOscalExport');
const {archive}=require('../../src/services/cmmcAssessmentExport');
const id=()=>crypto.randomUUID();
function fixture() {
  const actor=id(),reviewer=id(),first=id(),second=id(),scope=id(),packageId=id();
  return {id:id(),created_by:actor,created_at:'2026-10-30T12:00:00.000Z',scope_version_id:scope,assessment_revision:2,sha384:'a'.repeat(96),
    result:{ruleSet:{code:'synthetic-rule',version:'test',citation:'Synthetic test only'}},input_snapshot:{
      package:{id:packageId,name:'Original synthetic CMMC fixture',level:'level_2'},scope:{id:scope,boundary_text:'Original synthetic system boundary',assets:[],providers:[]},rules:{code:'synthetic-rule'},coverage:{},
      catalog:[{id:first,practice_id:'AC.L2-3.1.1',objective_label:'3.1.1[a]',objective_text:'Synthetic objective A',source_version:'test'},
        {id:second,practice_id:'AC.L2-3.1.1',objective_label:'3.1.1[b]',objective_text:'Synthetic objective B',source_version:'test'}],
      responses:[{id:id(),objective_id:first,determination:'met',implementation_statement:'Original synthetic statement A',methods:['examine'],responder_id:actor,reviewer_id:reviewer,version:1,evidence:[]},
        {id:id(),objective_id:second,determination:'not_met',implementation_statement:'Original synthetic statement B',methods:['test'],responder_id:actor,reviewer_id:reviewer,version:1,evidence:[]}]}};
}
const notice='Synthetic preparation data only; not certification.';
const data=()=>({version:'cmmc-assessor-data.v1',captured_at:'2026-10-30T13:00:00.000Z',audit:[],provider_claims:[],poams:[],notice});
test('all generated OSCAL models validate against unchanged official release bytes',()=>{
  const s=fixture(),d=data();d.poams=[{id:id(),title:'Synthetic corrective action',description:'Original synthetic gap',remediation_plan:'Review and remediate',status:'in_progress',priority:'low',due_date:'2026-11-05',milestones:[{id:id(),description:'Synthetic milestone',status:'pending',target_date:'2026-11-01'}]}];
  const docs=m.buildDocuments(s,d,notice);
  expect(Object.keys(docs)).toHaveLength(5);
  for(const doc of Object.values(docs))expect(m.validate(doc)).toBe(true);
  const provenance=m.provenance;
  const raw=fs.readFileSync(path.join(__dirname,'../../src/config/oscal/v1.1.2/oscal_complete_schema.json'));
  expect(crypto.createHash('sha384').update(raw).digest('hex')).toBe(provenance.files['oscal_complete_schema.json']);
  expect(provenance.source_commit).toBe('4f02dac6f698efda387cc5f55bc99581eaf494b6');
});
test('official schema rejects malformed required structure, invalid UUID and unknown fields',()=>{
  const docs=m.buildDocuments(fixture(),data(),notice),ssp=docs['ssp/oscal-ssp.json'];
  const missing=structuredClone(ssp);delete missing['system-security-plan']['system-characteristics'];
  expect(()=>m.validate(missing)).toThrow('official NIST schema');
  const invalid=structuredClone(ssp);invalid['system-security-plan'].uuid='not-a-uuid';
  expect(()=>m.validate(invalid)).toThrow('official NIST schema');
  const unknown=structuredClone(ssp);unknown['system-security-plan'].certified=true;
  expect(()=>m.validate(unknown)).toThrow('official NIST schema');
});
test('not-assessed and not-applicable are not fabricated binary assessment findings',()=>{
  const s=fixture();s.input_snapshot.responses[0].determination='not_assessed';s.input_snapshot.responses[1].determination='not_applicable';
  const ar=m.buildDocuments(s,data(),notice)['assessment/oscal-assessment-results.json']['assessment-results'];
  expect(ar.results[0].findings).toBeUndefined();
  expect(ar.results[0].description).toContain('not-applicable/not-assessed');
});
test('a real empty POAM remains empty instead of inventing a schema-filling action',()=>{
  const docs=m.buildDocuments(fixture(),data(),notice);expect(docs['poam/oscal-poam.json']).toBeUndefined();
  const d=data();d.poams=[{id:id(),title:'Actual synthetic action',status:'open',priority:'low'}];
  const poam=m.buildDocuments(fixture(),d,notice)['poam/oscal-poam.json'];poam['plan-of-action-and-milestones']['poam-items']=[];
  expect(()=>m.validate(poam)).toThrow('official NIST schema');
});
test('assessment catalog objective references resolve inside the same archive',()=>{
  const docs=m.buildDocuments(fixture(),data(),notice),catalog=docs['assessment/catalog.json'].catalog;
  const ids=new Set(catalog.controls.flatMap(control=>control.parts.map(part=>part.id)));
  const ssp=docs['ssp/oscal-ssp.json']['system-security-plan'];
  for(const requirement of ssp['control-implementation']['implemented-requirements'])for(const statement of requirement.statements)expect(ids.has(statement['statement-id'])).toBe(true);
  const ar=docs['assessment/oscal-assessment-results.json']['assessment-results'];
  for(const finding of ar.results[0].findings)expect(ids.has(finding.target['target-id'])).toBe(true);
  expect(docs['assessment/oscal-assessment-plan.json']['assessment-plan']['import-ssp'].href).toBe('../ssp/oscal-ssp.json');
});
test('new assessor archive is deterministic and carries source scope/matrix/POAM status and validated OSCAL',async()=>{
  const s=fixture(),d=data(),input={history:[],lifecycle:[],notice,assessor:d};
  const one=await archive(s,input,[]),two=await archive(s,input,[]);expect(one.bytes.equals(two.bytes)).toBe(true);
  const zip=await JSZip.loadAsync(one.bytes),manifest=JSON.parse(await zip.file('manifest.json').async('string'));
  expect(manifest.format).toBe('cmmc-assessor.v2');
  expect(JSON.parse(await zip.file('poam/status.json').async('string')).linked_actions).toBe(0);
  expect((await zip.file('responsibility/matrix.pdf').async('nodebuffer')).subarray(0,4).toString()).toBe('%PDF');
  expect(zip.file('scope/assets.csv')).not.toBeNull();
  for(const item of manifest.files){const bytes=await zip.file(item.path).async('nodebuffer');expect(crypto.createHash('sha384').update(bytes).digest('hex')).toBe(item.sha384);}
});
test('historical v1 archive does not change when newer response fields become available',async()=>{
  const s=fixture(),legacy={history:[],notice};
  const original=await archive(s,legacy,[]);
  s.input_snapshot.responses[0].responsibility='inherited';s.input_snapshot.responses[0].scope_provider_id=id();
  const repeated=await archive(s,legacy,[]);expect(repeated.bytes.equals(original.bytes)).toBe(true);
  const zip=await JSZip.loadAsync(repeated.bytes);expect(zip.file('ssp/oscal-ssp.json')).toBeNull();
  expect(JSON.parse(await zip.file('manifest.json').async('string')).format).toBe('cmmc-preparation.v1');
});

test('stable cross-document identities follow the RFC UUIDv5 namespace algorithm',()=>{
  expect(m.stableUuid('6ba7b810-9dad-11d1-80b4-00c04fd430c8','www.example.com')).toBe('2ed6657d-e927-568b-95e1-2665a8aea6a2');
});
