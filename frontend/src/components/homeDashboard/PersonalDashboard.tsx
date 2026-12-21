'use client';
import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import {
  homeDashboardAPI,
  type HomeConfiguration,
  type HomeLayout,
  type HomeMetric,
  type HomeMetricDefinition,
  type HomeWidget,
} from '@/lib/homeDashboard';
import WidgetFiltersEditor from './WidgetFiltersEditor';
import { errorMessage } from '@/components/policies/policyShared';

function MetricCard({ widget, refresh }: { widget: HomeWidget; refresh: number }) {
  const [data, setData] = useState<HomeMetric | null>(null);
  const [error, setError] = useState('');
  const filtersKey = JSON.stringify(widget.filters || {});
  useEffect(() => {
    let active = true;
    setData(null);
    setError('');
    homeDashboardAPI
      .metric(widget.metric, JSON.parse(filtersKey))
      .then((response) => {
        if (active) setData(response.data.data);
      })
      .catch((reason) => {
        if (active) setError(errorMessage(reason, 'This metric is unavailable.'));
      });
    return () => {
      active = false;
    };
  }, [widget.metric, refresh, filtersKey]);
  if (error)
    return (
      <p role="alert" className="text-sm text-red-800">
        {error}
      </p>
    );
  if (!data) return <p role="status">Loading metric…</p>;
  const percent = data.unit === 'score' ? Math.max(0, Math.min(100, data.value || 0)) : data.denominator
    ? Math.max(0, Math.min(100, (data.numerator / data.denominator) * 100))
    : 0;
  return (
    <div className="space-y-2">
      <p className="text-3xl font-semibold tabular-nums">
        {data.value === null
          ? (data.unavailable_reason || 'No applicable data')
          : `${data.value.toLocaleString()}${data.unit === 'percent' ? '%' : ''}`}
      </p>
      {widget.visualization === 'bar' && data.denominator > 0 && (
        <div
          role="img"
          aria-label={`${data.numerator} of ${data.denominator}`}
          className="h-3 rounded bg-gray-200"
        >
          <div className="h-full rounded bg-purple-700" style={{ width: `${percent}%` }} />
        </div>
      )}
      <p className="text-xs">
        {data.unit === 'score' ? `${data.numerator} score points across ${data.denominator} recorded controls.` : `${data.numerator} of ${data.denominator} recorded items.`} {data.definition.window}.
      </p>
      {widget.visualization === 'table' && <table className="w-full text-left text-xs">
        <caption className="text-left font-medium">Recorded aggregate values</caption>
        <thead><tr><th scope="col">Measure</th><th scope="col">Value</th></tr></thead>
        <tbody>{[{ label: data.unit === 'score' ? 'Score points' : 'Matching items', value: data.numerator }, { label: data.unit === 'score' ? 'Scored controls' : 'Recorded items', value: data.denominator }, ...(data.breakdown || [])].map(row =>
          <tr key={row.label}><th scope="row" className="font-normal">{row.label}</th><td>{row.value}</td></tr>
        )}</tbody>
      </table>}
      {widget.visualization !== 'table' && data.breakdown && <dl aria-label={data.breakdown_label || 'Metric breakdown'} className="grid grid-cols-1 gap-1 text-xs">
        {data.breakdown.map(row => <div key={row.label} className="flex justify-between gap-2"><dt>{row.label}</dt><dd>{row.value}</dd></div>)}
      </dl>}
      {data.source_coverage && <p className="text-xs">Source batch limit: {data.source_coverage.per_source_limit} per source. {data.source_coverage.possibly_truncated ? 'One or more batches reached the limit; results may be truncated.' : 'No queried batch reached its row limit.'} Returned assignments/controls only; not proof of complete source coverage.</p>}
      {data.scope?.engagement_label && <p className="text-xs">Engagement: {data.scope.engagement_label}</p>}
      {data.scope?.environment_label && <p className="text-xs">System/environment: {data.scope.environment_label}</p>}
      {data.applied_filters?.from && <p className="text-xs">Recorded {widget.metric === 'vulnerabilities' ? 'detection' : 'creation'} dates: {data.applied_filters.from} through {data.applied_filters.to}, inclusive. Current status of those records; not historical state.</p>}
      {data.source_observation && <p className="text-xs">
        Recorded sources: {data.source_observation.source_count}. Latest recorded observation: {data.source_observation.latest_recorded_at ? new Date(data.source_observation.latest_recorded_at).toLocaleString() : 'Not recorded'}.
        {' '}This stored last-seen timestamp does not establish complete or current scan coverage.
      </p>}
      {widget.threshold !== null && data.value !== null && (
        <p className="text-xs">
          Personal reference {widget.threshold}: value is{' '}
          {data.value >= widget.threshold ? 'at or above' : 'below'} it. This is not an acceptance decision.
        </p>
      )}
      <details className="text-xs">
        <summary className="cursor-pointer font-medium">How this is calculated</summary>
        <dl className="mt-2 space-y-1">
          <dt>Formula</dt>
          <dd>{data.definition.formula}</dd>
          <dt>Denominator</dt>
          <dd>{data.definition.denominator}</dd>
          <dt>Coverage</dt>
          <dd>{data.definition.coverage}</dd>
          <dt>Source</dt>
          <dd>{data.definition.source}</dd>
          <dt>Comparison</dt>
          <dd>{data.definition.comparison}</dd>
          <dt>Empty data</dt>
          <dd>{data.definition.empty_behavior === 'zero' ? 'No recorded items displays zero; this does not establish source coverage.' : 'No applicable denominator displays unavailable, not a passing score.'}</dd>
          <dt>Refresh meaning</dt>
          <dd>The timestamp records when this value was calculated. It does not verify when the underlying records were last checked.</dd>
        </dl>
      </details>
      <p className="text-xs text-gray-500">
        Refreshed {new Date(data.calculated_at).toLocaleString()}. {data.definition.freshness}.
      </p>
    </div>
  );
}
const button =
  'min-h-10 rounded border border-gray-300 bg-white px-3 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-purple-700 disabled:opacity-50';
export default function PersonalDashboard() {
  const { user } = useAuth();
  const [config, setConfig] = useState<HomeConfiguration | null>(null);
  const [draft, setDraft] = useState<HomeLayout | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [notice, setNotice] = useState('');
  const [dragged, setDragged] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    setConfig(null);
    setDraft(null);
    setError('');
    homeDashboardAPI
      .read()
      .then((response) => {
        if (active) setConfig(response.data.data);
      })
      .catch((reason) => {
        if (active)
          setError(errorMessage(reason, 'Personal scorecards are unavailable. My Work is still available.'));
      });
    return () => {
      active = false;
    };
  }, [user?.id, user?.organizationId]);
  const layout = draft || config?.layout;
  const definitions = new Map((config?.catalog || []).map((row) => [row.id, row]));
  function change(id: string, patch: Partial<HomeWidget>) {
    if (draft)
      setDraft({
        ...draft,
        widgets: draft.widgets.map((row) => (row.id === id ? { ...row, ...patch } : row)),
      });
  }
  function move(index: number, delta: number) {
    if (!draft) return;
    const rows = [...draft.widgets];
    const next = index + delta;
    if (next < 0 || next >= rows.length) return;
    [rows[index], rows[next]] = [rows[next], rows[index]];
    setDraft({ ...draft, widgets: rows });
  }
  async function save() {
    if (!config || !draft) return;
    setBusy(true);
    setError('');
    try {
      const response = await homeDashboardAPI.save(draft, config.revision);
      setConfig({ ...config, ...response.data.data });
      setDraft(null);
      setNotice('Personal layout saved.');
    } catch (reason) {
      setError(errorMessage(reason, 'Unable to save. Reload if another tab changed this layout.'));
    } finally {
      setBusy(false);
    }
  }
  function defaults(catalog: HomeMetricDefinition[]): HomeLayout {
    return {
      schema_version: 1,
      widgets: catalog
        .filter((row) => row.state === 'available')
        .slice(0, 3)
        .map((row) => ({
          id: row.id,
          metric: row.id,
          visualization: 'kpi',
          width: 'normal',
          threshold: null,
        })),
    };
  }
  return (
    <section aria-labelledby="personal-home-title" className="space-y-3 border-t pt-6">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="personal-home-title" className="mr-auto text-xl font-semibold">
          Personal scorecards
        </h2>
        {config && !draft && (
          <>
            <button
              className={button}
              onClick={() => {
                setDraft(structuredClone(config.layout));
                setNotice('');
              }}
            >
              Customize scorecards
            </button>
            <button className={button} onClick={() => setRefresh((value) => value + 1)}>
              Refresh scorecards
            </button>
          </>
        )}
      </div>
      <p className="text-sm text-gray-600">
        Choose metrics from the modules you can access. Recorded status and coverage are not a universal
        compliance score. Your work list and onboarding remain above.
      </p>
      {error && (
        <p role="alert" className="text-sm text-red-800">
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      {!config && !error && <p role="status">Loading personal layout…</p>}
      {!!config?.hidden_widgets && (
        <p role="status" className="text-sm">
          Some saved widgets are hidden because access is unavailable.
        </p>
      )}
      {draft && config && (
        <div className="space-y-3 rounded border bg-gray-50 p-3">
          <p className="text-sm">
            Preview changes below, then save or cancel. Use Move up and Move down with the keyboard to
            reorder.
          </p>
          <div className="flex flex-wrap gap-2">
            {config.catalog
              .filter((row) => row.state === 'available')
              .map((row) => (
                <button
                  key={row.id}
                  className={button}
                  disabled={draft.widgets.length >= 12}
                  onClick={() =>
                    setDraft({
                      ...draft,
                      widgets: [
                        ...draft.widgets,
                        {
                          id: crypto.randomUUID(),
                          metric: row.id,
                          visualization: 'kpi',
                          width: 'normal',
                          threshold: null,
                        },
                      ],
                    })
                  }
                >
                  Add {row.title}
                </button>
              ))}
          </div>
          <p className="text-xs">
            Filters select current records by recorded dates and authorized scope. They do not reconstruct past state. Drag the reorder handle on desktop, or use Move up and Move down.
          </p>
          <div className="flex flex-wrap gap-2">
            {config.organization_default.layout && (
              <button
                className={button}
                onClick={() => setDraft(structuredClone(config.organization_default.layout!))}
              >
                Use organization defaults (preview)
              </button>
            )}
            <label>
              Role template
              <select
                className="ml-2 rounded border p-2"
                defaultValue=""
                onChange={(event) => {
                  const templates: Record<string, string[]> = {
                    executive: ['compliance', 'risks', 'poam'],
                    issm: ['compliance', 'poam', 'control_health'],
                    auditor: ['compliance', 'poam', 'audit_readiness'],
                    engineer: ['vulnerabilities', 'cmdb', 'assigned_work'],
                  };
                  const allowed = new Set(
                    config.catalog.filter((row) => row.state === 'available').map((row) => row.id),
                  );
                  setDraft({
                    schema_version: 1,
                    widgets: (templates[event.target.value] || [])
                      .filter((id) => allowed.has(id))
                      .map((id) => ({
                        id,
                        metric: id,
                        visualization: 'kpi',
                        width: 'normal',
                        threshold: null,
                      })),
                  });
                }}
              >
                <option value="" disabled>
                  Choose a preview
                </option>
                <option value="executive">Executive</option>
                <option value="issm">ISSM</option>
                <option value="auditor">Auditor</option>
                <option value="engineer">Engineer</option>
              </select>
            </label>
            {config.can_publish_defaults && (
              <button
                className={button}
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    const result = await homeDashboardAPI.publishDefaults(
                      draft,
                      config.organization_default.revision,
                    );
                    setConfig({ ...config, organization_default: result.data.data });
                    setNotice(
                      'Optional organization defaults published. Personal layouts were not overwritten.',
                    );
                  } catch (reason) {
                    setError(errorMessage(reason, 'Unable to publish defaults'));
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Publish optional organization defaults
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <button className={button} disabled={busy} onClick={() => void save()}>
              Save personal layout
            </button>
            <button
              className={button}
              disabled={busy}
              onClick={() => {
                setDraft(null);
                setError('');
              }}
            >
              Cancel layout changes
            </button>
            <button className={button} disabled={busy} onClick={() => setDraft(defaults(config.catalog))}>
              Reset to defaults (preview)
            </button>
          </div>
        </div>
      )}
      {layout && layout.widgets.length === 0 && (
        <p className="rounded border p-4 text-sm">
          No scorecards selected. Customize to add an available metric.
        </p>
      )}
      <div className="grid min-w-0 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {layout?.widgets.map((widget, index) => (
          <article
            key={`${user?.organizationId}:${user?.id}:${widget.id}`}
            aria-label={definitions.get(widget.metric)?.title || widget.metric}
            onDragOver={event => { if (draft && dragged) event.preventDefault(); }}
            onDrop={event => {
              event.preventDefault();
              if (!draft || !dragged || dragged === widget.id) return;
              const from = draft.widgets.findIndex(row => row.id === dragged);
              const to = draft.widgets.findIndex(row => row.id === widget.id);
              if (from < 0 || to < 0) return;
              const widgets = [...draft.widgets];
              const [moved] = widgets.splice(from, 1);
              widgets.splice(to, 0, moved);
              setDraft({ ...draft, widgets });
              setDragged(null);
            }}
            className={`min-w-0 space-y-3 rounded-xl border bg-white p-4 ${widget.width === 'wide' ? 'md:col-span-2' : ''}`}
          >
            <h3 className="font-semibold">{definitions.get(widget.metric)?.title || widget.metric}</h3>
            {draft && (
              <div className="flex flex-wrap gap-2 text-sm">
                <button type="button" className={button} draggable aria-label={`Drag widget ${index + 1} to reorder`}
                  onDragStart={event => { setDragged(widget.id); event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', 'personal-widget'); }}
                  onDragEnd={() => setDragged(null)}>Drag to reorder</button>
                <button
                  className={button}
                  aria-label={`Move ${index + 1} up`}
                  disabled={index === 0}
                  onClick={() => move(index, -1)}
                >
                  Move up
                </button>
                <button
                  className={button}
                  aria-label={`Move ${index + 1} down`}
                  disabled={index === draft.widgets.length - 1}
                  onClick={() => move(index, 1)}
                >
                  Move down
                </button>
                <button
                  className={button}
                  onClick={() =>
                    setDraft({ ...draft, widgets: draft.widgets.filter((row) => row.id !== widget.id) })
                  }
                >
                  Remove widget {index + 1}
                </button>
                <label>
                  Visualization
                  <select
                    className="ml-1 rounded border p-2"
                    value={widget.visualization}
                    onChange={(event) =>
                      change(widget.id, { visualization: event.target.value as HomeWidget['visualization'] })
                    }
                  >
                    <option value="kpi">Number</option>
                    <option value="bar">Bar with number</option>
                    <option value="table">Aggregate table</option>
                  </select>
                </label>
                <label>
                  Width
                  <select
                    className="ml-1 rounded border p-2"
                    value={widget.width}
                    onChange={(event) =>
                      change(widget.id, { width: event.target.value as HomeWidget['width'] })
                    }
                  >
                    <option value="normal">Normal</option>
                    <option value="wide">Wide</option>
                  </select>
                </label>
                <label>
                  Personal reference
                  <input
                    className="w-24 rounded border p-2"
                    type="number"
                    min="0"
                    max="1000000"
                    value={widget.threshold ?? ''}
                    onChange={(event) =>
                      change(widget.id, {
                        threshold: event.target.value === '' ? null : Number(event.target.value),
                      })
                    }
                  />
                </label>
              </div>
            )}
            {draft && <WidgetFiltersEditor widget={widget} definition={definitions.get(widget.metric)} onApply={filters => change(widget.id, { filters })} />}
            <MetricCard widget={widget} refresh={refresh} />
          </article>
        ))}
      </div>
    </section>
  );
}
