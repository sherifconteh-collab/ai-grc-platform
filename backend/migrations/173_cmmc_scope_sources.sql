-- 173_cmmc_scope_sources.sql
-- Ships in the release after v2026.11.0. Ported from ControlWeaver-Pro (its migration 198).
--
-- Immutable scope references retain minimal source snapshots after source changes.
ALTER TABLE cmmc_scope_assets ADD COLUMN IF NOT EXISTS asset_id UUID;
CREATE UNIQUE INDEX cmmc_scope_org_pair ON cmmc_scope_versions(organization_id,id);
CREATE TABLE cmmc_scope_providers (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 organization_id UUID NOT NULL,
 scope_version_id UUID NOT NULL,
 provider_id UUID NOT NULL,
 provider_type TEXT NOT NULL CHECK(provider_type IN ('vendor','cots')),
 snapshot JSONB NOT NULL CHECK(jsonb_typeof(snapshot)='object'),
 UNIQUE(organization_id,scope_version_id,id),
 UNIQUE(scope_version_id,provider_type,provider_id),
 FOREIGN KEY(organization_id,scope_version_id) REFERENCES cmmc_scope_versions(organization_id,id) ON DELETE RESTRICT
);
CREATE FUNCTION cmmc_scope_provider_source() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.provider_type='vendor' THEN
  IF NOT EXISTS(SELECT 1 FROM tprm_vendors WHERE id=NEW.provider_id AND organization_id=NEW.organization_id) THEN RAISE EXCEPTION 'CMMC provider crosses organizations' USING ERRCODE='23514'; END IF;
 ELSE
  IF NOT EXISTS(SELECT 1 FROM cots_products WHERE id=NEW.provider_id AND organization_id=NEW.organization_id) THEN RAISE EXCEPTION 'CMMC product crosses organizations' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER cmmc_scope_provider_source BEFORE INSERT ON cmmc_scope_providers FOR EACH ROW EXECUTE FUNCTION cmmc_scope_provider_source();
CREATE TRIGGER cmmc_scope_providers_insert_only BEFORE UPDATE OR DELETE ON cmmc_scope_providers FOR EACH ROW EXECUTE FUNCTION cmmc_assessment_insert_only();
ALTER TABLE cmmc_objective_responses ADD COLUMN responsibility TEXT NOT NULL DEFAULT 'organization' CHECK(responsibility IN ('organization','shared','inherited')),
 ADD COLUMN scope_provider_id UUID,
 ADD CONSTRAINT cmmc_response_provider_scope FOREIGN KEY(organization_id,scope_version_id,scope_provider_id) REFERENCES cmmc_scope_providers(organization_id,scope_version_id,id),
 ADD CONSTRAINT cmmc_response_responsibility CHECK((responsibility='organization' AND scope_provider_id IS NULL) OR (responsibility<>'organization' AND scope_provider_id IS NOT NULL));

CREATE TRIGGER cmmc_scope_providers_no_truncate BEFORE TRUNCATE ON cmmc_scope_providers FOR EACH STATEMENT EXECUTE FUNCTION cmmc_assessment_insert_only();
CREATE FUNCTION cmmc_scope_asset_source() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.asset_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM assets WHERE id=NEW.asset_id AND organization_id=NEW.organization_id) THEN RAISE EXCEPTION 'CMMC asset crosses organizations' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER cmmc_scope_asset_source BEFORE INSERT ON cmmc_scope_assets FOR EACH ROW EXECUTE FUNCTION cmmc_scope_asset_source();
