-- 167_native_tickets.sql
-- Ships in the release after v2026.11.0. Ported from ControlWeaver-Pro.
--
-- Native tickets. ControlWeave tracks remediation work itself.
--
--   * A ticket is native and authoritative for its own status.
--   * A ticket may point at a POA&M item. One open ticket per item; closing it
--     frees the item for a new one.
--   * Numbers run per organization (TKT-1, TKT-2, ...).
--
-- ControlWeaver-Pro also mirrors tickets to an outside ticketing system. That
-- mirror depends on connectors this edition does not ship, so its columns are
-- not created here.
--
-- Forward-only and idempotent.

CREATE TABLE IF NOT EXISTS tickets (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id       UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  ticket_number         BIGINT NOT NULL,
  ticket_type           TEXT NOT NULL DEFAULT 'request'
                          CHECK (ticket_type IN ('change', 'request', 'remediation')),
  title                 TEXT NOT NULL,
  description           TEXT,
  status                TEXT NOT NULL DEFAULT 'open'
                          CHECK (status IN ('open', 'in_progress', 'resolved', 'closed')),
  priority              TEXT NOT NULL DEFAULT 'medium'
                          CHECK (priority IN ('low', 'medium', 'high', 'critical')),
  owner_id              UUID REFERENCES users(id) ON DELETE SET NULL,
  due_date              DATE,
  source_type           TEXT CHECK (source_type IS NULL OR source_type IN ('poam')),
  source_id             UUID,
  created_by            UUID REFERENCES users(id) ON DELETE SET NULL,
  resolved_at           TIMESTAMPTZ,
  closed_at             TIMESTAMPTZ,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT tickets_source_pair CHECK ((source_type IS NULL) = (source_id IS NULL))
);

-- SECURITY: numbers are unique per organization, never across tenants.
CREATE UNIQUE INDEX IF NOT EXISTS uq_tickets_org_number ON tickets (organization_id, ticket_number);

-- One open ticket per source record; a closed ticket frees the source for a new one.
CREATE UNIQUE INDEX IF NOT EXISTS uq_tickets_open_source
  ON tickets (organization_id, source_type, source_id)
  WHERE source_type IS NOT NULL AND status <> 'closed';

CREATE INDEX IF NOT EXISTS idx_tickets_org_status ON tickets (organization_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_tickets_owner ON tickets (organization_id, owner_id) WHERE owner_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS ticket_comments (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  ticket_id       UUID NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  author_id       UUID REFERENCES users(id) ON DELETE SET NULL,
  body            TEXT NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ticket_comments_ticket ON ticket_comments (organization_id, ticket_id, created_at);
