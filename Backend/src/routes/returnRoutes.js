const express = require('express');
const { getSettingsMap } = require('../db/database');
const { listStockReturns, createStockPurchaseReturn } = require('../services/returnService');
const { getClientIp } = require('../utils/validators');

function createReturnRoutes({ db, requireAuth }) {
  const router = express.Router();
  router.use(requireAuth);

  router.get('/', (req, res) => {
    const returns = listStockReturns(db, String(req.query.search || ''));
    res.json({ returns });
  });

  router.post('/', (req, res) => {
    const stockReturn = createStockPurchaseReturn(db, req.body, req.user, getClientIp(req));
    res.status(201).json({ stockReturn, settings: getSettingsMap(db) });
  });

  return router;
}

module.exports = { createReturnRoutes };
