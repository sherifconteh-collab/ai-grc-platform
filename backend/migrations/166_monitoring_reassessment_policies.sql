-- 166_monitoring_reassessment_policies.sql
-- Ships in the release after v2026.11.0. Ported from ControlWeaver-Pro.
--
-- Continuous monitoring reassessment: an organization opts a collection rule
-- (and up to 25 of its mapped controls) into reassessment. When the rule
-- collects fresh evidence, a durable job asks the organization's own AI
-- provider (BYOK) whether the control status should change. The answer is only
-- ever a pending suggestion; a human approves or rejects it.
--
-- evidence_digest holds evidence.integrity_hash_sha256 as it was when the run
-- was queued. In this edition that column carries a SHA-384 digest (see
-- migration 128), so the name here is algorithm-neutral.
-- Explicit opt-in reassessment; collection success and durable jobs commit together.
CREATE TABLE IF NOT EXISTS monitoring_reassessment_policies (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
 rule_id UUID NOT NULL REFERENCES evidence_collection_rules(id) ON DELETE RESTRICT,
 control_ids UUID[] NOT NULL CHECK(cardinality(control_ids) BETWEEN 1 AND 25),
 max_age_hours INTEGER NOT NULL DEFAULT 168 CHECK(max_age_hours BETWEEN 1 AND 720),
 enabled BOOLEAN NOT NULL DEFAULT false,
 version INTEGER NOT NULL DEFAULT 1 CHECK(version > 0),
 authorized_by UUID NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 UNIQUE(organization_id,rule_id)
);
CREATE INDEX IF NOT EXISTS monitoring_policy_rule ON monitoring_reassessment_policies(rule_id);
CREATE TABLE IF NOT EXISTS monitoring_reassessment_runs (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
 policy_id UUID NOT NULL REFERENCES monitoring_reassessment_policies(id) ON DELETE RESTRICT,
 policy_version INTEGER NOT NULL,
 rule_id UUID NOT NULL REFERENCES evidence_collection_rules(id) ON DELETE RESTRICT,
 control_id UUID NOT NULL REFERENCES framework_controls(id) ON DELETE RESTRICT,
 evidence_id UUID NOT NULL REFERENCES evidence(id) ON DELETE RESTRICT,
 evidence_digest TEXT,
 evidence_size BIGINT,
 evidence_created_at TIMESTAMPTZ NOT NULL,
 status TEXT NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','running','retry','blocked','failed','no_change','suggested','cancelled','superseded')),
 attempts INTEGER NOT NULL DEFAULT 0,
 lease_token UUID,
 lease_until TIMESTAMPTZ,
 error_code TEXT,
 provider TEXT,
 model TEXT,
 current_status TEXT,
 job_id UUID REFERENCES platform_jobs(id) ON DELETE RESTRICT,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 UNIQUE(policy_id,policy_version,control_id,evidence_id)
);
CREATE INDEX IF NOT EXISTS monitoring_runs_org ON monitoring_reassessment_runs(organization_id,created_at DESC,id);
CREATE INDEX IF NOT EXISTS monitoring_runs_rule ON monitoring_reassessment_runs(rule_id);
CREATE INDEX IF NOT EXISTS monitoring_runs_control ON monitoring_reassessment_runs(control_id);
CREATE INDEX IF NOT EXISTS monitoring_runs_evidence ON monitoring_reassessment_runs(evidence_id);
CREATE INDEX IF NOT EXISTS monitoring_runs_job ON monitoring_reassessment_runs(job_id);
CREATE TABLE IF NOT EXISTS monitoring_reassessment_attempts (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
 run_id UUID NOT NULL REFERENCES monitoring_reassessment_runs(id) ON DELETE RESTRICT,
 event TEXT NOT NULL,
 details JSONB NOT NULL DEFAULT '{}'::jsonb,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS monitoring_attempt_run ON monitoring_reassessment_attempts(organization_id,run_id,created_at);
ALTER TABLE pending_control_assessments ADD COLUMN IF NOT EXISTS monitoring_run_id UUID REFERENCES monitoring_reassessment_runs(id) ON DELETE RESTRICT;
ALTER TABLE pending_control_assessments ADD COLUMN IF NOT EXISTS provenance JSONB NOT NULL DEFAULT '{}'::jsonb;
CREATE UNIQUE INDEX IF NOT EXISTS pending_assessment_monitoring_run ON pending_control_assessments(monitoring_run_id) WHERE monitoring_run_id IS NOT NULL;

CREATE OR REPLACE FUNCTION queue_monitoring_reassessment() RETURNS TRIGGER AS $$
DECLARE candidate RECORD; queued_run_id UUID; queued_job_id UUID;
BEGIN
 IF NEW.last_run_status IS DISTINCT FROM 'success' OR NEW.last_evidence_id IS NULL OR NOT NEW.enabled THEN RETURN NEW; END IF;
 IF NEW.last_evidence_id IS NOT DISTINCT FROM OLD.last_evidence_id AND OLD.last_run_status='success' THEN RETURN NEW; END IF;
 FOR candidate IN
  SELECT p.id AS policy_id,p.version,c.control_id,e.id AS evidence_id,e.integrity_hash_sha256,e.file_size,e.created_at
  FROM monitoring_reassessment_policies p
  CROSS JOIN LATERAL unnest(p.control_ids) c(control_id)
  JOIN evidence e ON e.id=NEW.last_evidence_id AND e.organization_id=NEW.organization_id
  JOIN evidence_control_links l ON l.evidence_id=e.id AND l.control_id=c.control_id AND l.organization_id=NEW.organization_id
  WHERE p.organization_id=NEW.organization_id AND p.rule_id=NEW.id AND p.enabled AND c.control_id=ANY(NEW.control_ids)
 LOOP
  INSERT INTO monitoring_reassessment_runs(organization_id,policy_id,policy_version,rule_id,control_id,evidence_id,evidence_digest,evidence_size,evidence_created_at)
  VALUES(NEW.organization_id,candidate.policy_id,candidate.version,NEW.id,candidate.control_id,candidate.evidence_id,candidate.integrity_hash_sha256,candidate.file_size,candidate.created_at)
  ON CONFLICT(policy_id,policy_version,control_id,evidence_id) DO NOTHING RETURNING id INTO queued_run_id;
  IF queued_run_id IS NOT NULL THEN
   INSERT INTO platform_jobs(organization_id,job_type,payload,max_attempts)
   VALUES(NEW.organization_id,'monitoring_reassessment',jsonb_build_object('runId',queued_run_id),3) RETURNING id INTO queued_job_id;
   UPDATE monitoring_reassessment_runs SET job_id=queued_job_id WHERE id=queued_run_id;
   INSERT INTO monitoring_reassessment_attempts(organization_id,run_id,event) VALUES(NEW.organization_id,queued_run_id,'queued');
  END IF;
 END LOOP;
 RETURN NEW;
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS queue_monitoring_reassessment ON evidence_collection_rules;
CREATE TRIGGER queue_monitoring_reassessment AFTER UPDATE OF last_run_status,last_evidence_id ON evidence_collection_rules FOR EACH ROW EXECUTE FUNCTION queue_monitoring_reassessment();
