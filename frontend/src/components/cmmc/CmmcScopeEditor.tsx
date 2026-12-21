'use client';
import { useEffect,useState } from 'react';
import { type CmmcScopeAssetInput } from '@/lib/api';
import { cmmcAssessmentsAPI,type CmmcScope,type ScopeOptions,type ScopeProviderInput,type CmmcObjective,type ScopeDetails } from '@/lib/cmmcAssessmentsApi';
import ProviderScopeEditor from './ProviderScopeEditor';

const categories: { value: CmmcScopeAssetInput['category']; label: string }[] = [
  { value: 'cui_asset', label: 'FCI/CUI asset' },
  { value: 'security_protection_asset', label: 'Security protection asset' },
  { value: 'contractor_risk_managed_asset', label: 'Contractor risk managed asset' },
  { value: 'specialized_asset', label: 'Specialized asset' },
  { value: 'out_of_scope', label: 'Out of scope' },
];
const field = 'block w-full min-w-0 rounded border border-gray-400 p-2';
export default function CmmcScopeEditor({ scope, busy, onSave,packageId,catalog }: {
  scope: CmmcScope | null; busy: boolean;packageId:string;catalog:CmmcObjective[];
  onSave: (boundary: string, assets: CmmcScopeAssetInput[],providers:ScopeProviderInput[],details:ScopeDetails) => Promise<void>;
}) {
  const [boundary, setBoundary] = useState(scope?.boundary_text || '');
  const [assets, setAssets] = useState<CmmcScopeAssetInput[]>(scope?.assets.length ? scope.assets : [{ asset_name: '', category: 'cui_asset', in_scope: true, reason: '' }]);
  const describe=(row:unknown)=>typeof row==='string'?row:JSON.stringify(row);
  const [flows,setFlows]=useState((scope?.cui_data_flows||[]).map(describe).join('\n'));
  const [people,setPeople]=useState((scope?.personnel||[]).map(describe).join('\n'));
  const [facilities,setFacilities]=useState((scope?.facilities||[]).map(describe).join('\n'));
  const [changeReason,setChangeReason]=useState('');
  const entries=(text:string,previous:unknown[]=[])=>text.split('\n').map(line=>line.trim()).filter(Boolean).map(line=>previous.find(row=>describe(row)===line)??line);
  const [options,setOptions]=useState<ScopeOptions>({assets:[],vendors:[],products:[]});
  const [sourceError,setSourceError]=useState('');
  const [providers,setProviders]=useState<ScopeProviderInput[]>((scope?.providers||[]).map(p=>({provider_id:p.provider_id,provider_type:p.provider_type,in_scope:p.in_scope,reason:p.reason,authorization_reference:p.authorization_reference,inherited_practices:p.inherited_practices,shared_practices:p.shared_practices,customer_responsibilities:p.customer_responsibilities})));
  useEffect(()=>{let active=true;void cmmcAssessmentsAPI.scopeOptions(packageId).then(r=>{if(active)setOptions(r.data.data);}).catch(()=>{if(active)setSourceError('Scope source options are unavailable; check module permissions or retry.');});return()=>{active=false;};},[packageId]);
  const update = (index: number, patch: Partial<CmmcScopeAssetInput>) => setAssets(rows => rows.map((row, at) => at === index ? { ...row, ...patch } : row));
  return <form className="space-y-3" onSubmit={event => { event.preventDefault(); if([flows,people,facilities].some(value=>value.split('\n').filter(line=>line.trim()).length>200)){setSourceError('Each scope description list supports at most 200 entries.');return;} void onSave(boundary, assets,providers,{cui_data_flows:entries(flows,scope?.cui_data_flows),personnel:entries(people,scope?.personnel),facilities:entries(facilities,scope?.facilities),change_reason:changeReason}); }}>
    <p className="text-sm">Saving creates a new scope version. Earlier answers and reviews remain in history and must be reassessed for the new scope.</p>
    <label className="block">Assessment boundary<textarea aria-label="Assessment boundary" className={field} rows={3} maxLength={20000} required value={boundary} onChange={event => setBoundary(event.target.value)} disabled={busy} /></label>
    <label className="block">FCI/CUI data flows (one description per line)<textarea aria-label="Assessment data flows" className={field} rows={3} maxLength={100000} disabled={busy} value={flows} onChange={e=>setFlows(e.target.value)}/></label>
    <label className="block">People and roles (one description per line)<textarea aria-label="Assessment people and roles" className={field} rows={3} maxLength={100000} disabled={busy} value={people} onChange={e=>setPeople(e.target.value)}/></label>
    <label className="block">Facilities (one description per line)<textarea aria-label="Assessment facilities" className={field} rows={3} maxLength={100000} disabled={busy} value={facilities} onChange={e=>setFacilities(e.target.value)}/></label>
    <label className="block">Scope change reason<input aria-label="Scope change reason" className={field} value={changeReason} maxLength={2000} disabled={busy} onChange={e=>setChangeReason(e.target.value)}/></label>
    {sourceError && <p role="alert">{sourceError}</p>}
    {assets.map((asset, index) => <fieldset key={index} className="space-y-2 rounded border p-3">
      <legend>Scope asset {index + 1}</legend>
      <label className="block">Name<input aria-label={`Scope asset ${index + 1} name`} className={field} maxLength={255} required value={asset.asset_name} onChange={event => update(index, { asset_name: event.target.value })} disabled={busy} /></label>
      <label className="block">Linked CMDB asset<select aria-label={`Scope asset ${index + 1} CMDB source`} className={field} value={asset.asset_id||''} disabled={busy} onChange={event=>{const source=options.assets.find(a=>a.id===event.target.value);update(index,{asset_id:source?.id||null,...(source?{asset_name:source.name}:{})});}}><option value="">Manually recorded asset</option>{options.assets.map(source=><option key={source.id} value={source.id}>{source.name}</option>)}</select></label>
      <label className="block">Category<select aria-label={`Scope asset ${index + 1} category`} className={field} value={asset.category} onChange={event => update(index, { category: event.target.value as CmmcScopeAssetInput['category'] })} disabled={busy}>{categories.map(category => <option key={category.value} value={category.value}>{category.label}</option>)}</select></label>
      <label className="flex gap-2"><input type="checkbox" checked={asset.in_scope !== false} onChange={event => update(index, { in_scope: event.target.checked })} disabled={busy} />In scope</label>
      <label className="block">Scope rationale<input className={field} maxLength={1000} value={asset.reason || ''} onChange={event => update(index, { reason: event.target.value })} disabled={busy} /></label>
      <button type="button" className="rounded border px-3 py-1 disabled:opacity-50" disabled={busy} onClick={() => setAssets(rows => rows.filter((_, at) => at !== index))}>Remove asset {index + 1}</button>
    </fieldset>)}
    <ProviderScopeEditor providers={providers} onChange={setProviders} options={options} practices={[...new Set(catalog.map(o=>o.practice_id))]} busy={busy}/>
    <div className="flex flex-wrap gap-2">
      <button type="button" className="rounded border px-3 py-2 disabled:opacity-50" disabled={busy || assets.length >= 500} onClick={() => setAssets(rows => [...rows, { asset_name: '', category: 'cui_asset', in_scope: true, reason: '' }])}>Add scope asset</button>
      <button className="rounded bg-purple-700 px-3 py-2 text-white disabled:opacity-50" disabled={busy}>Save scope version</button>
    </div>
  </form>;
}
