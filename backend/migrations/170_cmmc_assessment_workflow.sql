-- 170_cmmc_assessment_workflow.sql
-- Ships in the release after v2026.11.0. Ported from ControlWeaver-Pro (its migration 190).
--
-- 190: CMMC Level 2 objective responses, independent review and immutable snapshots.
-- Additive; objective/rule content continues to come from the verified sources.
ALTER TABLE cmmc_packages ADD COLUMN IF NOT EXISTS assessment_revision INTEGER NOT NULL DEFAULT 0;
CREATE UNIQUE INDEX IF NOT EXISTS cmmc_package_org_identity ON cmmc_packages(organization_id, id);
CREATE UNIQUE INDEX IF NOT EXISTS cmmc_scope_org_identity ON cmmc_scope_versions(organization_id, package_id, id);

CREATE TABLE IF NOT EXISTS cmmc_rule_sets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL,
  version TEXT NOT NULL,
  level TEXT NOT NULL,
  citation TEXT NOT NULL,
  data JSONB NOT NULL,
  sha384 TEXT NOT NULL CHECK (sha384 ~ '^[0-9a-f]{96}$'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(code, version)
);

CREATE TABLE IF NOT EXISTS cmmc_objective_responses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL,
  package_id UUID NOT NULL,
  scope_version_id UUID NOT NULL,
  objective_id UUID NOT NULL REFERENCES cmmc_objectives(id) ON DELETE RESTRICT,
  determination TEXT NOT NULL CHECK (determination IN ('met','not_met','not_applicable','not_assessed')),
  methods TEXT[] NOT NULL DEFAULT '{}' CHECK (methods <@ ARRAY['examine','interview','test']::TEXT[]),
  implementation_statement TEXT NOT NULL DEFAULT '' CHECK (length(implementation_statement) <= 12000),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
  responder_id UUID NOT NULL,
  reviewer_id UUID,
  reviewed_version INTEGER,
  review_notes TEXT,
  reviewed_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY(organization_id,package_id) REFERENCES cmmc_packages(organization_id,id) ON DELETE RESTRICT,
  FOREIGN KEY(organization_id,package_id,scope_version_id) REFERENCES cmmc_scope_versions(organization_id,package_id,id) ON DELETE RESTRICT,
  UNIQUE(organization_id,package_id,scope_version_id,objective_id),
  CHECK (reviewer_id IS NULL OR (reviewer_id <> responder_id AND reviewed_version = version AND reviewed_at IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS cmmc_response_objective ON cmmc_objective_responses(objective_id);
CREATE INDEX IF NOT EXISTS cmmc_response_scope ON cmmc_objective_responses(scope_version_id);

CREATE TABLE IF NOT EXISTS cmmc_objective_evidence (
  organization_id UUID NOT NULL,
  response_id UUID NOT NULL REFERENCES cmmc_objective_responses(id) ON DELETE RESTRICT,
  evidence_id UUID NOT NULL REFERENCES evidence(id) ON DELETE RESTRICT,
  integrity_hash_sha256 TEXT NOT NULL CHECK(integrity_hash_sha256 ~ '^([0-9a-fA-F]{96}|[0-9a-fA-F]{64})$'), -- SHA-384 in this edition; legacy SHA-256 accepted
  file_size BIGINT NOT NULL CHECK(file_size >= 0),
  PRIMARY KEY(organization_id,response_id,evidence_id)
);
CREATE INDEX IF NOT EXISTS cmmc_objective_evidence_document ON cmmc_objective_evidence(evidence_id);

-- Actor UUIDs are historical identities, not cascading references to mutable users.
CREATE TABLE IF NOT EXISTS cmmc_objective_response_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL,
  package_id UUID NOT NULL,
  scope_version_id UUID NOT NULL,
  response_id UUID NOT NULL REFERENCES cmmc_objective_responses(id) ON DELETE RESTRICT,
  actor_id UUID NOT NULL,
  event_type TEXT NOT NULL CHECK(event_type IN ('response_saved','response_reviewed')),
  snapshot JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY(organization_id,package_id) REFERENCES cmmc_packages(organization_id,id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS cmmc_response_history_package ON cmmc_objective_response_history(organization_id,package_id,created_at);
CREATE INDEX IF NOT EXISTS cmmc_response_history_response ON cmmc_objective_response_history(response_id);
CREATE INDEX IF NOT EXISTS cmmc_response_history_scope ON cmmc_objective_response_history(scope_version_id);

CREATE TABLE IF NOT EXISTS cmmc_score_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL,
  package_id UUID NOT NULL,
  scope_version_id UUID NOT NULL,
  assessment_revision INTEGER NOT NULL,
  rule_set_id UUID NOT NULL REFERENCES cmmc_rule_sets(id) ON DELETE RESTRICT,
  input_snapshot JSONB NOT NULL,
  result JSONB NOT NULL,
  sha384 TEXT NOT NULL CHECK(sha384 ~ '^[0-9a-f]{96}$'),
  created_by UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY(organization_id,package_id) REFERENCES cmmc_packages(organization_id,id) ON DELETE RESTRICT,
  FOREIGN KEY(organization_id,package_id,scope_version_id) REFERENCES cmmc_scope_versions(organization_id,package_id,id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS cmmc_score_package ON cmmc_score_snapshots(organization_id,package_id,created_at DESC);
CREATE INDEX IF NOT EXISTS cmmc_score_rules ON cmmc_score_snapshots(rule_set_id);
CREATE INDEX IF NOT EXISTS cmmc_score_scope ON cmmc_score_snapshots(scope_version_id);

CREATE TABLE IF NOT EXISTS cmmc_package_exports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL,
  package_id UUID NOT NULL,
  score_snapshot_id UUID NOT NULL REFERENCES cmmc_score_snapshots(id) ON DELETE RESTRICT,
  export_snapshot JSONB NOT NULL,
  manifest_sha384 TEXT NOT NULL CHECK(manifest_sha384 ~ '^[0-9a-f]{96}$'),
  archive_sha384 TEXT NOT NULL CHECK(archive_sha384 ~ '^[0-9a-f]{96}$'),
  created_by UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY(organization_id,package_id) REFERENCES cmmc_packages(organization_id,id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS cmmc_export_package ON cmmc_package_exports(organization_id,package_id,created_at DESC);
CREATE INDEX IF NOT EXISTS cmmc_export_score ON cmmc_package_exports(score_snapshot_id);

CREATE OR REPLACE FUNCTION cmmc_assessment_insert_only() RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'CMMC assessment history, rules, scores and exports are insert-only' USING ERRCODE='55000';
END;
$$ LANGUAGE plpgsql;
DO $$
DECLARE table_name TEXT;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['cmmc_rule_sets','cmmc_objective_response_history','cmmc_score_snapshots','cmmc_package_exports'] LOOP
    IF NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgname=table_name || '_insert_only') THEN
      EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION cmmc_assessment_insert_only()', table_name || '_insert_only', table_name);
    END IF;
  END LOOP;
END;
$$;
