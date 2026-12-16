const express = require('express');
const { getSettingsMap } = require('../db/database');
const { createBill, getBillDetails, listBills, reprintBill } = require('../services/billingService');
const { AppError, getClientIp } = require('../utils/validators');

function createBillRoutes({ db, requireAuth }) {
  const router = express.Router();
  router.use(requireAuth);

  router.get('/', (req, res) => {
    const bills = listBills(db, String(req.query.search || ''));
    res.json({ bills });
  });

  router.get('/:id', (req, res) => {
    const bill = getBillDetails(db, req.params.id);
    if (!bill) throw new AppError(404, 'Bill not found', 'NOT_FOUND');
    res.json({ bill, settings: getSettingsMap(db) });
  });

  router.post('/', (req, res) => {
    const bill = createBill(db, req.body, req.user, getClientIp(req));
    res.status(201).json({ bill, settings: getSettingsMap(db) });
  });

  router.post('/:id/reprint', (req, res) => {
    const { bill, discountDiff } = reprintBill(db, Number(req.params.id), req.body, req.user, getClientIp(req));
    res.json({ bill, discountDiff, settings: getSettingsMap(db) });
  });

  return router;
}

module.exports = { createBillRoutes };
