// @tier: community
'use strict';
const router = require('express').Router();
const rateLimit = require('express-rate-limit');
const { authenticate, requirePermission } = require('../middleware/auth');
const { createOrgRateLimiter } = require('../middleware/rateLimit');
const home = require('../services/homeDashboard');
const { publishDefaults } = require('../services/homeDashboardDefaults');
const { log, serializeError } = require('../utils/logger');
router.use(rateLimit({ windowMs: 60000, max: 120 }));
router.use(authenticate, requirePermission('dashboard.read'));
router.use(createOrgRateLimiter({ windowMs: 60000, max: 60, label: 'home-dashboard' }));
router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
function endpoint(fn) {
  return async (req, res) => {
    try {
      res.json({ success: true, data: await fn(req) });
    } catch (error) {
      if (!error.status) log('error', 'dashboard.home_failed', { error: serializeError(error) });
      res
        .status(error.status || 500)
        .json({ success: false, error: error.status ? error.message : 'Unable to load your home dashboard' });
    }
  };
}
router.get(
  '/',
  endpoint((req) => home.read(req.user)),
);
router.put(
  '/',
  endpoint((req) => home.save(req)),
);
router.get(
  '/metrics/:metric',
  endpoint((req) => {
    return home.metric(req.user, req.params.metric, req.query);
  }),
);
router.get('/options/:kind', endpoint(req => {
  return home.options(req.user, req.params.kind, req.query);
}));
router.put(
  '/defaults',
  requirePermission('settings.manage'),
  endpoint(async (req) => publishDefaults(req, await home.catalog(req.user))),
);
module.exports = router;
