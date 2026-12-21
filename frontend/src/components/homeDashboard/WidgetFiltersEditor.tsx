'use client';
import { useEffect, useId, useState } from 'react';
import { homeDashboardAPI, type HomeFilters, type HomeMetricDefinition, type HomeWidget } from '@/lib/homeDashboard';
import { errorMessage } from '@/components/policies/policyShared';
const control = 'min-h-10 rounded border border-gray-300 bg-white p-2 text-sm';
export default function WidgetFiltersEditor({ widget, definition, onApply }: {
  widget: HomeWidget; definition?: HomeMetricDefinition; onApply: (filters: HomeFilters) => void;
}) {
  const id = useId();
  const applied = JSON.stringify(widget.filters || {});
  const [draft, setDraft] = useState<HomeFilters>(widget.filters || {});
  const [search, setSearch] = useState('');
  const [submittedSearch, setSubmittedSearch] = useState({ value: '', attempt: 0 });
  const [choices, setChoices] = useState<{ id: string; label: string }[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const scope = (['environment_id', 'engagement_id'] as const).find(key => definition?.filters.includes(key)) || null;
  const kind = scope === 'environment_id' ? 'environments' : 'engagements';
  const label = scope === 'environment_id' ? 'System/environment' : 'Engagement';
  useEffect(() => { setDraft(JSON.parse(applied)); setError(''); }, [applied]);
  useEffect(() => {
    if (!scope) return;
    let active = true;
    setLoading(true); setError(''); setChoices([]);
    homeDashboardAPI.options(kind, submittedSearch.value)
      .then(response => { if (active) setChoices(response.data.data); })
      .catch(reason => { if (active) setError(errorMessage(reason, 'Scope choices are unavailable. Retry the search.')); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [scope, kind, submittedSearch]);
  if (!definition || (!definition.filters.includes('from') && !scope)) return null;
  function apply() {
    const { from, to } = draft;
    if (Boolean(from) !== Boolean(to) || (from && to && (from > to || from < '1900-01-01' || to > '2100-12-31' || Date.parse(to) - Date.parse(from) > 365 * 86400000))) {
      setError('Choose both dates, ordered within at most 366 days (1900–2100), or clear both.'); return;
    }
    setError(''); onApply(draft);
  }
  return <fieldset className="min-w-0 space-y-2 rounded border p-3 text-sm">
    <legend>Widget filters</legend>
    {definition.filters.includes('from') && <div className="flex flex-wrap gap-2">
      <label htmlFor={`${id}-from`}>Recorded {widget.metric === 'vulnerabilities' ? 'detection' : 'creation'} date from
        <input id={`${id}-from`} className={`${control} block max-w-full`} type="date" min="1900-01-01" max="2100-12-31" value={draft.from || ''} onChange={event => setDraft({ ...draft, from: event.target.value || undefined })} />
      </label>
      <label htmlFor={`${id}-to`}>Recorded date through (inclusive)
        <input id={`${id}-to`} className={`${control} block max-w-full`} type="date" min="1900-01-01" max="2100-12-31" value={draft.to || ''} onChange={event => setDraft({ ...draft, to: event.target.value || undefined })} />
      </label>
    </div>}
    {scope && <div className="space-y-2">
      <label className="block" htmlFor={`${id}-search`}>Find {label.toLowerCase()} by name
        <input id={`${id}-search`} className={`${control} block w-full`} maxLength={80} value={search} onChange={event => setSearch(event.target.value)} />
      </label>
      <button type="button" className={control} onClick={() => setSubmittedSearch(current => ({ value: search, attempt: current.attempt + 1 }))}>Search scope choices</button>
      <label className="block" htmlFor={`${id}-scope`}>{label}
        <select id={`${id}-scope`} className={`${control} block w-full min-w-0`} disabled={loading} value={draft[scope] || ''} onChange={event => setDraft({ ...draft, [scope]: event.target.value || undefined })}>
          <option value="">{scope === 'engagement_id' ? 'Choose one scope' : 'All accessible records'}</option>
          {draft[scope] && !choices.some(choice => choice.id === draft[scope]) && <option value={draft[scope]}>Previously selected scope (rechecked on apply)</option>}
          {choices.map(choice => <option key={choice.id} value={choice.id}>{choice.label}</option>)}
        </select>
      </label>
      <p className="text-xs">Up to 100 authorized choices. Search by name for others. {loading ? 'Loading choices…' : ''}</p>
    </div>}
    <p className="text-xs">Dates select current records by their stored dates. They do not reconstruct historical status. Apply to preview, then save the personal layout.</p>
    {error && <p role="alert" className="text-red-800">{error}</p>}
    <div className="flex flex-wrap gap-2">
      <button type="button" className={control} onClick={apply}>Apply filters</button>
      <button type="button" className={control} onClick={() => { setDraft(JSON.parse(applied)); setError(''); }}>Revert filters</button>
      <button type="button" className={control} onClick={() => { setDraft({}); setError(''); onApply({}); }}>Clear filters (preview)</button>
    </div>
  </fieldset>;
}
