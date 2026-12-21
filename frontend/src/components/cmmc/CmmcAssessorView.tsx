'use client';
import {useCallback,useEffect,useState} from 'react';
import {isAxiosError} from 'axios';
import DashboardLayout from '@/components/DashboardLayout';
import {useAuth} from '@/contexts/AuthContext';
import {hasPermission} from '@/lib/access';
import {cmmcLifecycleAPI,type LifecycleState} from '@/lib/cmmcAssessmentsApi';
import CmmcLifecyclePanel from './CmmcLifecyclePanel';
export default function CmmcAssessorView({id}:{id:string}) {
  const {user}=useAuth(),[state,setState]=useState<LifecycleState|null>(null),[error,setError]=useState('');
  const allowed=hasPermission(user,'cmmc.assessor.read');
  const fail=(reason:unknown)=>setError(isAxiosError<{error?:string}>(reason)?reason.response?.data?.error||'Assessor package is unavailable':'Assessor package is unavailable');
  const load=useCallback(async()=>{setError('');setState((await cmmcLifecycleAPI.assessor(id)).data.data);},[id]);
  useEffect(()=>{if(allowed)void load().catch(fail);},[allowed,load]);
  async function download(exportId:string){try{const response=await cmmcLifecycleAPI.assessorDownload(id,exportId);const href=URL.createObjectURL(response.data);const link=document.createElement('a');link.href=href;link.download='cmmc-assessor-package.zip';link.click();URL.revokeObjectURL(href);}catch(reason){fail(reason);}}
  return <DashboardLayout><main className="mx-auto max-w-6xl space-y-4 p-4"><h1 className="text-2xl font-semibold">Scoped CMMC assessor review</h1><p>This view is restricted to the assigned package scope. It does not establish assessor accreditation, confer certification authority or submit results to SPRS.</p>{!allowed&&<p role="alert">The scoped CMMC assessor permission is required.</p>}{error&&<p role="alert" className="text-red-700">{error}</p>}{state?.assessment&&<><h2 className="text-xl">{state.package.name}</h2><p className="whitespace-pre-wrap break-words">{state.assessment.scope?.boundary_text}</p><p>{state.assessment.coverage.total} source-mapped objectives. Scope changes, grant revocation or expiry remove access.</p><details><summary>Objective determinations and evidence references</summary><ul className="space-y-2">{state.assessment.catalog.map(row=>{const response=state.assessment?.responses.find(item=>item.objective_id===row.id);return <li key={row.id} className="rounded border p-2"><strong>{row.objective_label}: {response?.determination.replaceAll('_',' ')||'not assessed'}</strong><p>{row.objective_text}</p><p>{response?.implementation_statement}</p><p>Evidence: {response?.evidence.map(file=>file.file_name).join(', ')||'none'}</p></li>;})}</ul></details><section className="space-y-2"><h2 className="text-xl font-semibold">Authorized evidence packages</h2>{state.exports?.map(row=><div key={row.id}><button className="rounded border px-3 py-2" onClick={()=>void download(row.id)}>Download assessor evidence ZIP — {new Date(row.created_at).toLocaleString()}</button><p className="break-all text-xs">Manifest SHA-384: {row.manifest_sha384}</p></div>)}</section><CmmcLifecyclePanel key={id} assessor state={state.assessment} scores={state.scores||[]} onChanged={load} /></>}</main></DashboardLayout>;
}
