'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { isAxiosError } from 'axios';
import { useAuth } from '@/contexts/AuthContext';
import { hasPermission } from '@/lib/access';
import {
  cmmcLifecycleAPI, cmmcAssessmentsAPI, type AssessmentState, type CmmcScore,
  type LifecycleKind, type LifecycleState, type LifecycleOptions, type LifecycleRecord,
} from '@/lib/cmmcAssessmentsApi';

const button = 'rounded border px-3 py-2 disabled:opacity-50';
const inputClass = 'block w-full min-w-0 rounded border p-2';
const emptyOptions: LifecycleOptions = { vendors: [], poams: [], assessors: [] };
const errorText = (error: unknown) => isAxiosError<{ error?: string }>(error)
  ? error.response?.data?.error || 'Lifecycle operation failed. Reload the assessment and retry.'
  : 'Lifecycle operation failed. Reload the assessment and retry.';
const names: Record<LifecycleKind, string> = {
  decision: 'Independent assessment decision', closeout: 'POA&M closeout',
  provider: 'Provider responsibility', poam: 'Link eligible unmet objective to POA&M',
  affirmation: 'Affirmation', withdrawal: 'Withdrawal',
  assessor_grant: 'Grant assessor access', assessor_revoke: 'Revoke assessor access',
};
function valueText(record: LifecycleRecord, field: string) {
  const value = record.payload[field];
  return typeof value === 'string' ? value : '';
}

export default function CmmcLifecyclePanel({ state, scores, onChanged, assessor = false }: {
  state: AssessmentState; scores: CmmcScore[]; onChanged: () => Promise<void>; assessor?: boolean;
}) {
  const { user } = useAuth();
  const id = state.package.id;
  const [view, setView] = useState<LifecycleState | null>(null);
  const [options, setOptions] = useState<LifecycleOptions>(emptyOptions);
  const [kind, setKind] = useState<LifecycleKind>('decision');
  const [fields, setFields] = useState<Record<string, string>>({});
  const [attest, setAttest] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const requestGeneration = useRef(0);
  const canWrite = hasPermission(user, 'assessments.write') || assessor;
  const canAudit = hasPermission(user, 'audit.write') || assessor;
  const canAffirm = hasPermission(user, 'cmmc.affirm');
  const canAdmin = !assessor && hasPermission(user, 'settings.manage') && canAudit;
  const kinds = useMemo<LifecycleKind[]>(() => {
    if (!canWrite) return [];
    if (assessor) return canAffirm && state.package.level === 'level_2' ? ['decision', 'closeout'] : [];
    const available: LifecycleKind[] = canAudit && canAffirm ? ['decision', ...(state.package.level === 'level_2' ? ['closeout' as const] : [])] : [];
    if (hasPermission(user, 'tprm.read')) available.push('provider');
    if (state.package.level === 'level_2' && hasPermission(user, 'controls.write')) available.push('poam');
    if (canAudit && canAffirm) available.push('affirmation', 'withdrawal');
    if (canAdmin) available.push('assessor_grant', 'assessor_revoke');
    return available;
  }, [assessor, canWrite, canAudit, canAffirm, canAdmin, state.package.level, user]);
  useEffect(() => {
    if (kinds.length && !kinds.includes(kind)) { setKind(kinds[0]); setFields({}); setAttest(false); }
  }, [kinds, kind]);
  const load = useCallback(async () => {
    const generation = ++requestGeneration.current;
    setLoading(true);
    try {
      const result = await (assessor ? cmmcLifecycleAPI.assessor(id) : cmmcLifecycleAPI.get(id));
      const choices = !assessor && hasPermission(user, 'assessments.write')
        ? (await cmmcLifecycleAPI.options(id)).data.data : emptyOptions;
      if (generation !== requestGeneration.current) return;
      setView(result.data.data); setOptions(choices);
    } finally { if (generation === requestGeneration.current) setLoading(false); }
  }, [id, assessor, user]);
  useEffect(() => {
    let active = true;
    setView(null); setOptions(emptyOptions); setFields({}); setAttest(false); setError(''); setNotice('');
    void load().catch(reason => { if (active) setError(errorText(reason)); });
    return () => { active = false; requestGeneration.current++; };
  }, [load, state.package.assessment_revision]);

  const current = scores.find(score => score.current);
  const latestDecision = view?.records.find(row => row.kind === 'decision' || row.kind === 'closeout');
  const decisionChoices = latestDecision && view?.disposition.state !== 'withdrawn'
    ? [{ id: latestDecision.id, name: `${valueText(latestDecision, 'result') || latestDecision.kind} — ${new Date(latestDecision.created_at).toLocaleString()}` }]
    : [];
  const conditionalChoices = latestDecision && valueText(latestDecision, 'result') === 'conditional' ? decisionChoices : [];
  const needsScore = ['decision', 'closeout', 'poam'].includes(kind);
  const evidence = Array.from(new Map(state.responses.flatMap(row => row.evidence)
    .map(row => [row.id, { id: row.id, name: row.file_name }])).values());
  const revokedGrantIds = new Set(view?.records.filter(row => row.kind === 'assessor_revoke')
    .map(row => valueText(row, 'grant_id')) || []);
  const activeGrants = view?.records.filter(row => row.kind === 'assessor_grant'
    && !revokedGrantIds.has(row.id) && Date.parse(valueText(row, 'expires_at')) > Date.now()) || [];
  const change = (key: string, value: string) => { setFields(old => ({ ...old, [key]: value })); setAttest(false); setNotice(''); };
  const text = (key: string, label: string, type = 'text') => <label className="block" key={key}>{label}<input className={inputClass} type={type} value={fields[key] || ''} onChange={event => change(key, event.target.value)} required /></label>;
  const choose = (key: string, label: string, items: { id: string; name: string }[]) => <label className="block" key={key}>{label}<select className={inputClass} value={fields[key] || ''} onChange={event => change(key, event.target.value)} required><option value="">Select {label.toLowerCase()}</option>{items.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!state.package.current_scope_version_id || !kinds.includes(kind)) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const payload: Record<string, unknown> = {
        expected_revision: state.package.assessment_revision, scope_version_id: state.package.current_scope_version_id,
      };
      if (kind === 'decision') Object.assign(payload, { score_snapshot_id: current?.id, result: fields.result, assessment_type: assessor ? 'external' : 'self', reference: fields.reference, notes: fields.notes });
      if (kind === 'provider') Object.assign(payload, { provider_id: fields.provider_id, objective_ids: [fields.objective_id], responsibility: fields.responsibility, description: fields.description, evidence_ids: [fields.evidence_id] });
      if (kind === 'poam') {
        const response = state.responses.find(row => row.id === fields.response_id);
        Object.assign(payload, { response_id: response?.id, response_version: response?.version, poam_item_id: fields.poam_item_id, score_snapshot_id: current?.id, notes: fields.notes });
      }
      if (kind === 'affirmation') Object.assign(payload, { decision_id: fields.decision_id, official_name: fields.official_name, official_title: fields.official_title, official_contact: fields.official_contact, attests_authority: attest, attests_implementation: attest, ...(fields.sprs_reference ? { sprs_reference: fields.sprs_reference } : {}) });
      if (kind === 'withdrawal') Object.assign(payload, { decision_id: fields.decision_id, reason: fields.reason });
      if (kind === 'closeout') Object.assign(payload, { decision_id: fields.decision_id, score_snapshot_id: current?.id, notes: fields.notes });
      if (kind === 'assessor_grant') Object.assign(payload, { user_id: fields.user_id, expires_at: new Date(fields.expires_at).toISOString(), purpose: fields.purpose });
      if (kind === 'assessor_revoke') Object.assign(payload, { grant_id: fields.grant_id, reason: fields.reason });
      if (assessor) await (kind === 'closeout' ? cmmcLifecycleAPI.assessorCloseout(id, payload) : cmmcLifecycleAPI.assessorDecision(id, payload));
      else await cmmcLifecycleAPI.record(id, kind, payload);
      setFields({}); setAttest(false); await load(); await onChanged();
      setNotice(`${names[kind]} recorded. No certification or SPRS submission was issued.`);
    } catch (reason) { setError(errorText(reason)); }
    finally { setBusy(false); }
  }
  async function advance() {
    setBusy(true); setError(''); setNotice('');
    try {
      const next = { remediate: 'affirm_or_request', affirm_or_request: 'assessor_review', assessor_review: 'decision', decision: 'maintain' } as const;
      const phase = state.package.phase;
      if (phase in next) await cmmcAssessmentsAPI.transition(id, next[phase as keyof typeof next]);
      await onChanged();
    } catch (reason) { setError(errorText(reason)); }
    finally { setBusy(false); }
  }

  return <section aria-label="Lifecycle and assessor handoff" className="min-w-0 space-y-3 rounded border bg-white p-4">
    <h2 className="text-xl font-semibold">Lifecycle and assessor handoff</h2>
    <p>Customer-recorded decisions and affirmations do not issue certification, verify assessor accreditation, or submit to SPRS. Provider claims never automatically mark an objective MET.</p>
    {error && <p role="alert" className="text-red-700">{error}</p>}
    {notice && <p role="status" className="text-green-800">{notice}</p>}
    {loading && <p role="status">Loading lifecycle records…</p>}
    {view && <><p>Current record: <strong>{view.disposition.state.replaceAll('_', ' ')}</strong></p>
      {view.disposition.expires_at && <p>Assessment expires: {new Date(view.disposition.expires_at).toLocaleDateString()}. Affirmation due: {view.disposition.affirmation_due ? new Date(view.disposition.affirmation_due).toLocaleDateString() : 'not recorded'}.</p>}
      {view.disposition.retention_until && <p>Assessment evidence retention date: {new Date(view.disposition.retention_until).toLocaleDateString()}.</p>}
      <p>{view.disposition.notice}</p></>}
    {!assessor && canWrite && ['remediate', 'affirm_or_request', 'assessor_review', 'decision'].includes(state.package.phase)
      && <button className={button} disabled={busy || loading} onClick={() => void advance()}>Advance lifecycle from {state.package.phase.replaceAll('_', ' ')}</button>}
    {!!kinds.length && <form className="space-y-3" onSubmit={event => void submit(event)}>
      <fieldset className="min-w-0 space-y-3" disabled={busy || loading || !view}>
        <label className="block">Record type<select className={inputClass} value={kind} onChange={event => {
          const selected = kinds.find(item => item === event.target.value);
          if (selected) { setKind(selected); setFields({}); setAttest(false); setNotice(''); }
        }}>{kinds.map(item => <option key={item} value={item}>{names[item]}</option>)}</select></label>
        {kind === 'decision' && <>{choose('result', 'Decision result', [{ id: 'final', name: 'Final (all requirements MET)' }, ...(state.package.level === 'level_2' ? [{ id: 'conditional', name: 'Conditional (eligible POA&M only)' }] : [])])}{text('reference', 'Assessment reference')}{text('notes', 'Decision rationale')}</>}
        {kind === 'provider' && <>{choose('provider_id', 'Provider', options.vendors)}{choose('objective_id', 'Objective', state.catalog.map(row => ({ id: row.id, name: row.objective_label })))}{choose('evidence_id', 'Supporting evidence', evidence)}{choose('responsibility', 'Responsibility', [{ id: 'shared', name: 'Shared responsibility' }, { id: 'inherited', name: 'Inherited responsibility claim' }])}{text('description', 'Responsibility and limits')}<p>No provider listed? Add the provider in Third-Party Risk. Supporting evidence comes from the objective responses in this assessment scope.</p></>}
        {kind === 'poam' && <>{choose('response_id', 'Unmet objective', state.responses.filter(row => row.determination === 'not_met').map(row => ({ id: row.id, name: state.catalog.find(objective => objective.id === row.objective_id)?.objective_label || 'Objective' })))}{choose('poam_item_id', 'POA&M item', options.poams.filter(item => !['completed', 'closed'].includes(item.status)))}{text('notes', 'Link rationale')}<p>Only source-rule-eligible Level 2 gaps may be deferred. Link every unmet objective before recording a conditional decision; a linked POA&M alone does not close the gap.</p></>}
        {['affirmation', 'withdrawal', 'closeout'].includes(kind) && choose('decision_id', 'Decision', kind === 'closeout' ? conditionalChoices : decisionChoices)}
        {kind === 'affirmation' && <>{text('official_name', 'Affirming official name')}{text('official_title', 'Affirming official title')}{text('official_contact', 'Affirming official contact')}
          <label className="block">SPRS submission reference (optional; not submitted by ControlWeave)<input className={inputClass} value={fields.sprs_reference || ''} onChange={event => change('sprs_reference', event.target.value)} /></label>
          <label className="flex items-start gap-2"><input type="checkbox" checked={attest} onChange={event => setAttest(event.target.checked)} required />I am authorized as the senior affirming official and attest that the organization has implemented and will maintain applicable requirements for this recorded assessment scope.</label></>}
        {kind === 'closeout' && <>{text('notes', 'Closeout assessment rationale')}<p>Remediate the objectives, obtain independent reviews, save a new all-MET score and close the linked POA&M items before recording closeout. The original conditional status date governs the deadline and assessment validity.</p></>}
        {kind === 'withdrawal' && text('reason', 'Withdrawal reason')}
        {kind === 'assessor_grant' && <>{choose('user_id', 'Scoped assessor', options.assessors)}{text('expires_at', 'Access expires (within 30 days)', 'datetime-local')}{text('purpose', 'Assessor purpose')}
          <p>Assign the scoped CMMC assessor role to the recipient through user management first. This role grants no general package, evidence or organization-wide assessment access.</p>
          <a className="block break-all text-blue-700 underline" href={`/dashboard/cmmc?assessorPackage=${encodeURIComponent(id)}`}>Scoped assessor review link</a><p className="break-all text-xs">Share this link with the assigned recipient: /dashboard/cmmc?assessorPackage={id}</p></>}
        {kind === 'assessor_revoke' && <>{choose('grant_id', 'Assessor grant', activeGrants.map(row => ({ id: row.id, name: `Granted ${new Date(row.created_at).toLocaleString()} — expires ${new Date(valueText(row, 'expires_at')).toLocaleString()}` })))}{text('reason', 'Revocation reason')}</>}
        {needsScore && !current && <p role="status">Save a current score snapshot before this operation.</p>}
        {kind === 'closeout' && !conditionalChoices.length && <p role="status">A current conditional decision is required for closeout.</p>}
        {['affirmation', 'withdrawal'].includes(kind) && !decisionChoices.length && <p role="status">An active recorded decision is required for this operation.</p>}
        <button className={button} disabled={!state.package.current_scope_version_id || (needsScore && !current)} type="submit">Save lifecycle record</button>
      </fieldset>
    </form>}
    <details><summary>Recorded lifecycle history</summary><ul className="space-y-3">{view?.records.map(row => <li className="min-w-0 rounded border p-3" key={row.id}>
      <p>{new Date(row.created_at).toLocaleString()} — <strong>{names[row.kind]}</strong> — assessment revision {row.assessment_revision}</p>
      <p className="whitespace-pre-wrap break-words">{valueText(row, 'description') || valueText(row, 'notes') || valueText(row, 'reason') || valueText(row, 'purpose')}</p>
      {row.kind === 'provider' && <p className="break-words">{valueText(row, 'responsibility')} responsibility — provider {options.vendors.find(item => item.id === valueText(row, 'provider_id'))?.name || valueText(row, 'provider_id')}. This claim does not automatically satisfy objectives.</p>}
      {row.kind === 'poam' && <p className="break-words">Objective: {state.catalog.find(item => item.id === valueText(row, 'objective_id'))?.objective_label || valueText(row, 'objective_id')}. POA&M: {options.poams.find(item => item.id === valueText(row, 'poam_item_id'))?.name || valueText(row, 'poam_item_id')}.</p>}
      {['decision', 'closeout'].includes(row.kind) && <p>{valueText(row, 'result')} — {valueText(row, 'assessment_type')} assessment record. {valueText(row, 'reference')}</p>}
      {row.kind === 'affirmation' && <p className="break-words">Affirming official: {valueText(row, 'official_name')}, {valueText(row, 'official_title')}. {valueText(row, 'sprs_reference') ? `Customer-recorded SPRS reference: ${valueText(row, 'sprs_reference')}` : 'No SPRS submission reference recorded.'}</p>}
      {row.kind === 'assessor_grant' && <p>Access expires: {new Date(valueText(row, 'expires_at')).toLocaleString()}. {revokedGrantIds.has(row.id) ? 'Revoked.' : Date.parse(valueText(row, 'expires_at')) <= Date.now() ? 'Expired.' : 'Scope-specific grant.'}</p>}
    </li>)}</ul></details>
  </section>;
}
