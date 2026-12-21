-- 172_cmmc_affirmation_permission.sql
-- Ships in the release after v2026.11.0. Ported from ControlWeaver-Pro (its migration 196).
--
-- Explicit authority to record lifecycle decisions/affirmations. Legacy
-- organization administrators retain their existing wildcard permission.
INSERT INTO permissions(name,resource,action,description)
VALUES('cmmc.affirm','cmmc','affirm','Record authorized CMMC assessment decisions and affirmations')
ON CONFLICT(name) DO NOTHING;
-- The existing restricted assessor role still requires an active scope grant;
-- this permission alone grants no general assessment or evidence access.
INSERT INTO role_permissions(role_id,permission_id)
SELECT r.id,p.id FROM roles r CROSS JOIN permissions p
WHERE r.organization_id IS NULL AND r.name IN ('admin','cmmc_assessor_scoped')
  AND p.name='cmmc.affirm'
ON CONFLICT DO NOTHING;
