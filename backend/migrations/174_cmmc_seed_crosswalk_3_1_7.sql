-- 174_cmmc_seed_crosswalk_3_1_7.sql
-- Ships in the release after v2026.11.0. Ported from ControlWeaver-Pro (its migration 202).
--
-- Migration 202: correct the CMMC crosswalk for AC.L2-3.1.7 (03.01.05 -> 03.01.07)
--
-- Why: issue #957 — the CMMC seed (controlweave/backend/scripts/seed-frameworks.js)
-- maps AC.L2-3.1.7 to NIST 800-171 Rev 3 03.01.05 ("Least Privilege") instead of
-- 03.01.07 ("Least Privilege – Privileged Functions"). The practice text —
-- "Prevent non-privileged users from executing privileged functions and capture
-- the execution of such functions in audit logs" — is 03.01.07, not 03.01.05.
-- The seed fix alone does not repair deployed databases (the seed never
-- re-runs), so this migration corrects the rows already stored in
-- control_mappings. (The issue body calls the table "control_crosswalks";
-- the table is control_mappings — see migration 001 and the seed INSERT.)
-- Forward-only; safe to re-run. On a fresh database (no crosswalk rows yet)
-- it matches nothing. If the corrected row already exists (e.g. a later seed
-- ran first), the NOT EXISTS guard leaves it alone instead of creating a
-- duplicate. Only the target changes; mapping_type and similarity_score (90)
-- are preserved. No deployed migration is edited.

UPDATE control_mappings cm
SET target_control_id = tgt.id
FROM framework_controls src
JOIN frameworks src_fw
  ON src_fw.id = src.framework_id
 AND src_fw.code = 'cmmc_2.0'
JOIN framework_controls old_tgt
  ON old_tgt.control_id = '03.01.05'
JOIN frameworks old_tgt_fw
  ON old_tgt_fw.id = old_tgt.framework_id
 AND old_tgt_fw.code = 'nist_800_171'
JOIN framework_controls tgt
  ON tgt.control_id = '03.01.07'
JOIN frameworks tgt_fw
  ON tgt_fw.id = tgt.framework_id
 AND tgt_fw.code = 'nist_800_171'
WHERE cm.source_control_id = src.id
  AND src.control_id = 'AC.L2-3.1.7'
  AND old_tgt.id = cm.target_control_id
  AND NOT EXISTS (
    SELECT 1
    FROM control_mappings cm2
    WHERE cm2.source_control_id = cm.source_control_id
      AND cm2.target_control_id = tgt.id
  );
