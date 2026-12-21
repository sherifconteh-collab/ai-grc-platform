'use client';
import { useCallback,useEffect,useState } from 'react';
import { monitoringPoliciesAPI,type MonitoringRule,type MonitoringPolicy,type MonitoringRun,type MonitoringAttempt } from '@/lib/monitoringPoliciesApi';
import { useAuth } from '@/contexts/AuthContext';
import { hasPermission } from '@/lib/access';
const button='rounded border border-gray-400 px-3 py-2 text-sm disabled:opacity-50';
function errorMessage(reason:unknown):string {
 const candidate=reason as { response?:{ data?:{ error?:string } } };
 return candidate?.response?.data?.error || 'Monitoring operation failed. Reload and try again.';
}
function PolicyEditor({ rule,policy,onSave,busy }:{ rule:MonitoringRule; policy?:MonitoringPolicy; onSave:(controls:string[],hours:number,enabled:boolean)=>Promise<void>; busy:boolean }) {
 const [controls,setControls]=useState(policy?.control_ids || []);
 const [hours,setHours]=useState(policy?.max_age_hours || 168);
 const [enabled,setEnabled]=useState(policy?.enabled || false);
 return <form className="space-y-3 rounded border p-3" onSubmit={event=>{event.preventDefault();void onSave(controls,hours,enabled);}}>
  <p className="font-semibold">{rule.name}{!rule.enabled && ' — collection disabled'}</p>
  <fieldset><legend>Controls to reassess (choose 1–25)</legend><div className="max-h-48 overflow-auto">{rule.controls.map(control=><label key={control.id} className="flex items-start gap-2 py-1 text-sm"><input type="checkbox" checked={controls.includes(control.id)} onChange={event=>setControls(previous=>event.target.checked?[...previous,control.id]:previous.filter(id=>id!==control.id))}/><span>{control.code}: {control.title}</span></label>)}</div></fieldset>
  <label className="block">Maximum evidence age in hours<input type="number" min={1} max={720} required value={hours} onChange={event=>setHours(Number(event.target.value))} className="ml-2 w-24 rounded border p-1"/></label>
  <label className="flex gap-2"><input type="checkbox" checked={enabled} onChange={event=>setEnabled(event.target.checked)}/>Enable automatic reassessment suggestions</label>
  <p className="text-sm text-gray-600">Opting in sends the collected evidence name and description to your configured organization AI provider. Evidence text is untrusted input. A person must review every status change. Saving a policy cancels work under its previous version; only future successful collections trigger new work.</p>
  <button className={button} disabled={busy || controls.length<1 || controls.length>25}>Save reassessment policy</button>
 </form>;
}
export default function MonitoringPolicies() {
 const { user }=useAuth();
 const canManage=hasPermission(user,'implementations.write') && hasPermission(user,'ai.use');
 const canRead=hasPermission(user,'implementations.read') && hasPermission(user,'evidence.read');
 const [rules,setRules]=useState<MonitoringRule[]>([]),[policies,setPolicies]=useState<MonitoringPolicy[]>([]),[runs,setRuns]=useState<MonitoringRun[]>([]);
 const [selected,setSelected]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[history,setHistory]=useState<{ id:string; items:MonitoringAttempt[] }|null>(null);
 const [hasMore,setHasMore]=useState(false);
 const load=useCallback(async()=>{
  if (!canRead) return;
  try {const [r,p,h]=await Promise.all([monitoringPoliciesAPI.rules(),monitoringPoliciesAPI.policies(),monitoringPoliciesAPI.runs()]);setRules(r.data.data);setPolicies(p.data.data);setRuns(h.data.data);setHasMore(h.data.data.length===50);}
  catch(reason){setError(errorMessage(reason));}
 },[canRead]);
 useEffect(()=>{void load();},[load]);
 async function act(task:()=>Promise<unknown>,reload=true){setBusy(true);setError('');try{await task();if(reload)await load();}catch(reason){setError(errorMessage(reason));}finally{setBusy(false);}}
 const rule=rules.find(row=>row.id===selected),policy=policies.find(row=>row.rule_id===selected);
 if (!canRead) return <p>Monitoring history requires implementation and evidence read permissions.</p>;
 return <section className="mb-6 space-y-4 rounded border bg-white p-4" aria-label="Monitoring reassessment policies">
  <h2 className="text-xl font-semibold">Monitoring reassessment policies</h2>
  <p className="text-sm">Successful evidence collection can queue fresh, scoped AI suggestions when you explicitly enable a policy. Missing provider configuration and failures appear below; status changes require human approval.</p>
  {error && <p role="alert" className="text-red-700">{error}</p>}
  <div className="flex flex-wrap gap-2"><button className={button} disabled={busy} onClick={()=>void load()}>Reload monitoring history</button>{canManage && <button className={button} disabled={busy} onClick={()=>void act(()=>monitoringPoliciesAPI.process())}>Process queued reassessments</button>}</div>
  {canManage && <><label className="block">Evidence collection rule<select value={selected} onChange={event=>setSelected(event.target.value)} className="mt-1 block w-full min-w-0 rounded border p-2"><option value="">Choose a mapped collection rule</option>{rules.map(row=><option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
   {rule && <PolicyEditor key={`${rule.id}:${policy?.version || 0}`} rule={rule} policy={policy} busy={busy} onSave={(controls,hours,enabled)=>act(()=>monitoringPoliciesAPI.save({rule_id:rule.id,control_ids:controls,max_age_hours:hours,enabled,expected_version:policy?.version || 0}))}/>}</>}
  <ul className="space-y-2">{policies.map(row=><li key={row.id} className="text-sm">{row.rule_name} · policy v{row.version} · {row.enabled?'enabled':'disabled'} · {row.control_ids.length} controls · {row.max_age_hours} hours</li>)}</ul>
  <h3 className="font-semibold">Reassessment runs</h3>{runs.length===0 && <p>No reassessment events recorded. Only successful collections after opt-in create runs.</p>}
  <ul className="space-y-3">{runs.map(run=><li key={run.id} className="space-y-1 break-words rounded border p-3 text-sm">
   <p className="font-semibold">{run.control_code} — {run.status.replaceAll('_',' ')}</p><p>Evidence: {run.file_name} · collected {new Date(run.evidence_created_at).toLocaleString()}</p>
   <p>Policy v{run.policy_version} · attempts {run.attempts} · provider {run.provider || 'not used'}{run.model && ` / ${run.model}`}</p>{run.error_code && <p>Reason: {run.error_code.replaceAll('_',' ')}</p>}
   <details><summary>Evidence identity</summary><p className="break-all">{run.evidence_id}<br/>Digest (SHA-384): {run.evidence_digest || 'missing'}</p></details>
   <button className={button} disabled={busy} onClick={()=>void act(async()=>{const result=await monitoringPoliciesAPI.history(run.id);setHistory({id:run.id,items:result.data.data});})}>Show attempt history</button>{canManage && (['blocked','failed'].includes(run.status) || (run.status==='running' && !!run.lease_until && Date.parse(run.lease_until)<Date.now())) && <button className={button} disabled={busy} onClick={()=>void act(()=>monitoringPoliciesAPI.retry(run.id))}>Retry reassessment</button>}
   {history?.id===run.id && <ul>{history.items.map((item,index)=><li key={index}>{new Date(item.created_at).toLocaleString()} — {item.event.replaceAll('_',' ')} {typeof item.details.error_code==='string' && item.details.error_code.replaceAll('_',' ')}</li>)}</ul>}
  </li>)}</ul>
  {hasMore && <button className={button} disabled={busy} onClick={()=>void act(async()=>{const result=await monitoringPoliciesAPI.runs(runs.at(-1)?.id);setRuns(previous=>[...previous,...result.data.data]);setHasMore(result.data.data.length===50);},false)}>Load older reassessment runs</button>}
 </section>;
}
