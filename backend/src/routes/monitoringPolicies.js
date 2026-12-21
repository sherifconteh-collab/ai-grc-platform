'use strict';
const express = require('express');
const rateLimit = require('express-rate-limit');
const { authenticate,requirePermission } = require('../middleware/auth');
const service = require('../services/monitoringPolicyService');
const { log } = require('../utils/logger');
const router = express.Router();
router.use(rateLimit({ windowMs:15*60*1000,max:180 }));
router.use(authenticate);
router.use(requirePermission('implementations.read'),requirePermission('evidence.read'));
router.use((_req,res,next) => { res.setHeader('Cache-Control','no-store'); next(); });
function handle(task) {
 return async (req,res) => {
  try { res.json({ success:true,data:await task(req) }); }
  catch (error) {
   if (error instanceof service.MonitoringError) return res.status(error.status).json({ success:false,error:error.message });
   log('error','monitoring.policy_request_failed',{ code:error.code || 'unexpected' });
   res.status(500).json({ success:false,error:'Monitoring policy operation failed' });
  }
 };
}
router.get('/rules',handle(async req => (await require('../config/database').query(`SELECT r.id,r.name,r.enabled,
 COALESCE((SELECT jsonb_agg(jsonb_build_object('id',c.id,'code',c.control_id,'title',c.title) ORDER BY c.control_id) FROM framework_controls c WHERE c.id=ANY(r.control_ids)),'[]'::jsonb) AS controls
 FROM evidence_collection_rules r WHERE r.organization_id=$1 AND cardinality(r.control_ids)>0 ORDER BY r.created_at DESC,r.id LIMIT 100`, [req.user.organization_id])).rows));
router.get('/policies',handle(req => service.listPolicies(req.user.organization_id)));
router.put('/policies',requirePermission('implementations.write'),requirePermission('ai.use'),handle(req => service.savePolicy(req.user.organization_id,req.user.id,req.body)));
router.get('/runs',handle(req => service.listRuns(req.user.organization_id,req.query.before)));
router.get('/runs/:id/history',handle(req => service.runHistory(req.user.organization_id,req.params.id)));
router.post('/runs/:id/retry',requirePermission('implementations.write'),requirePermission('ai.use'),handle(req => service.retryRun(req.user.organization_id,req.params.id,req.user.id)));
router.post('/process',rateLimit({ windowMs:60000,max:3 }),requirePermission('implementations.write'),requirePermission('ai.use'),handle(req => require('../services/jobService').processPendingJobs({ organizationId:req.user.organization_id,limit:1,jobType:'monitoring_reassessment' })));
module.exports = router;
