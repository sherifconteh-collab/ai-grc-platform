'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ticketsAPI, Ticket } from '@/lib/api';
import { recordLinks } from '@/lib/deepLinks';

interface PoamNativeTicketProps {
  poamItemId: string;
  canWrite: boolean;
}

function failure(err: unknown): string {
  const data = (err as { response?: { data?: { error?: unknown } } })?.response?.data;
  return typeof data?.error === 'string' ? data.error : 'Could not open the ticket.';
}

// The ControlWeave ticket for a POA&M item. Closing the ticket does not close the POA&M item, which needs its
// own evidence.
export default function PoamNativeTicket({ poamItemId, canWrite }: PoamNativeTicketProps) {
  const [ticket, setTicket] = useState<Ticket | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    // No status filter: the list puts an open ticket first and a closed one last, so the first row is the open ticket
    // if there is one, else the latest closed one.
    ticketsAPI.list({ source_type: 'poam', source_id: poamItemId, limit: 1 })
      .then((res) => setTicket(res.data.data.items[0] || null))
      .catch(() => setTicket(null));
  }, [poamItemId]);
  useEffect(() => { load(); }, [load]);

  const open = async () => {
    setBusy(true); setError('');
    try { await ticketsAPI.create({ source_type: 'poam', source_id: poamItemId }); load(); } catch (err: unknown) { setError(failure(err)); } finally { setBusy(false); }
  };

  if (ticket === undefined || (!ticket && !canWrite)) return null;
  return (
    <section className="bg-white border border-gray-200 rounded-lg shadow-sm p-4 space-y-2">
      <h2 className="text-sm font-semibold text-gray-900">Ticket</h2>
      {ticket ? (
        <p className="text-sm text-gray-700">
          <Link href={recordLinks.ticket(ticket.id)} className="text-blue-700 hover:underline">{ticket.ticket_ref}</Link>
          {' '}- {ticket.status.replace('_', ' ')}
        </p>
      ) : null}
      {(!ticket || ticket.status === 'closed') && canWrite && (
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={open} disabled={busy} className="px-3 py-1.5 text-sm bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-50">
            {busy ? 'Opening…' : ticket ? 'Open a new ticket' : 'Open a ticket'}
          </button>
          <span className="text-xs text-gray-500">Tracks the work in ControlWeave. Closing it does not close this item.</span>
        </div>
      )}
      {error && <p className="text-xs text-red-600" role="alert">{error}</p>}
    </section>
  );
}
