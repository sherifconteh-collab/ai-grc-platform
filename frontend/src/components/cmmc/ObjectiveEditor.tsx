'use client';
import { useEffect, useState } from 'react';
import { isAxiosError } from 'axios';
import { cmmcAssessmentsAPI, type CmmcObjective, type CmmcEvidence, type ObjectiveResponse, type ResponseInput, type Determination, type AssessmentMethod,type ScopeProvider } from '@/lib/cmmcAssessmentsApi';

const field = 'block w-full min-w-0 rounded border border-gray-400 p-2';
export default function ObjectiveEditor({ objective, response, actorId, busy, canEdit, canReview, onSave, onReview,providers=[] }: {
  providers?:ScopeProvider[];
  objective: CmmcObjective; response?: ObjectiveResponse; actorId: string;
  busy: boolean; canEdit: boolean; canReview: boolean;
  onSave: (input: ResponseInput) => Promise<void>; onReview: (id: string, notes: string) => Promise<void>;
}) {
  const [responsibility,setResponsibility]=useState<ObjectiveResponse['responsibility']>(response?.responsibility||'organization');
  const [providerId,setProviderId]=useState(response?.scope_provider_id||'');
  const [determination, setDetermination] = useState<Determination>(response?.determination || 'not_assessed');
  const [methods, setMethods] = useState<AssessmentMethod[]>(response?.methods || []);
  const [statement, setStatement] = useState(response?.implementation_statement || '');
  const [evidenceIds, setEvidenceIds] = useState<string[]>(response?.evidence.map(row => row.id) || []);
  const [search, setSearch] = useState('');
  const [offset, setOffset] = useState(0);
  const [files, setFiles] = useState<CmmcEvidence[]>([]);
  const [evidenceError, setEvidenceError] = useState('');
  const [notes, setNotes] = useState('');
  useEffect(() => {
    let active = true;
    cmmcAssessmentsAPI.evidence(search, offset).then(result => { if (active) { setFiles(result.data.data); setEvidenceError(''); } }).catch(error => { if (active) setEvidenceError(isAxiosError(error) ? 'Evidence could not be loaded. Check your access and retry.' : 'Evidence is unavailable.'); });
    return () => { active = false; };
  }, [search, offset]);
  const options = [...new Map([...(response?.evidence || []), ...files].map(row => [row.id, row])).values()];
  return <section className="min-w-0 space-y-4 rounded border bg-white p-4" aria-labelledby="objective-title">
    <h3 id="objective-title" className="font-semibold">{objective.practice_id} · {objective.objective_label}</h3>
    <p>{objective.objective_text}</p>
    <p className="text-sm">{response?.reviewer_id ? `Reviewed version ${response.reviewed_version}. Editing requires a new independent review.` : 'Current response has not been independently reviewed.'}</p>
    <form className="space-y-3" onSubmit={event => { event.preventDefault(); void onSave({ objective_id: objective.id, determination, methods, implementation_statement: statement, evidence_ids: evidenceIds,responsibility,scope_provider_id:responsibility==='organization'?null:providerId }); }}>
      <label className="block">Objective responsibility<select aria-label="Objective responsibility" className={field} value={responsibility} disabled={!canEdit||busy} onChange={e=>{setResponsibility(e.target.value as ObjectiveResponse['responsibility']);setProviderId('');}}><option value="organization">Organization</option><option value="shared">Shared with provider</option><option value="inherited">Inherited from provider</option></select></label>
      {responsibility!=='organization'&&<label className="block">Scoped provider<select aria-label="Objective scoped provider" className={field} value={providerId} disabled={!canEdit||busy} onChange={e=>setProviderId(e.target.value)}><option value="">Select a provider covering this practice</option>{providers.filter(p=>p.in_scope&&p[responsibility==='shared'?'shared_practices':'inherited_practices'].includes(objective.practice_id)).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
      <label className="block">Determination<select aria-label="Objective determination" className={field} value={determination} onChange={event => setDetermination(event.target.value as Determination)} disabled={!canEdit || busy}>
        <option value="not_assessed">Not assessed</option><option value="met">Met</option><option value="not_met">Not met</option><option value="not_applicable">Not applicable</option>
      </select></label>
      <fieldset><legend>Assessment methods</legend><div className="flex flex-wrap gap-4">{(['examine','interview','test'] as const).map(method => <label key={method} className="flex items-center gap-2"><input type="checkbox" checked={methods.includes(method)} onChange={event => setMethods(current => event.target.checked ? [...current, method] : current.filter(value => value !== method))} disabled={!canEdit || busy} />{method}</label>)}</div></fieldset>
      <label className="block">Implementation statement or rationale<textarea aria-label="Implementation statement or rationale" className={field} rows={5} maxLength={12000} value={statement} onChange={event => setStatement(event.target.value)} disabled={!canEdit || busy} /></label>
      <fieldset className="space-y-2"><legend>Linked evidence (required for Met)</legend>
        <label className="block">Find evidence<input className={field} aria-label="Find assessment evidence" maxLength={200} value={search} onChange={event => { setSearch(event.target.value); setOffset(0); }} /></label>
        {evidenceError && <p role="alert">{evidenceError}</p>}
        <div className="max-h-56 space-y-1 overflow-y-auto">{options.map(file => <label key={file.id} className="flex items-start gap-2 break-words"><input type="checkbox" className="mt-1 shrink-0" checked={evidenceIds.includes(file.id)} onChange={event => setEvidenceIds(current => event.target.checked ? [...current, file.id] : current.filter(value => value !== file.id))} disabled={!canEdit || busy || (!evidenceIds.includes(file.id) && evidenceIds.length >= 50)} /><span>{file.file_name}{file.expired ? ' — expired' : ''}{file.changed ? ' — changed since response' : ''}</span></label>)}</div>
        {!options.length && !evidenceError && <p className="text-sm">No evidence matches this search. Upload evidence through Evidence Management first.</p>}
        <div className="flex gap-2"><button type="button" className="rounded border px-2 py-1 disabled:opacity-50" disabled={offset === 0} onClick={() => setOffset(value => Math.max(0, value - 20))}>Previous evidence</button><button type="button" className="rounded border px-2 py-1 disabled:opacity-50" disabled={files.length < 20} onClick={() => setOffset(value => value + 20)}>More evidence</button></div>
      </fieldset>
      {canEdit && <button className="rounded bg-purple-700 px-3 py-2 text-white disabled:opacity-50" disabled={busy || evidenceIds.length > 50}>Save objective response</button>}
    </form>
    {response?.review_notes && <p className="whitespace-pre-wrap text-sm">Review notes: {response.review_notes}</p>}
    {canReview && response && !response.reviewer_id && response.responder_id !== actorId && response.determination !== 'not_assessed' && <form className="space-y-2 border-t pt-3" onSubmit={event => { event.preventDefault(); void onReview(response.id, notes); }}>
      <label className="block">Independent review notes<textarea aria-label="Independent review notes" className={field} maxLength={4000} required value={notes} onChange={event => setNotes(event.target.value)} disabled={busy} /></label>
      <button className="rounded border border-purple-700 px-3 py-2 text-purple-900 disabled:opacity-50" disabled={busy}>Review current response</button>
    </form>}
    {response?.responder_id === actorId && <p className="text-sm">A different authorized person must review your response.</p>}
  </section>;
}
