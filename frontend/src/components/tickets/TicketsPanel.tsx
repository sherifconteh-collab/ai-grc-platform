'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { format } from 'date-fns';
import { ticketsAPI, Ticket, TicketDetail, TicketStatus } from '@/lib/api';
import { recordLinks } from '@/lib/deepLinks';
import { focusTarget } from '@/lib/focusTarget';
import { useAuth } from '@/contexts/AuthContext';
import { hasPermission } from '@/lib/access';

interface Assignee { id: string; name: string }

const STATUS_LABEL: Record<TicketStatus, string> = { open: 'Open', in_progress: 'In progress', resolved: 'Resolved', closed: 'Closed' };
const NEXT: Record<TicketStatus, TicketStatus[]> = {
  open: ['in_progress', 'resolved', 'closed'], in_progress: ['open', 'resolved', 'closed'], resolved: ['open', 'in_progress', 'closed'], closed: []
};
const FILTERS = [
  { value: 'active', label: 'Active' }, { value: 'mine', label: 'Assigned to me' }, { value: 'unassigned', label: 'Unassigned' },
  { value: 'closed', label: 'Closed' }, { value: '', label: 'All' },
];

function failure(err: unknown, fallback: string): string {
  const data = (err as { response?: { data?: { error?: unknown } } })?.response?.data;
  return typeof data?.error === 'string' ? data.error : fallback;
}

function when(value: string | null): string {
  return value ? format(new Date(value), 'MMM d, yyyy HH:mm') : '';
}

function sourceLink(ticket: Ticket): { href: string; label: string } | null {
  if (ticket.source_type === 'poam' && ticket.source_id) return { href: recordLinks.poam(ticket.source_id), label: 'POA&M item' };
  return null;
}

function TicketDetailView({ id, canWriteTicket, onChanged }: { id: string; canWriteTicket: (sourceType: string | null | undefined) => boolean; onChanged: () => void }) {
  const [ticket, setTicket] = useState<TicketDetail | null>(null);
  const [error, setError] = useState('');
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [assignees, setAssignees] = useState<Assignee[]>([]);

  const load = useCallback(() => {
    ticketsAPI.get(id).then((res) => { setTicket(res.data.data); setError(''); }).catch((err: unknown) => setError(failure(err, 'Could not load the ticket.')));
  }, [id]);
  useEffect(() => { setTicket(null); load(); }, [load]);
  useEffect(() => { if (ticket) focusTarget('ticket-detail'); }, [ticket?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const sourceType = ticket?.source_type ?? undefined;
  const canWrite = ticket ? canWriteTicket(ticket.source_type) : false;
  useEffect(() => {
    if (!canWrite || !ticket) return;
    ticketsAPI.assignees(sourceType).then((res) => setAssignees(res.data.data)).catch(() => setAssignees([]));
  }, [canWrite, ticket?.id, sourceType]); // eslint-disable-line react-hooks/exhaustive-deps
  const assign = async (ownerId: string) => {
    setBusy(true);
    try { await ticketsAPI.update(id, { owner_id: ownerId || null }); refresh(); } catch (err: unknown) { setError(failure(err, 'Could not assign the ticket.')); } finally { setBusy(false); }
  };

  const refresh = () => { load(); onChanged(); };
  const setStatus = async (status: TicketStatus) => {
    setBusy(true);
    try { await ticketsAPI.update(id, { status }); refresh(); } catch (err: unknown) { setError(failure(err, 'Could not change the status.')); } finally { setBusy(false); }
  };
  const post = async () => {
    if (!comment.trim()) return;
    setBusy(true);
    try { await ticketsAPI.addComment(id, comment); setComment(''); load(); } catch (err: unknown) { setError(failure(err, 'Could not add the comment.')); } finally { setBusy(false); }
  };

  if (error && !ticket) return <div className="mt-4 p-3 bg-red-50 border border-red-200 text-red-700 rounded-lg text-sm" role="alert">{error}</div>;
  if (!ticket) return <p className="mt-4 text-sm text-gray-500">Loading…</p>;
  const source = sourceLink(ticket);
  return (
    <div id="ticket-detail" tabIndex={-1} className="mt-4 bg-white border border-blue-200 rounded-lg shadow-sm p-4 space-y-3 focus:outline-none">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-semibold text-gray-900">{ticket.ticket_ref}: {ticket.title}</h3>
          <p className="text-xs text-gray-500">
            {ticket.ticket_type} · {ticket.priority} priority · {STATUS_LABEL[ticket.status]}
            {ticket.due_date ? ` · due ${ticket.due_date.slice(0, 10)}` : ''}
            {source && <> · <Link href={source.href} className="text-blue-600 hover:underline">{source.label}</Link></>}
          </p>
        </div>
        {canWrite && NEXT[ticket.status].length > 0 && (
          <div className="flex flex-wrap gap-2">
            {NEXT[ticket.status].map((s) => (
              <button key={s} type="button" disabled={busy} onClick={() => setStatus(s)} className="px-2.5 py-1 text-xs border border-gray-300 rounded hover:bg-gray-50 disabled:opacity-50">
                {s === 'closed' ? 'Close' : s === 'open' ? (ticket.status === 'resolved' ? 'Reopen' : 'Back to open') : `Mark ${STATUS_LABEL[s].toLowerCase()}`}
              </button>
            ))}
          </div>
        )}
      </div>
      {ticket.description && <p className="text-sm text-gray-700 whitespace-pre-wrap">{ticket.description}</p>}
      <div className="text-sm text-gray-700 flex flex-wrap items-center gap-2">
        <label htmlFor="ticket-assignee" className="font-medium">Assigned to</label>
        {canWrite && ticket.status !== 'closed' ? (
          <select id="ticket-assignee" value={ticket.owner_id || ''} disabled={busy} onChange={(e) => void assign(e.target.value)} className="text-sm border border-gray-300 rounded px-2 py-1.5">
            <option value="">Unassigned</option>
            {ticket.owner_id && !assignees.some((a) => a.id === ticket.owner_id) && <option value={ticket.owner_id}>{ticket.owner_name || 'Current assignee'}</option>}
            {assignees.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        ) : <span id="ticket-assignee">{ticket.owner_name || 'Unassigned'}</span>}
      </div>
      <div>
        <h4 className="text-sm font-medium text-gray-900">Comments</h4>
        {ticket.comments.length === 0 && <p className="text-xs text-gray-500 mt-1">No comments yet.</p>}
        <ul className="mt-1 space-y-1.5" role="list">
          {ticket.comments.map((c) => (
            <li key={c.id} className="text-sm text-gray-700"><span className="text-xs text-gray-500">{c.author_name || 'System'} · {when(c.created_at)}</span><br />{c.body}</li>
          ))}
        </ul>
        {canWrite && ticket.status !== 'closed' && (
          <div className="mt-2 flex gap-2">
            <input aria-label="Add a comment" value={comment} maxLength={5000} onChange={(e) => setComment(e.target.value)} className="flex-1 text-sm border border-gray-300 rounded px-2 py-1.5" placeholder="Add a comment" />
            <button type="button" onClick={post} disabled={busy || !comment.trim()} className="px-3 py-1.5 text-sm bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-50">Comment</button>
          </div>
        )}
      </div>
      {error && <p className="text-xs text-red-600" role="alert">{error}</p>}
    </div>
  );
}

/**
 * Native tickets. ControlWeave owns the ticket.
 * Shown to people who can read POA&M items; `?ticket=<id>` opens one.
 */
export default function TicketsPanel() {
  const { user } = useAuth();
  const searchParams = useSearchParams();
  const canRead = hasPermission(user, 'controls.read');
  const canWrite = hasPermission(user, 'controls.write');
  // Matches the API: POA&M tickets and tickets with no source both need controls.write.
  const canWriteTicket = (_sourceType: string | null | undefined) => canWrite;
  const [filter, setFilter] = useState('active');
  const [items, setItems] = useState<Ticket[] | null>(null);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState(searchParams.get('ticket') || '');
  const [title, setTitle] = useState('');
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState('');

  const load = useCallback(() => {
    const params = filter === 'mine' ? { status: 'active', mine: true } : filter === 'unassigned' ? { status: 'active', unassigned: true } : { status: filter || undefined };
    ticketsAPI.list({ ...params, limit: 100 })
      .then((res) => { setItems(res.data.data.items); setError(''); })
      .catch((err: unknown) => setError(failure(err, 'Could not load the tickets.')));
  }, [filter]);
  useEffect(() => { if (canRead) load(); }, [canRead, load]);
  if (!canRead) return null;

  const create = async () => {
    if (!title.trim()) return;
    setCreating(true);
    setNotice('');
    setError('');
    try {
      const res = await ticketsAPI.create({ title: title.trim() });
      setTitle('');
      setSelected(res.data.data.id);
      setNotice(`Opened ${res.data.data.ticket_ref}`);
      load();
    } catch (err: unknown) { setError(failure(err, 'Could not open the ticket.')); } finally { setCreating(false); }
  };

  return (
    <section className="mb-10" aria-labelledby="tickets-heading">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="tickets-heading" className="text-lg font-semibold text-gray-900">Tickets</h2>
        <div role="group" aria-label="Ticket filter" className="flex gap-1">
          {FILTERS.map((f) => (
            <button key={f.label} type="button" aria-pressed={filter === f.value} onClick={() => setFilter(f.value)}
              className={`px-2.5 py-1 text-xs rounded border ${filter === f.value ? 'bg-blue-600 text-white border-blue-600' : 'border-gray-300 text-gray-700 hover:bg-gray-50'}`}>{f.label}</button>
          ))}
        </div>
      </div>
      <p className="text-sm text-gray-500 mt-1">
        Work items opened here or from a POA&amp;M item, tracked in ControlWeave. Closing a ticket does not close its POA&amp;M item.
      </p>
      {error && <div className="mt-3 p-3 bg-red-50 border border-red-200 text-red-700 rounded-lg text-sm" role="alert">{error}</div>}
      {notice && <div className="mt-3 p-3 bg-green-50 border border-green-200 text-green-700 rounded-lg text-sm" role="status">{notice}</div>}
      {!canWrite && <p className="mt-3 text-sm text-amber-700" role="status">Your account can read tickets but lacks permission to open or change them.</p>}
      {canWrite && (
        <div className="mt-3 flex gap-2">
          <input aria-label="New ticket title" value={title} maxLength={300} onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void create(); }}
            className="flex-1 text-sm border border-gray-300 rounded px-2 py-1.5" placeholder="Open a ticket" />
          <button type="button" onClick={create} disabled={creating || !title.trim()} className="px-3 py-1.5 text-sm bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-50">Open</button>
        </div>
      )}
      {items === null && !error && <p className="mt-3 text-sm text-gray-500">Loading…</p>}
      {items !== null && items.length === 0 && <p className="mt-3 text-sm text-gray-500">No tickets match this filter.</p>}
      {items !== null && items.length > 0 && (
        <ul className="mt-3 space-y-2" role="list">
          {items.map((t) => (
            <li key={t.id}>
              <button type="button" onClick={() => setSelected(t.id)} aria-current={selected === t.id}
                className={`w-full text-left bg-white border rounded-lg px-4 py-3 shadow-sm flex flex-wrap items-center justify-between gap-2 hover:bg-gray-50 ${selected === t.id ? 'border-blue-400' : 'border-gray-200'}`}>
                <span className="min-w-0"><span className="font-medium text-gray-900">{t.ticket_ref}</span> <span className="text-gray-700">{t.title}</span></span>
                <span className="text-xs text-gray-500">
                  {t.ticket_type} · {t.priority} · {STATUS_LABEL[t.status]} · {t.owner_name || 'unassigned'}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {selected && <TicketDetailView id={selected} canWriteTicket={canWriteTicket} onChanged={load} />}
    </section>
  );
}
