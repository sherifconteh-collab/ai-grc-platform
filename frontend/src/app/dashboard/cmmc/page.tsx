'use client';

import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { isAxiosError } from 'axios';
import DashboardLayout from '@/components/DashboardLayout';
import CmmcScopeEditor from '@/components/cmmc/CmmcScopeEditor';
import EngagementLink from '@/components/cmmc/EngagementLink';
import CmmcLifecyclePanel from '@/components/cmmc/CmmcLifecyclePanel';
import CmmcAssessorView from '@/components/cmmc/CmmcAssessorView';
import ObjectiveEditor from '@/components/cmmc/ObjectiveEditor';
import { useAuth } from '@/contexts/AuthContext';
import { hasPermission } from '@/lib/access';
import { recordLinks } from '@/lib/deepLinks';
import { cmmcAssessmentsAPI, type CmmcPackage, type AssessmentState, type CmmcScore, type CmmcExport, type ResponseInput } from '@/lib/cmmcAssessmentsApi';

const button = 'rounded border border-gray-400 px-3 py-2 disabled:opacity-50';
function messageFor(error: unknown) {
  if (isAxiosError<{ error?: string; unmet?: string[] }>(error)) {
    return [typeof error.response?.data?.error === 'string' ? error.response.data.error : 'The operation could not be completed.', ...(error.response?.data?.unmet || [])].join(' ');
  }
  return 'The operation could not be completed. Reload and retry.';
}

function CmmcPreparation() {
  const { user } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const [packages, setPackages] = useState<CmmcPackage[]>([]);
  const [packagePage, setPackagePage] = useState(1);
  const [selected, setSelected] = useState(params.get('package') || '');
  const activePackage = useRef(selected);
  activePackage.current = selected;
  const [state, setState] = useState<AssessmentState | null>(null);
  const [scores, setScores] = useState<CmmcScore[]>([]);
  const [exports, setExports] = useState<CmmcExport[]>([]);
  const [name, setName] = useState('');
  const [level, setLevel] = useState<'level_1' | 'level_2'>('level_2');
  const [filter, setFilter] = useState('');
  const [objective, setObjective] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [history, setHistory] = useState<{ items: { id: string; event_type: string; created_at: string }[]; truncated: boolean } | null>(null);
  const canRead = hasPermission(user, 'assessments.read') && hasPermission(user, 'evidence.read');
  const canWrite = canRead && hasPermission(user, 'assessments.write');
  const canReview = canWrite && hasPermission(user, 'audit.write');

  useEffect(() => { const id = params.get('package'); if (id) setSelected(id); }, [params]);
  const load = useCallback(async (id: string) => {
    setLoading(true);
    try {
      const [assessment, savedScores, savedExports] = await Promise.all([cmmcAssessmentsAPI.get(id), cmmcAssessmentsAPI.scores(id), cmmcAssessmentsAPI.exports(id)]);
      if (activePackage.current !== id) return;
      setState(assessment.data.data); setScores(savedScores.data.data); setExports(savedExports.data.data); setHistory(null);
    } finally { if (activePackage.current === id) setLoading(false); }
  }, []);
  useEffect(() => {
    if (!canRead) return;
    let active = true;
    cmmcAssessmentsAPI.packages(packagePage).then(result => {
      if (!active) return;
      setPackages(result.data.data);
      if (!activePackage.current && result.data.data[0]) setSelected(result.data.data[0].id);
    }).catch(reason => { if (active) setError(messageFor(reason)); });
    return () => { active = false; };
  }, [canRead, packagePage]);
  useEffect(() => {
    setState(null); setScores([]); setExports([]); setError(''); setObjective('');
    if (selected && canRead) void load(selected).catch(reason => { if (activePackage.current === selected) setError(messageFor(reason)); });
  }, [selected, canRead, load]);

  async function mutate(task: () => Promise<unknown>, success: string) {
    setBusy(true); setError(''); setMessage('');
    try { await task(); if (selected) await load(selected); setMessage(success); }
    catch (reason) { setError(messageFor(reason)); }
    finally { setBusy(false); }
  }
  function context() {
    if (!state?.package.current_scope_version_id) throw new Error('Scope is required');
    return { expected_revision: state.package.assessment_revision, scope_version_id: state.package.current_scope_version_id };
  }
  async function createPackage() {
    await mutate(async () => {
      const result = await cmmcAssessmentsAPI.create(name, level);
      setName(''); setPackages(current => [result.data.data, ...current].slice(0,50));
      router.replace(recordLinks.cmmcPackage(result.data.data.id));
    }, 'Preparation package created for the selected level.');
  }
  async function linkEngagement(id: string | null) {
    if (!state) return;
    const packageId = selected;
    setBusy(true); setError(''); setMessage('');
    try {
      const result = await cmmcAssessmentsAPI.linkEngagement(packageId,id,state.package.assessment_revision);
      if (activePackage.current !== packageId) return;
      // Only package metadata changed. Preserve unsaved scope input and avoid
      // refetching the objective catalog, scores and exports after this action.
      setState(current => current ? { ...current, package: result.data.data } : current);
      setMessage('Audit engagement link saved.');
    } catch (reason) { if (activePackage.current === packageId) setError(messageFor(reason)); }
    finally { setBusy(false); }
  }
  async function download(row: CmmcExport) {
    setBusy(true); setError('');
    try {
      const result = await cmmcAssessmentsAPI.download(selected, row.id);
      const url = URL.createObjectURL(result.data);
      const link = document.createElement('a'); link.href = url; link.download = 'cmmc-preparation.zip'; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch (reason) {
      if (isAxiosError(reason) && reason.response?.data instanceof Blob) {
        try { const body: unknown = JSON.parse(await reason.response.data.text()); setError(typeof body === 'object' && body !== null && 'error' in body && typeof body.error === 'string' ? body.error : 'Export is unavailable.'); }
        catch { setError('Export is unavailable.'); }
      } else setError(messageFor(reason));
    } finally { setBusy(false); }
  }
  const matches = state?.catalog.filter(row => `${row.practice_id} ${row.objective_label} ${row.objective_text}`.toLowerCase().includes(filter.toLowerCase())) || [];
  const currentObjective = state?.catalog.find(row => row.id === objective) || matches[0];
  const response = state?.responses.find(row => row.objective_id === currentObjective?.id);
  const editable = canWrite && ['self_assess','remediate'].includes(state?.package.phase || '');
  const latestCurrentScore = scores.find(row => row.current);

  return <DashboardLayout><main className="mx-auto max-w-6xl space-y-5 p-3 sm:p-6">
    <h1 className="text-2xl font-semibold">CMMC assessment preparation</h1>
    <p>Source-mapped Level 1 (15 FAR requirements) and Level 2 preparation, objective assessment, independent review and provisional self-assessment. Level 1 uses FCI context and all-requirements-met determinations, without a numerical SPRS score or POA&M allowance. This workspace does not provide certification. Provider inheritance, POA&M closeout and recorded decision workflows have separate acceptance.</p>
    {!canRead ? <p role="alert">Assessment read and evidence read permissions are required.</p> : <>
      {error && <p role="alert" className="rounded border border-red-400 bg-red-50 p-3">{error}</p>}
      {message && <p role="status" className="rounded border border-green-400 bg-green-50 p-3">{message}</p>}
      <section className="space-y-3 rounded border bg-white p-4">
        <label className="block">Preparation package<select aria-label="Preparation package" className="block w-full min-w-0 rounded border p-2" value={selected} onChange={event => router.replace(recordLinks.cmmcPackage(event.target.value))} disabled={busy}>
          <option value="">Choose a package</option>
          {selected && !packages.some(row => row.id === selected) && <option value={selected}>{state?.package.name || 'Selected package'}</option>}
          {packages.map(row => <option value={row.id} key={row.id}>{row.name} ({row.level === 'level_2' ? 'Level 2' : 'Level 1'})</option>)}
        </select></label>
        <div className="flex flex-wrap gap-2"><button className={button} disabled={packagePage === 1 || busy} onClick={() => setPackagePage(page => page - 1)}>Previous packages</button><button className={button} disabled={packages.length < 50 || busy} onClick={() => setPackagePage(page => page + 1)}>More packages</button>{selected && <button className={button} disabled={busy || loading} onClick={() => void load(selected).catch(reason => setError(messageFor(reason)))}>Reload assessment</button>}</div>
        {canWrite && <form className="flex flex-col gap-2 sm:flex-row" onSubmit={event => { event.preventDefault(); void createPackage(); }}><label className="min-w-0 flex-1">New package name<input aria-label="New package name" className="block w-full min-w-0 rounded border p-2" value={name} maxLength={255} required onChange={event => setName(event.target.value)} disabled={busy} /></label><label>Assessment level<select className="block w-full rounded border p-2" aria-label="New package assessment level" value={level} onChange={event => setLevel(event.target.value === 'level_1' ? 'level_1' : 'level_2')} disabled={busy}><option value="level_1">Level 1 — FCI / 15 FAR requirements</option><option value="level_2">Level 2 — 110 NIST requirements</option></select></label><button className={button} disabled={busy}>Create preparation package</button></form>}
      </section>
      {loading && <p role="status">Loading assessment…</p>}
      {state && <>
        <section className="space-y-3 rounded border bg-white p-4">
          <h2 className="text-xl font-semibold">Scope and lifecycle</h2>
          <EngagementLink key={`${selected}-${state.package.engagement_id || ''}`} id={state.package.engagement_id} editable={canWrite && state.package.phase === 'prepare_scope'} busy={busy} onSave={linkEngagement} />
          <p>Phase: <strong>{state.package.phase.replaceAll('_',' ')}</strong>. Scope version: {state.scope?.version_number || 'not recorded'}.</p>
          <p>Remaining objectives: {state.coverage.incomplete} of {state.coverage.total}. Awaiting review: {state.coverage.unreviewed}. Evidence problems: {state.coverage.evidence_problems.length}.</p>
          {canWrite && ['prepare_scope','self_assess','remediate'].includes(state.package.phase) ? <details open={!state.scope}><summary className="cursor-pointer font-medium">Record or revise scope</summary><CmmcScopeEditor key={state.scope?.id || 'new'} scope={state.scope} busy={busy} packageId={selected} catalog={state.catalog} onSave={(boundary, assets,providers,details) => mutate(() => cmmcAssessmentsAPI.scope(selected, boundary, assets,providers,details), 'New scope version saved; reassess against this scope.')} /></details> : <p className="whitespace-pre-wrap">{state.scope?.boundary_text}</p>}
          {canWrite && state.package.phase === 'prepare_scope' && <button className={button} disabled={busy || !state.scope} onClick={() => void mutate(() => cmmcAssessmentsAPI.transition(selected, 'self_assess'), 'Self-assessment started.')}>Begin self-assessment</button>}
          {canWrite && state.package.phase === 'self_assess' && <button className={button} disabled={busy || !state.coverage.ready_for_remediation} onClick={() => void mutate(() => cmmcAssessmentsAPI.transition(selected, 'remediate'), 'Moved to remediation preparation.')}>Move to remediation</button>}
        </section>
        {state.scope && <section className="space-y-3">
          <h2 className="text-xl font-semibold">Assessment objectives</h2>
          <label className="block">Find an objective<input aria-label="Find an objective" className="block w-full rounded border p-2" value={filter} maxLength={200} onChange={event => { setFilter(event.target.value); setObjective(''); }} /></label>
          <label className="block">Objective<select aria-label="Assessment objective" className="block w-full min-w-0 rounded border p-2" value={currentObjective?.id || ''} onChange={event => setObjective(event.target.value)}>{matches.map(row => <option key={row.id} value={row.id}>{row.practice_id} · {row.objective_label}</option>)}</select></label>
          {currentObjective ? <ObjectiveEditor key={`${state.scope.id}-${currentObjective.id}-${response?.version || 0}-${response?.reviewer_id || ''}`} objective={currentObjective} response={response} providers={state.scope.providers||[]} actorId={user?.id || ''} busy={busy} canEdit={editable} canReview={editable && canReview} onSave={(input: ResponseInput) => mutate(() => cmmcAssessmentsAPI.save(selected, context(), input), 'Objective response saved. Independent review is required.')} onReview={(id, notes) => mutate(() => cmmcAssessmentsAPI.review(selected, id, context(), notes), 'Current response independently reviewed.')} /> : <p>No objectives match.</p>}
        </section>}
        <section className="space-y-3 rounded border bg-white p-4">
          <h2 className="text-xl font-semibold">Scoring and preparation export</h2>
          <p>A score can be provisional while objectives, review or evidence are incomplete. The assessor ZIP includes locally schema-validated OSCAL and recorded source evidence. It does not certify the organization or verify assessor accreditation.</p>
          <div className="flex flex-wrap gap-2">{canWrite && <button className={button} disabled={busy || !state.scope} onClick={() => void mutate(() => cmmcAssessmentsAPI.score(selected, context()), 'Immutable provisional score saved.')}>Save score snapshot</button>}{canWrite && <button className={button} disabled={busy || !latestCurrentScore} onClick={() => latestCurrentScore && void mutate(() => cmmcAssessmentsAPI.createExport(selected, context(), latestCurrentScore.id), 'Preparation ZIP created with pinned inputs and integrity hashes.')}>Create preparation ZIP</button>}</div>
          {scores.map(score => <div key={score.id} className="rounded border p-3"><p>Self-assessment score: <strong>{score.result.score === null ? (score.result.allMet ? 'All requirements met' : 'Requirements remain unmet') : `${score.result.score} / ${score.result.maxScore}`}</strong> — {score.current ? 'current inputs' : 'historical inputs'}; {score.result.complete ? 'determinations complete' : 'determinations incomplete'}. Independent review and evidence readiness are reported above.</p><p className="break-words text-xs">Rules: {score.result.ruleSet.version}. {score.result.ruleSet.citation}</p></div>)}
          {exports.map(row => <div key={row.id} className="space-y-1 rounded border p-3"><button className={button} disabled={busy} onClick={() => void download(row)}>Download preparation ZIP — {new Date(row.created_at).toLocaleString()}</button><p className="break-all text-xs">Manifest SHA-384: {row.manifest_sha384}</p></div>)}
        </section>
        <CmmcLifecyclePanel key={`${selected}:${state.package.current_scope_version_id}`} state={state} scores={scores} onChanged={()=>load(selected)} />
        <section className="rounded border bg-white p-4"><h2 className="text-xl font-semibold">Response history</h2><button className={button} disabled={busy} onClick={() => cmmcAssessmentsAPI.history(selected).then(result => setHistory(result.data.data)).catch(reason => setError(messageFor(reason)))}>Load response history</button>{history && <><p>{history.truncated ? 'Latest 100 events; older history remains stored. Preparation exports have documented size and history limits.' : `${history.items.length} recorded events.`}</p><ul>{history.items.map(row => <li key={row.id}>{new Date(row.created_at).toLocaleString()} — {row.event_type.replaceAll('_',' ')}</li>)}</ul></>}</section>
      </>}
    </>}
  </main></DashboardLayout>;
}

function CmmcEntry(){const params=useSearchParams();const assessor=params.get('assessorPackage');return assessor?<CmmcAssessorView id={assessor}/>:<CmmcPreparation/>;}

export default function CmmcPage() { return <Suspense fallback={<p>Loading CMMC preparation…</p>}><CmmcEntry /></Suspense>; }
