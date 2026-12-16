const express = require('express');
const {
  listProducts,
  getProductByCode,
  generateNextItemCode,
  addOrRestockProduct,
  updateProduct,
  deactivateProduct
} = require('../services/productService');
const { getClientIp } = require('../utils/validators');

function createProductRoutes({ db, requireAuth, requireRoles }) {
  const router = express.Router();
  router.use(requireAuth);

  router.get('/', (req, res) => {
    const search = String(req.query.search || '');
    const includeInactive = req.query.includeInactive === '1' && req.user.role !== 'employee';
    const products = listProducts(db, { search, includeInactive });
    res.json({ products });
  });

  router.get('/next-code', requireRoles('admin', 'manager'), (req, res) => {
    const nextCode = generateNextItemCode(db);
    res.json({ nextCode });
  });

  router.get('/by-code/:code', (req, res) => {
    const product = getProductByCode(db, req.params.code);
    res.json({ product });
  });

  // Smart add/restock endpoint: if itemCode exists, adds quantity to existing stock
  router.post('/add-stock', requireRoles('admin', 'manager'), (req, res) => {
    const result = addOrRestockProduct(db, req.body, req.user, getClientIp(req));
    res.status(result.restocked ? 200 : 201).json(result);
  });

  router.post('/', requireRoles('admin', 'manager'), (req, res) => {
    const result = addOrRestockProduct(db, req.body, req.user, getClientIp(req));
    res.status(result.restocked ? 200 : 201).json(result);
  });

  router.put('/:id', requireRoles('admin', 'manager'), (req, res) => {
    const product = updateProduct(db, Number(req.params.id), req.body, req.user, getClientIp(req));
    res.json({ product });
  });

  router.delete('/:id', requireRoles('admin', 'manager'), (req, res) => {
    deactivateProduct(db, Number(req.params.id), req.user, getClientIp(req));
    res.json({ ok: true });
  });

  return router;
}

module.exports = { createProductRoutes };
