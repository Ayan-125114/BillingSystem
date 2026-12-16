const express = require('express');
const { getDashboardSummary } = require('../services/analyticsService');

function createDashboardRoutes({ db, requireAuth, requireRoles }) {
  const dashRouter = express.Router();
  dashRouter.use(requireAuth);

  dashRouter.get('/', (req, res) => {
    const summary = getDashboardSummary(db, req.user.role);
    res.json(summary);
  });

  const auditRouter = express.Router();
  auditRouter.use(requireAuth, requireRoles('admin', 'manager'));

  auditRouter.get('/', (req, res) => {
    const limit = Math.min(200, Math.max(10, Number(req.query.limit) || 100));
    const logs = db.prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT ?').all(limit);
    res.json({ logs });
  });

  return { dashRouter, auditRouter };
}

module.exports = { createDashboardRoutes };
