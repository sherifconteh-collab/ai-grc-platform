'use strict';

const express = require('express');
const rateLimit = require('express-rate-limit');
const router = express.Router();
const { authenticate, requirePermission } = require('../middleware/auth');
const { createRateLimiter } = require('../middleware/rateLimit');
const assessment = require('../services/cmmcAssessmentService');
const exportsService = require('../services/cmmcAssessmentExport');
const { log } = require('../utils/logger');

router.use(rateLimit({ windowMs: 15 * 60 * 1000, max: 180 }));
router.use(authenticate);
router.use(requirePermission('evidence.read'));
router.use((_req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });

function handle(task) {
  return async (req, res) => {
    try { await task(req, res); }
    catch (error) {
      if (error instanceof assessment.AssessmentError) return res.status(error.status).json({ success: false, error: error.message });
      log('error', 'cmmc.assessment_request_failed', { code: error.code || 'unexpected' });
      res.status(500).json({ success: false, error: 'CMMC assessment operation failed' });
    }
  };
}

router.get('/packages/:id/assessment', requirePermission('assessments.read'), handle(async (req, res) => {
  res.json({ success: true, data: await assessment.getAssessment(req.user.organization_id, req.params.id) });
}));

router.put('/packages/:id/assessment/responses', requirePermission('assessments.write'), handle(async (req, res) => {
  res.json({ success: true, data: await assessment.saveResponses(req.user.organization_id, req.params.id, req.user.id, req.body,req) });
}));

router.post('/packages/:id/assessment/responses/:responseId/review', requirePermission('assessments.write'), requirePermission('audit.write'), handle(async (req, res) => {
  res.json({ success: true, data: await assessment.reviewResponse(req.user.organization_id, req.params.id, req.params.responseId, req.user.id, req.body) });
}));

router.post('/packages/:id/assessment/reviews', requirePermission('assessments.write'), requirePermission('audit.write'), handle(async (req, res) => {
  res.json({ success: true, data: await assessment.reviewResponses(req.user.organization_id, req.params.id, req.user.id, req.body) });
}));

router.get('/packages/:id/assessment/history', requirePermission('assessments.read'), handle(async (req, res) => {
  const org = req.user.organization_id;
  const result = await assessment.transaction(async db => {
    const pkg = await assessment.packageFor(db, org, req.params.id);
    const rows = await db.query(`SELECT id,response_id,actor_id,event_type,snapshot,created_at FROM cmmc_objective_response_history
      WHERE organization_id=$1 AND package_id=$2 ORDER BY created_at DESC,id LIMIT 101`, [org, pkg.id]);
    return { items: rows.rows.slice(0, 100), truncated: rows.rows.length > 100 };
  }, true);
  res.json({ success: true, data: result });
}));

router.get('/packages/:id/assessment/scores', requirePermission('assessments.read'), handle(async (req, res) => {
  res.json({ success: true, data: await assessment.listScores(req.user.organization_id, req.params.id) });
}));

router.post('/packages/:id/assessment/scores', requirePermission('assessments.write'), handle(async (req, res) => {
  res.status(201).json({ success: true, data: await assessment.createScore(req.user.organization_id, req.params.id, req.user.id, req.body) });
}));

router.get('/packages/:id/assessment/exports', requirePermission('assessments.read'), handle(async (req, res) => {
  const org = req.user.organization_id;
  const rows = await assessment.transaction(async db => {
    const pkg = await assessment.packageFor(db, org, req.params.id);
    return (await db.query('SELECT id,score_snapshot_id,manifest_sha384,archive_sha384,created_at FROM cmmc_package_exports WHERE organization_id=$1 AND package_id=$2 ORDER BY created_at DESC,id LIMIT 50', [org, pkg.id])).rows;
  }, true);
  res.json({ success: true, data: rows, notice: exportsService.NOTICE });
}));

const exportLimiter = createRateLimiter({ label: 'cmmc-assessment-exports', windowMs: 60 * 1000, max: 3, keyGenerator: req => `org:${req.user.organization_id}` });
router.post('/packages/:id/assessment/exports', requirePermission('assessments.write'), exportLimiter, handle(async (req, res) => {
  res.status(201).json({ success: true, data: await exportsService.createExport(req.user.organization_id, req.params.id, req.user.id, req.body) });
}));

const downloadLimiter = createRateLimiter({ label: 'cmmc-assessment-downloads', windowMs: 60 * 1000, max: 5, keyGenerator: req => `org:${req.user.organization_id}` });
router.get('/packages/:id/assessment/exports/:exportId/download', requirePermission('assessments.read'), downloadLimiter, handle(async (req, res) => {
  const archive = await exportsService.downloadExport(req.user.organization_id, req.params.id, req.params.exportId, req.user.id);
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', 'attachment; filename="cmmc-preparation.zip"');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Archive-SHA384', archive.archive_sha384);
  res.send(archive.bytes);
}));

const lifecycleRecords = require('../services/cmmcLifecycleRecordsService');
router.get('/packages/:id/lifecycle/options', requirePermission('assessments.write'), handle(async(req,res)=>res.json({success:true,data:await lifecycleRecords.options(req)})));
router.get('/packages/:id/lifecycle', requirePermission('assessments.read'), handle(async(req,res)=>{
  res.json({success:true,data:await lifecycleRecords.get(req)});
}));
for (const kind of ['provider','poam','decision','affirmation','withdrawal','closeout','assessor_grant','assessor_revoke']) {
  const additional = kind==='provider' ? ['tprm.read'] : kind==='poam' ? ['controls.read','controls.write'] : ['audit.write'];
  if(['decision','affirmation','closeout','withdrawal'].includes(kind)) additional.push('cmmc.affirm');
  if(kind.startsWith('assessor_')) additional.push('settings.manage');
  router.post(`/packages/:id/lifecycle/${kind}`,requirePermission('assessments.write'),...additional.map(permission=>requirePermission(permission)),handle(async(req,res)=>{
    res.status(201).json({success:true,data:await lifecycleRecords.record(req,kind)});
  }));
}

module.exports = router;
