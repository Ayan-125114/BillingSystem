const { runTransaction } = require('../db/database');
const { recordAudit } = require('../middleware/authMiddleware');
const { AppError, requireNonEmptyString, requirePositiveInt, requireNonNegativeNumber } = require('../utils/validators');
const { roundMoney } = require('../utils/security');

function formatReturnNumber(id) {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `RET-${y}${m}${d}-${String(id).padStart(4, '0')}`;
}

function listStockReturns(db, search = '') {
  if (search.trim()) {
    const like = `%${search.trim().toLowerCase()}%`;
    return db
      .prepare(
        `SELECT spr.*, u.full_name AS processed_by_name
         FROM stock_purchase_returns spr
         JOIN users u ON u.id = spr.processed_by
         WHERE LOWER(spr.return_number) LIKE ? OR LOWER(spr.item_code_snapshot) LIKE ? OR LOWER(spr.item_name_snapshot) LIKE ?
         ORDER BY spr.id DESC
         LIMIT 150`
      )
      .all(like, like, like);
  }
  return db
    .prepare(
      `SELECT spr.*, u.full_name AS processed_by_name
       FROM stock_purchase_returns spr
       JOIN users u ON u.id = spr.processed_by
       ORDER BY spr.id DESC
       LIMIT 150`
    )
    .all();
}

function createStockPurchaseReturn(db, input, user, ipAddress) {
  const quantity = requirePositiveInt(input.quantity, 'quantity');
  const reason = requireNonEmptyString(input.reason, 'reason', 300);
  const supplierName =
    typeof input.supplierName === 'string' && input.supplierName.trim() ? input.supplierName.trim().slice(0, 120) : null;

  const returnId = runTransaction(db, () => {
    let product = null;
    if (input.productId != null && input.productId !== '') {
      product = db.prepare('SELECT * FROM products WHERE id = ?').get(requirePositiveInt(input.productId, 'productId'));
    } else if (typeof input.itemCode === 'string' && input.itemCode.trim()) {
      product = db.prepare('SELECT * FROM products WHERE LOWER(item_code) = LOWER(?)').get(input.itemCode.trim());
    } else {
      throw new AppError(400, 'productId or itemCode is required', 'VALIDATION_ERROR');
    }

    if (!product) throw new AppError(404, 'Cloth item not found in inventory', 'NOT_FOUND');
    if (product.stock_qty < quantity) {
      throw new AppError(
        409,
        `Cannot return ${quantity} units of "${product.name}" (current stock: ${product.stock_qty})`,
        'INSUFFICIENT_STOCK'
      );
    }

    const unitPrice =
      input.unitPrice != null && input.unitPrice !== ''
        ? requireNonNegativeNumber(input.unitPrice, 'unitPrice')
        : product.unit_price;
    const totalAmount = roundMoney(unitPrice * quantity);

    db.prepare(
      "UPDATE products SET stock_qty = stock_qty - ?, updated_at = datetime('now', 'localtime') WHERE id = ?"
    ).run(quantity, product.id);

    const tempNum = `RET-TMP-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const ins = db
      .prepare(
        `INSERT INTO stock_purchase_returns (
          return_number, product_id, item_code_snapshot, item_name_snapshot,
          quantity, unit_price, total_amount, supplier_name, reason, processed_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        tempNum,
        product.id,
        product.item_code,
        product.name,
        quantity,
        unitPrice,
        totalAmount,
        supplierName,
        reason,
        user.id
      );

    const newId = Number(ins.lastInsertRowid);
    const returnNumber = formatReturnNumber(newId);
    db.prepare('UPDATE stock_purchase_returns SET return_number = ? WHERE id = ?').run(returnNumber, newId);

    recordAudit(db, {
      userId: user.id,
      username: user.username,
      action: 'STOCK_PURCHASE_RETURN',
      entityType: 'STOCK_RETURN',
      entityId: returnNumber,
      details: {
        itemCode: product.item_code,
        itemName: product.name,
        quantityRemoved: quantity,
        totalDecreased: totalAmount,
        remainingStock: product.stock_qty - quantity
      },
      ipAddress
    });

    return newId;
  });

  return db
    .prepare(
      `SELECT spr.*, u.full_name AS processed_by_name, p.stock_qty AS current_stock_qty
       FROM stock_purchase_returns spr
       JOIN users u ON u.id = spr.processed_by
       JOIN products p ON p.id = spr.product_id
       WHERE spr.id = ?`
    )
    .get(returnId);
}

module.exports = { listStockReturns, createStockPurchaseReturn };
