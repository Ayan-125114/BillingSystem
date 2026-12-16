const express = require('express');
const {
  listCustomers,
  getCustomerDetails,
  createCustomer,
  updateCustomer,
  adjustLoyaltyPoints
} = require('../services/customerService');
const { getClientIp } = require('../utils/validators');

function createCustomerRoutes({ db, requireAuth, requireRoles }) {
  const router = express.Router();
  router.use(requireAuth);

  router.get('/', (req, res) => {
    const customers = listCustomers(db, String(req.query.search || ''));
    res.json({ customers });
  });

  router.get('/:id', (req, res) => {
    const details = getCustomerDetails(db, Number(req.params.id));
    res.json(details);
  });

  router.post('/', (req, res) => {
    const customer = createCustomer(db, req.body, req.user, getClientIp(req));
    res.status(201).json({ customer });
  });

  router.put('/:id', (req, res) => {
    const customer = updateCustomer(db, Number(req.params.id), req.body);
    res.json({ customer });
  });

  router.post('/:id/loyalty-adjust', requireRoles('admin', 'manager'), (req, res) => {
    const customer = adjustLoyaltyPoints(db, Number(req.params.id), req.body, req.user, getClientIp(req));
    res.json({ customer });
  });

  return router;
}

module.exports = { createCustomerRoutes };
