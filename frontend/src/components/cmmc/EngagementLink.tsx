'use client';
import { useState } from 'react';
import Link from 'next/link';
import { assessmentsAPI } from '@/lib/api';

export default function EngagementLink({ id, editable, busy, onSave }: {
  id?: string | null; editable: boolean; busy: boolean;
  onSave: (id: string | null) => Promise<void>;
}) {
  const [options, setOptions] = useState<{id:string;name:string}[]>([]);
  const [selected, setSelected] = useState(id || '');
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  async function load(offset: number) {
    setLoading(true); setError('');
    try {
      const response = await assessmentsAPI.getEngagements({ limit: 50, offset });
      setOptions(response.data.data.engagements); setPage(offset);
    } catch { setError('Audit engagements could not be loaded. Retry when access is available.'); }
    finally { setLoading(false); }
  }
  return <section className="space-y-2 rounded border p-3">
    <h3 className="font-semibold">Audit engagement</h3>
    <p>{id ? `Linked engagement: ${id}` : 'No audit engagement linked.'}</p>
    <p>Use the existing audit workspace for PBC requests, workpapers, findings and sign-offs. Its permissions remain separate from scoped assessor access.</p>
    <Link className="underline" href="/dashboard/auditor-workspace">Open audit workspace</Link>
    {editable && <>
      <button type="button" className="block rounded border px-3 py-2" disabled={busy || loading} onClick={() => void load(0)}>Load audit engagements</button>
      {error && <p role="alert">{error}</p>}
      <label className="block">Linked audit engagement<select aria-label="Linked audit engagement" className="block w-full min-w-0 rounded border p-2" value={selected} disabled={busy || loading} onChange={event => setSelected(event.target.value)}>
        <option value="">No linked engagement</option>
        {selected && !options.some(row => row.id === selected) && <option value={selected}>{selected}</option>}
        {options.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
      </select></label>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy || loading || page === 0} onClick={() => void load(Math.max(0,page-50))}>Previous engagements</button>
        <button type="button" disabled={busy || loading || options.length < 50} onClick={() => void load(page+50)}>More engagements</button>
        <button type="button" className="rounded border px-3 py-2" disabled={busy || loading || selected === (id || '')} onClick={() => void onSave(selected || null)}>Save engagement link</button>
      </div>
    </>}
  </section>;
}
