'use client';

import { Suspense } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import TicketsPanel from '@/components/tickets/TicketsPanel';

/** Native tickets: standalone work items and POA&M remediation tickets. `?ticket=<id>` opens one. */
export default function TicketsPage() {
  return (
    <DashboardLayout>
      <div className="max-w-6xl mx-auto px-4 py-8">
        <Suspense fallback={null}><TicketsPanel /></Suspense>
      </div>
    </DashboardLayout>
  );
}
