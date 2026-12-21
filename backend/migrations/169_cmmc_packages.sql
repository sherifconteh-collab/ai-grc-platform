-- 169_cmmc_packages.sql
-- Ships in the release after v2026.11.0. Ported from ControlWeaver-Pro (its migration 185).
--
-- 185: CMMC assessment packages, phase history and scope versions.
--
-- Why: the CMMC assessment workflow (docs/execution/cmmc-assessment/SPEC.md, sections 3 and 5)
-- needs a per-system record with an enforced lifecycle, an append-only history of every phase
-- change, and versioned assessment scope. Shapes follow rmf_packages and rmf_step_history
-- (migration 085) so both lifecycles can share code.
--
-- Not in this migration: objective responses, score snapshots, rule sets, providers, decisions,
-- assessor links and exports. Each arrives with the pull request that uses it (SPEC section 14).
-- Scope assets are included because the first lifecycle gate depends on them.

CREATE TABLE IF NOT EXISTS cmmc_packages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  system_id UUID REFERENCES organization_systems(id) ON DELETE SET NULL,
  engagement_id UUID REFERENCES audit_engagements(id) ON DELETE SET NULL,
  name VARCHAR(255) NOT NULL,
  description TEXT,
  level VARCHAR(10) NOT NULL DEFAULT 'level_2',
  phase VARCHAR(30) NOT NULL DEFAULT 'prepare_scope',
  status VARCHAR(30) NOT NULL DEFAULT 'not_started',
  current_scope_version_id UUID,
  affirming_official VARCHAR(255),
  affirming_official_title VARCHAR(255),
  assessor_org VARCHAR(255),
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT cmmc_packages_level_valid CHECK (level IN ('level_1', 'level_2')),
  CONSTRAINT cmmc_packages_phase_valid CHECK (
    phase IN ('prepare_scope', 'self_assess', 'remediate', 'affirm_or_request', 'assessor_review', 'decision', 'maintain')
  ),
  CONSTRAINT cmmc_packages_status_valid CHECK (
    status IN ('not_started', 'in_progress', 'conditional', 'final', 'expired', 'withdrawn')
  )
);

-- One package per system and level; packages without a linked system are not constrained.
CREATE UNIQUE INDEX IF NOT EXISTS idx_cmmc_packages_system_level
  ON cmmc_packages (organization_id, system_id, level) WHERE system_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_cmmc_packages_org
  ON cmmc_packages (organization_id, phase, updated_at DESC);

CREATE TABLE IF NOT EXISTS cmmc_phase_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  package_id UUID NOT NULL REFERENCES cmmc_packages(id) ON DELETE CASCADE,
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  from_phase VARCHAR(30),
  to_phase VARCHAR(30) NOT NULL,
  action VARCHAR(20) NOT NULL,
  notes TEXT,
  artifacts JSONB NOT NULL DEFAULT '{}'::jsonb,
  performed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  performed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT cmmc_phase_history_action_valid CHECK (action IN ('advance', 'revert', 'reset', 'note'))
);

CREATE INDEX IF NOT EXISTS idx_cmmc_phase_history_package
  ON cmmc_phase_history (package_id, performed_at DESC);

-- Append-only: a new version for every scope change. The package points at the current one.
CREATE TABLE IF NOT EXISTS cmmc_scope_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  package_id UUID NOT NULL REFERENCES cmmc_packages(id) ON DELETE CASCADE,
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL,
  boundary_text TEXT NOT NULL,
  cui_data_flows JSONB NOT NULL DEFAULT '[]'::jsonb,
  personnel JSONB NOT NULL DEFAULT '[]'::jsonb,
  facilities JSONB NOT NULL DEFAULT '[]'::jsonb,
  change_reason TEXT,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT cmmc_scope_versions_unique UNIQUE (package_id, version_number)
);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'cmmc_packages_current_scope_fk') THEN
    ALTER TABLE cmmc_packages
      ADD CONSTRAINT cmmc_packages_current_scope_fk
      FOREIGN KEY (current_scope_version_id) REFERENCES cmmc_scope_versions(id) ON DELETE SET NULL;
  END IF;
END;
$$;

-- Asset categories follow the CMMC scoping guidance categories listed in SPEC section 3.
CREATE TABLE IF NOT EXISTS cmmc_scope_assets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  scope_version_id UUID NOT NULL REFERENCES cmmc_scope_versions(id) ON DELETE CASCADE,
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  asset_name VARCHAR(255) NOT NULL,
  category VARCHAR(40) NOT NULL,
  in_scope BOOLEAN NOT NULL DEFAULT TRUE,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT cmmc_scope_assets_category_valid CHECK (
    category IN ('cui_asset', 'security_protection_asset', 'contractor_risk_managed_asset', 'specialized_asset', 'out_of_scope')
  )
);

CREATE INDEX IF NOT EXISTS idx_cmmc_scope_assets_version
  ON cmmc_scope_assets (scope_version_id);
