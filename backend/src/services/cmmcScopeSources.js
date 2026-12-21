'use strict';
const { z } = require('zod');
const a = require('./cmmcAssessmentService');
const text = max => z.string().trim().max(max);
const providerSchema = z.strictObject({provider_id:z.uuid(),provider_type:z.enum(['vendor','cots']),in_scope:z.boolean().default(true),reason:text(1000).default(''),authorization_reference:text(1000).default(''),inherited_practices:z.array(text(100)).max(110).default([]),shared_practices:z.array(text(100)).max(110).default([]),customer_responsibilities:text(4000).default('')});
const permission = type => type==='vendor'?'tprm.read':'assets.read';
async function providersFor(db,org,scopeId) {
 const rows=(await db.query('SELECT id,provider_id,provider_type,snapshot FROM cmmc_scope_providers WHERE organization_id=$1 AND scope_version_id=$2 ORDER BY id LIMIT 101',[org,scopeId])).rows;
 if(rows.length>100)a.reject(422,'Provider scope exceeds supported bounds');
 return rows.map(row=>({...row.snapshot,id:row.id,provider_id:row.provider_id,provider_type:row.provider_type}));
}
async function prepare(db,req,pkg,assets,raw=[]) {
 const parsed=z.array(providerSchema).max(100).safeParse(raw);
 if(!parsed.success)a.reject(400,'Invalid scope providers');
 const providers=parsed.data, org=req.user.organization_id;
 if(new Set(providers.map(p=>p.provider_type+':'+p.provider_id)).size!==providers.length)a.reject(400,'Duplicate scope providers');
 const required=['assessments.write',...providers.map(p=>permission(p.provider_type)),...(assets.some(row=>row.asset_id)?['assets.read']:[])];
 if(required.length>1)await require('./cmmcLifecycleRecordsService').authorize(db,req,required);
 for(const asset of assets)if(asset.asset_id){
  if(!a.uuid(asset.asset_id))a.reject(400,'Invalid linked asset identity');
  const source=(await db.query('SELECT id,name FROM assets WHERE id=$1 AND organization_id=$2 FOR SHARE',[asset.asset_id,org])).rows[0];
  if(!source)a.reject(404,'Scoped asset is unavailable');
  asset.asset_name=source.name;
 }
 const catalog=providers.length?await a.loadCatalog(db,pkg.level):{objectives:[]},practices=new Set(catalog.objectives.map(row=>row.practice_id));
 const snapshots=[];
 for(const provider of providers){
  const listed=[...provider.inherited_practices,...provider.shared_practices];
  if(new Set(listed).size!==listed.length||listed.some(id=>!practices.has(id)))a.reject(400,'Provider practices must be distinct IDs in the selected CMMC level');
  if(listed.length&&(!provider.authorization_reference||!provider.customer_responsibilities))a.reject(400,'Provider responsibility needs an authorization reference and customer responsibilities');
  const source=provider.provider_type==='vendor'?(await db.query('SELECT id,vendor_name AS name,updated_at FROM tprm_vendors WHERE organization_id=$1 AND id=$2 FOR SHARE',[org,provider.provider_id])).rows[0]:(await db.query('SELECT id,product_name AS name,updated_at FROM cots_products WHERE organization_id=$1 AND id=$2 FOR SHARE',[org,provider.provider_id])).rows[0];
  if(!source)a.reject(404,'Scoped provider is unavailable');
  snapshots.push({...provider,name:source.name,source_sha384:a.sha384(source),responsibility:provider.shared_practices.length?'shared':provider.inherited_practices.length?'inherited':'organization'});
 }
 return snapshots;
}
async function validateResponse(db,org,pkg,response,req,checkPermission=true) {
 const responsibility=response.responsibility||'organization';
 if(!['organization','shared','inherited'].includes(responsibility))a.reject(400,'Invalid responsibility');
 if(responsibility==='organization'){
  if(response.scope_provider_id)a.reject(400,'Organization responsibility cannot reference a provider');
  return {responsibility,scope_provider_id:null};
 }
 if(!a.uuid(response.scope_provider_id))a.reject(400,'Shared or inherited responses require a scoped provider');
 const providers=await providersFor(db,org,pkg.current_scope_version_id),provider=providers.find(p=>p.id===response.scope_provider_id);
 const {objectives}=await a.loadCatalog(db,pkg.level),objective=objectives.find(o=>o.id===response.objective_id);
 if(!provider||!provider.in_scope||!provider[responsibility==='shared'?'shared_practices':'inherited_practices'].includes(objective?.practice_id))a.reject(409,'The scoped provider does not cover this objective responsibility');
 if(checkPermission)await require('./cmmcLifecycleRecordsService').authorize(db,req,['assessments.write','evidence.read',permission(provider.provider_type)]);
 return {responsibility,scope_provider_id:provider.id};
}
async function options(req) {
 return a.transaction(async db=>{
  await a.packageFor(db,req.user.organization_id,req.params.id);
  await require('./cmmcLifecycleRecordsService').authorize(db,req,['assessments.read']);
  const holds=name=>req.user.permissions.includes('*')||req.user.permissions.includes(name),org=req.user.organization_id;
  return {
   assets:holds('assets.read')?(await db.query('SELECT id,name FROM assets WHERE organization_id=$1 ORDER BY name,id LIMIT 200',[org])).rows:[],
   vendors:holds('tprm.read')?(await db.query('SELECT id,vendor_name AS name FROM tprm_vendors WHERE organization_id=$1 ORDER BY vendor_name,id LIMIT 200',[org])).rows:[],
   products:holds('assets.read')?(await db.query('SELECT id,product_name AS name FROM cots_products WHERE organization_id=$1 ORDER BY product_name,id LIMIT 200',[org])).rows:[]
  };
 },true);
}
module.exports={prepare,providersFor,validateResponse,options};
