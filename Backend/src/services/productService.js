const { runTransaction } = require('../db/database');
const { recordAudit } = require('../middleware/authMiddleware');
const { AppError, requireNonEmptyString, requireNonNegativeNumber } = require('../utils/validators');

function listProducts(db, { search = '', includeInactive = false } = {}) {
  const where = [];
  const params = [];
  if (!includeInactive) where.push('is_active = 1');
  if (search.trim()) {
    where.push('(LOWER(name) LIKE ? OR LOWER(item_code) LIKE ? OR LOWER(category) LIKE ?)');
    const like = `%${search.trim().toLowerCase()}%`;
    params.push(like, like, like);
  }
  const sql = `SELECT * FROM products ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY name ASC`;
  return db.prepare(sql).all(...params);
}

function getProductByCode(db, code) {
  const clean = String(code || '').trim();
  if (!clean) throw new AppError(400, 'itemCode is required', 'VALIDATION_ERROR');
  const product = db
    .prepare('SELECT * FROM products WHERE is_active = 1 AND LOWER(item_code) = LOWER(?)')
    .get(clean);
  if (!product) throw new AppError(404, `No active cloth item found for code "${clean}"`, 'NOT_FOUND');
  return product;
}

function generateNextItemCode(db) {
  const rows = db.prepare('SELECT item_code FROM products').all();
  let maxNum = 1000;
  for (const r of rows) {
    if (/^\d+$/.test(r.item_code)) {
      const val = Number(r.item_code);
      if (val > maxNum) maxNum = val;
    }
  }
  return String(maxNum + 1);
}

function addOrRestockProduct(db, body, user, ipAddress) {
  const itemCode = requireNonEmptyString(body.itemCode ?? body.sku, 'itemCode', 50);
  const addQty = body.quantity != null ? Number(body.quantity) : Number(body.stockQty ?? 0);
  if (!Number.isInteger(addQty) || addQty < 0) {
    throw new AppError(400, 'quantity must be a non-negative integer', 'VALIDATION_ERROR');
  }

  return runTransaction(db, () => {
    const existing = db
      .prepare('SELECT * FROM products WHERE LOWER(item_code) = LOWER(?)')
      .get(itemCode);

    if (existing) {
      if (addQty <= 0) {
        throw new AppError(400, 'quantity to add must be at least 1 for existing item', 'VALIDATION_ERROR');
      }
      const name =
        typeof body.name === 'string' && body.name.trim() ? body.name.trim().slice(0, 120) : existing.name;
      const category =
        typeof body.category === 'string' && body.category.trim() ? body.category.trim().slice(0, 60) : existing.category;
      const unitPrice =
        body.price !== undefined || body.unitPrice !== undefined
          ? requireNonNegativeNumber(body.price ?? body.unitPrice, 'price')
          : existing.unit_price;
      const lowStockThreshold =
        body.lowStockThreshold != null ? Number(body.lowStockThreshold) : existing.low_stock_threshold;

      const nextQty = existing.stock_qty + addQty;
      db.prepare(
        `UPDATE products
         SET name = ?, category = ?, unit_price = ?, stock_qty = ?, low_stock_threshold = ?,
             is_active = 1, updated_at = datetime('now', 'localtime')
         WHERE id = ?`
      ).run(name, category, unitPrice, nextQty, lowStockThreshold, existing.id);

      const updated = db.prepare('SELECT * FROM products WHERE id = ?').get(existing.id);
      recordAudit(db, {
        userId: user.id,
        username: user.username,
        action: 'STOCK_RESTOCKED',
        entityType: 'PRODUCT',
        entityId: updated.item_code,
        details: { addedQty: addQty, previousQty: existing.stock_qty, newQty: nextQty, unitPrice },
        ipAddress
      });

      return { product: updated, restocked: true, addedQty: addQty };
    }

    const name = requireNonEmptyString(body.name, 'name', 120);
    const category =
      typeof body.category === 'string' && body.category.trim() ? body.category.trim().slice(0, 60) : 'Clothes';
    const unitPrice = requireNonNegativeNumber(body.price ?? body.unitPrice, 'price');
    const taxRate = body.taxRate != null ? requireNonNegativeNumber(body.taxRate, 'taxRate') : 0;
    if (taxRate > 100) throw new AppError(400, 'taxRate cannot exceed 100', 'VALIDATION_ERROR');
    const lowStockThreshold = body.lowStockThreshold != null ? Number(body.lowStockThreshold) : 5;

    const r = db
      .prepare(
        `INSERT INTO products (item_code, name, category, unit_price, tax_rate, stock_qty, low_stock_threshold)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(itemCode, name, category, unitPrice, taxRate, addQty, lowStockThreshold);

    const created = db.prepare('SELECT * FROM products WHERE id = ?').get(Number(r.lastInsertRowid));
    recordAudit(db, {
      userId: user.id,
      username: user.username,
      action: 'PRODUCT_CREATED',
      entityType: 'PRODUCT',
      entityId: created.item_code,
      details: { name, unitPrice, stockQty: addQty },
      ipAddress
    });

    return { product: created, restocked: false, addedQty: addQty };
  });
}

function updateProduct(db, productId, body, user, ipAddress) {
  const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(productId);
  if (!existing) throw new AppError(404, 'Product not found', 'NOT_FOUND');

  const itemCode =
    body.itemCode !== undefined || body.sku !== undefined
      ? requireNonEmptyString(body.itemCode ?? body.sku, 'itemCode', 50)
      : existing.item_code;
  const name = body.name != null ? requireNonEmptyString(body.name, 'name', 120) : existing.name;
  const category = body.category != null ? requireNonEmptyString(body.category, 'category', 60) : existing.category;
  const unitPrice =
    body.unitPrice !== undefined || body.price !== undefined
      ? requireNonNegativeNumber(body.unitPrice ?? body.price, 'price')
      : existing.unit_price;
  const taxRate = body.taxRate != null ? requireNonNegativeNumber(body.taxRate, 'taxRate') : existing.tax_rate;
  if (taxRate > 100) throw new AppError(400, 'taxRate cannot exceed 100', 'VALIDATION_ERROR');
  const stockQty =
    body.stockQty !== undefined || body.quantity !== undefined
      ? Number(body.stockQty ?? body.quantity)
      : existing.stock_qty;
  if (!Number.isInteger(stockQty) || stockQty < 0) {
    throw new AppError(400, 'quantity must be a non-negative integer', 'VALIDATION_ERROR');
  }
  const lowStockThreshold =
    body.lowStockThreshold != null ? Number(body.lowStockThreshold) : existing.low_stock_threshold;
  const isActive = body.isActive != null ? (body.isActive ? 1 : 0) : existing.is_active;

  try {
    db.prepare(
      `UPDATE products
       SET item_code = ?, name = ?, category = ?, unit_price = ?, tax_rate = ?, stock_qty = ?,
           low_stock_threshold = ?, is_active = ?, updated_at = datetime('now', 'localtime')
       WHERE id = ?`
    ).run(itemCode, name, category, unitPrice, taxRate, stockQty, lowStockThreshold, isActive, productId);
  } catch (err) {
    if (String(err.message).includes('UNIQUE')) {
      throw new AppError(409, `Item code "${itemCode}" already exists`, 'DUPLICATE_ITEM_CODE');
    }
    throw err;
  }

  const updated = db.prepare('SELECT * FROM products WHERE id = ?').get(productId);
  recordAudit(db, {
    userId: user.id,
    username: user.username,
    action: 'PRODUCT_UPDATED',
    entityType: 'PRODUCT',
    entityId: updated.item_code,
    details: { unitPrice, stockQty, isActive },
    ipAddress
  });
  return updated;
}

function deactivateProduct(db, productId, user, ipAddress) {
  const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(productId);
  if (!existing) throw new AppError(404, 'Product not found', 'NOT_FOUND');
  db.prepare("UPDATE products SET is_active = 0, updated_at = datetime('now', 'localtime') WHERE id = ?").run(productId);
  recordAudit(db, {
    userId: user.id,
    username: user.username,
    action: 'PRODUCT_DEACTIVATED',
    entityType: 'PRODUCT',
    entityId: existing.item_code,
    ipAddress
  });
}

module.exports = {
  listProducts,
  getProductByCode,
  generateNextItemCode,
  addOrRestockProduct,
  updateProduct,
  deactivateProduct
};
