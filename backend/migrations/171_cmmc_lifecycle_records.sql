-- 171_cmmc_lifecycle_records.sql
-- Ships in the release after v2026.11.0. Ported from ControlWeaver-Pro (its migration 195).
--
-- Source-bound, append-only human lifecycle records. These record customer-entered
-- provider/assessor/affirmation facts; they do not issue a CMMC certification.
CREATE TABLE cmmc_lifecycle_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  package_id uuid NOT NULL,
  scope_version_id uuid NOT NULL,
  assessment_revision integer NOT NULL CHECK (assessment_revision>=0),
  kind text NOT NULL CHECK(kind IN ('provider','poam','decision','affirmation','withdrawal','closeout','assessor_grant','assessor_revoke')),
  score_snapshot_id uuid REFERENCES cmmc_score_snapshots(id),
  payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object' AND octet_length(payload::text)<=65536),
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY(organization_id,package_id,scope_version_id) REFERENCES cmmc_scope_versions(organization_id,package_id,id),
  UNIQUE(id,organization_id,package_id)
);
CREATE INDEX cmmc_lifecycle_package ON cmmc_lifecycle_records(organization_id,package_id,scope_version_id,created_at DESC,id DESC);
CREATE INDEX cmmc_lifecycle_score ON cmmc_lifecycle_records(score_snapshot_id);
CREATE TRIGGER cmmc_lifecycle_insert_only BEFORE UPDATE OR DELETE ON cmmc_lifecycle_records
  FOR EACH ROW EXECUTE FUNCTION cmmc_assessment_insert_only();
CREATE FUNCTION cmmc_validate_lifecycle_record() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE current_scope uuid; current_revision integer; score cmmc_score_snapshots; related cmmc_lifecycle_records;
BEGIN
  SELECT current_scope_version_id,assessment_revision INTO current_scope,current_revision FROM cmmc_packages
    WHERE id=NEW.package_id AND organization_id=NEW.organization_id;
  IF current_scope IS DISTINCT FROM NEW.scope_version_id OR current_revision IS DISTINCT FROM NEW.assessment_revision THEN
    RAISE EXCEPTION 'Lifecycle context must match current assessment' USING ERRCODE='23514';
  END IF;
  IF NOT EXISTS(SELECT 1 FROM users WHERE id=NEW.created_by AND organization_id=NEW.organization_id AND is_active) THEN
    RAISE EXCEPTION 'Lifecycle actor unavailable' USING ERRCODE='23514';
  END IF;
  IF NEW.score_snapshot_id IS NOT NULL THEN
    SELECT * INTO score FROM cmmc_score_snapshots WHERE id=NEW.score_snapshot_id AND organization_id=NEW.organization_id
      AND package_id=NEW.package_id AND scope_version_id=NEW.scope_version_id AND assessment_revision=NEW.assessment_revision;
    IF score.id IS NULL THEN RAISE EXCEPTION 'Score context mismatch' USING ERRCODE='23514'; END IF;
  END IF;
  IF NEW.kind IN ('decision','closeout') THEN
    IF score.id IS NULL OR EXISTS(SELECT 1 FROM jsonb_array_elements(score.input_snapshot->'responses') r WHERE (r->>'responder_id')::uuid=NEW.created_by)
      THEN RAISE EXCEPTION 'Independent decision recorder and current score required' USING ERRCODE='23514'; END IF;
  END IF;
  IF NEW.kind='poam' THEN
    IF NOT EXISTS(SELECT 1 FROM poam_items WHERE id=(NEW.payload->>'poam_item_id')::uuid AND organization_id=NEW.organization_id)
      OR NOT EXISTS(SELECT 1 FROM cmmc_objective_responses WHERE id=(NEW.payload->>'response_id')::uuid AND organization_id=NEW.organization_id
        AND package_id=NEW.package_id AND scope_version_id=NEW.scope_version_id AND version=(NEW.payload->>'response_version')::integer)
      THEN RAISE EXCEPTION 'POAM link crosses current assessment boundary' USING ERRCODE='23514'; END IF;
  END IF;
  IF NEW.kind IN ('affirmation','withdrawal','closeout') THEN
    SELECT * INTO related FROM cmmc_lifecycle_records WHERE id=(NEW.payload->>'decision_id')::uuid
      AND organization_id=NEW.organization_id AND package_id=NEW.package_id AND scope_version_id=NEW.scope_version_id AND kind IN ('decision','closeout');
    IF related.id IS NULL THEN RAISE EXCEPTION 'Decision context mismatch' USING ERRCODE='23514'; END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER cmmc_lifecycle_context BEFORE INSERT ON cmmc_lifecycle_records FOR EACH ROW EXECUTE FUNCTION cmmc_validate_lifecycle_record();

INSERT INTO permissions(name,resource,action,description) VALUES('cmmc.assessor.read','cmmc','assessor.read','Read explicitly granted CMMC scope and record a separate assessor decision') ON CONFLICT(name) DO NOTHING;
INSERT INTO roles(name,description,is_system_role) SELECT 'cmmc_assessor_scoped','Restricted to explicitly granted CMMC assessment scopes',true WHERE NOT EXISTS(SELECT 1 FROM roles WHERE name='cmmc_assessor_scoped' AND organization_id IS NULL);
INSERT INTO role_permissions(role_id,permission_id) SELECT r.id,p.id FROM roles r CROSS JOIN permissions p WHERE r.name='cmmc_assessor_scoped' AND r.organization_id IS NULL AND p.name='cmmc.assessor.read' ON CONFLICT DO NOTHING;

CREATE TRIGGER cmmc_lifecycle_no_truncate BEFORE TRUNCATE ON cmmc_lifecycle_records FOR EACH STATEMENT EXECUTE FUNCTION cmmc_assessment_insert_only();
