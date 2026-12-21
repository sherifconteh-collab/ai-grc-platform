'use client';
import type { ScopeOptions,ScopeProviderInput } from '@/lib/cmmcAssessmentsApi';
const field='block w-full min-w-0 rounded border border-gray-400 p-2';
export default function ProviderScopeEditor({providers,onChange,options,practices,busy}:{providers:ScopeProviderInput[];onChange:(rows:ScopeProviderInput[])=>void;options:ScopeOptions;practices:string[];busy:boolean}) {
 const sources=[...options.vendors.map(p=>({...p,type:'vendor' as const})),...options.products.map(p=>({...p,type:'cots' as const}))];
 const update=(index:number,patch:Partial<ScopeProviderInput>)=>onChange(providers.map((row,at)=>at===index?{...row,...patch}:row));
 return <section aria-label="Scoped service providers" className="min-w-0 space-y-3">
  <h3 className="font-semibold">Provider responsibility</h3>
  <p className="text-sm">Select authorized vendor or COTS records and explicitly map practices. Assign shared/inherited responsibility per objective afterward; evidence and independent review remain required. Provider claims never automatically mark an objective Met.</p>
  {providers.map((provider,index)=><fieldset key={index} disabled={busy} className="min-w-0 space-y-2 rounded border p-3">
   <legend>Provider {index+1}</legend>
   <label>Provider record<select aria-label={`Provider ${index+1} record`} className={field} value={`${provider.provider_type}:${provider.provider_id}`} onChange={event=>{const selected=sources.find(s=>`${s.type}:${s.id}`===event.target.value);if(selected)update(index,{provider_id:selected.id,provider_type:selected.type});}}><option value={`${provider.provider_type}:${provider.provider_id}`}>{sources.find(s=>s.id===provider.provider_id&&s.type===provider.provider_type)?.name||'Select an authorized provider'}</option>{sources.filter(s=>s.id!==provider.provider_id||s.type!==provider.provider_type).map(s=><option key={`${s.type}:${s.id}`} value={`${s.type}:${s.id}`}>{s.name} ({s.type})</option>)}</select></label>
   <label className="flex gap-2"><input type="checkbox" checked={provider.in_scope} onChange={e=>update(index,{in_scope:e.target.checked})}/>In scope</label>
   <label>Scope reason<input className={field} value={provider.reason} maxLength={1000} onChange={e=>update(index,{reason:e.target.value})}/></label>
   <label>Authorization or attestation reference<input aria-label={`Provider ${index+1} authorization reference`} className={field} value={provider.authorization_reference} maxLength={1000} onChange={e=>update(index,{authorization_reference:e.target.value})}/></label>
   {(['inherited_practices','shared_practices'] as const).map(kind=><label key={kind}>{kind==='inherited_practices'?'Fully provided practices':'Shared practices'}<select multiple size={4} aria-label={`Provider ${index+1} ${kind==='inherited_practices'?'inherited':'shared'} practices`} className={field} value={provider[kind]} onChange={e=>update(index,{[kind]:Array.from(e.target.selectedOptions,option=>option.value)})}>{practices.map(practice=><option key={practice}>{practice}</option>)}</select></label>)}
   <label>Customer responsibilities<textarea aria-label={`Provider ${index+1} customer responsibilities`} className={field} rows={3} maxLength={4000} value={provider.customer_responsibilities} onChange={e=>update(index,{customer_responsibilities:e.target.value})}/></label>
   <button type="button" className="rounded border p-2" onClick={()=>onChange(providers.filter((_,at)=>at!==index))}>Remove provider {index+1}</button>
  </fieldset>)}
  <button type="button" className="rounded border p-2 disabled:opacity-50" disabled={busy||!sources.length||providers.length>=100} onClick={()=>{const source=sources[0];if(source)onChange([...providers,{provider_id:source.id,provider_type:source.type,in_scope:true,reason:'',authorization_reference:'',inherited_practices:[],shared_practices:[],customer_responsibilities:''}]);}}>Add scope provider</button>
  {!sources.length&&<p className="text-sm">Vendor/COTS module read permission and existing source records are required to add providers.</p>}
 </section>;
}
