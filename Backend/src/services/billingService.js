const { runTransaction, getSettingsMap } = require('../db/database');
const { recordAudit } = require('../middleware/authMiddleware');
const { AppError, requirePositiveInt, requireNonNegativeNumber } = require('../utils/validators');
const { roundMoney } = require('../utils/security');

function formatDocNumber(prefix, id) {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${prefix}-${y}${m}${d}-${String(id).padStart(4, '0')}`;
}

function computeBillDiscounts({
  grossLinesTotal,
  applyFixed20 = false,
  familyDiscountType = 'NONE',
  familyDiscountValue = 0,
  settings
}) {
  const fixedPercent = applyFixed20 ? Number(settings.fixed_discount_percent) || 20 : 0;
  const fixedAmount = applyFixed20 ? roundMoney(grossLinesTotal * (fixedPercent / 100)) : 0;
  const afterFixed = roundMoney(Math.max(0, grossLinesTotal - fixedAmount));

  const famType = String(familyDiscountType || 'NONE').toUpperCase();
  if (!['NONE', 'CASH', 'PERCENT'].includes(famType)) {
    throw new AppError(400, 'familyDiscountType must be NONE, CASH, or PERCENT', 'VALIDATION_ERROR');
  }
  const famVal = famType === 'NONE' ? 0 : requireNonNegativeNumber(familyDiscountValue, 'familyDiscountValue');

  let familyAmount = 0;
  if (famType === 'CASH') {
    familyAmount = roundMoney(Math.min(afterFixed, famVal));
  } else if (famType === 'PERCENT') {
    if (famVal > 100) {
      throw new AppError(400, 'Family discount percentage cannot exceed 100%', 'VALIDATION_ERROR');
    }
    familyAmount = roundMoney(afterFixed * (famVal / 100));
  }

  const totalDiscount = roundMoney(Math.min(grossLinesTotal, fixedAmount + familyAmount));
  const totalBeforeLoyalty = roundMoney(Math.max(0, grossLinesTotal - totalDiscount));

  return {
    fixedDiscountApplied: applyFixed20 ? 1 : 0,
    fixedDiscountPercent: fixedPercent,
    fixedDiscountAmount: fixedAmount,
    familyDiscountType: famType,
    familyDiscountValue: famVal,
    familyDiscountAmount: familyAmount,
    totalDiscount,
    totalBeforeLoyalty
  };
}

function getBillDetails(db, billIdOrNumber) {
  const isNumericId = typeof billIdOrNumber === 'number' || /^\d+$/.test(String(billIdOrNumber));
  const bill = isNumericId
    ? db
        .prepare(
          `SELECT b.*,
                  cu.username AS cashier_username, cu.full_name AS cashier_name,
                  su.username AS sold_by_username, su.full_name AS sold_by_name,
                  c.name AS customer_name, c.phone AS customer_phone, c.email AS customer_email,
                  c.loyalty_points AS customer_current_points
           FROM bills b
           JOIN users cu ON cu.id = b.cashier_id
           JOIN users su ON su.id = b.sold_by_id
           LEFT JOIN customers c ON c.id = b.customer_id
           WHERE b.id = ?`
        )
        .get(Number(billIdOrNumber))
    : db
        .prepare(
          `SELECT b.*,
                  cu.username AS cashier_username, cu.full_name AS cashier_name,
                  su.username AS sold_by_username, su.full_name AS sold_by_name,
                  c.name AS customer_name, c.phone AS customer_phone, c.email AS customer_email,
                  c.loyalty_points AS customer_current_points
           FROM bills b
           JOIN users cu ON cu.id = b.cashier_id
           JOIN users su ON su.id = b.sold_by_id
           LEFT JOIN customers c ON c.id = b.customer_id
           WHERE b.bill_number = ?`
        )
        .get(String(billIdOrNumber).trim());

  if (!bill) return null;
  const items = db.prepare('SELECT * FROM bill_items WHERE bill_id = ? ORDER BY id ASC').all(bill.id);
  return { ...bill, items };
}

function listBills(db, search = '') {
  const where = [];
  const params = [];
  if (search.trim()) {
    where.push(
      "(LOWER(b.bill_number) LIKE ? OR LOWER(COALESCE(c.name, '')) LIKE ? OR LOWER(COALESCE(c.phone, '')) LIKE ? OR LOWER(su.full_name) LIKE ?)"
    );
    const like = `%${search.trim().toLowerCase()}%`;
    params.push(like, like, like, like);
  }
  return db
    .prepare(
      `SELECT b.*,
              cu.full_name AS cashier_name,
              su.full_name AS sold_by_name,
              COALESCE(c.name, 'Walk-in') AS customer_name,
              c.phone AS customer_phone
       FROM bills b
       JOIN users cu ON cu.id = b.cashier_id
       JOIN users su ON su.id = b.sold_by_id
       LEFT JOIN customers c ON c.id = b.customer_id
       ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
       ORDER BY b.id DESC
       LIMIT 150`
    )
    .all(...params);
}

function createBill(db, input, user, ipAddress) {
  if (!Array.isArray(input.items) || input.items.length === 0) {
    throw new AppError(400, 'At least one cloth item is required to create a bill', 'VALIDATION_ERROR');
  }

  const allowedMethods = ['CASH', 'CARD', 'UPI', 'SPLIT'];
  const paymentMethod = String(input.paymentMethod || 'CASH').toUpperCase();
  if (!allowedMethods.includes(paymentMethod)) {
    throw new AppError(400, `paymentMethod must be one of: ${allowedMethods.join(', ')}`, 'VALIDATION_ERROR');
  }

  const soldById = input.soldById != null && input.soldById !== '' ? requirePositiveInt(input.soldById, 'soldById') : user.id;
  const customerIdInput =
    input.customerId != null && input.customerId !== '' ? requirePositiveInt(input.customerId, 'customerId') : null;
  const customerPhone = typeof input.customerPhone === 'string' ? input.customerPhone.replace(/\s+/g, '').trim() : '';
  const customerName = typeof input.customerName === 'string' ? input.customerName.trim().slice(0, 100) : '';

  const redeemPoints = input.redeemPoints != null ? Number(input.redeemPoints) : 0;
  if (!Number.isInteger(redeemPoints) || redeemPoints < 0) {
    throw new AppError(400, 'redeemPoints must be a non-negative integer', 'VALIDATION_ERROR');
  }

  const applyFixed20 = Boolean(input.applyFixed20);
  const familyDiscountType = input.familyDiscountType || 'NONE';
  const familyDiscountValue = input.familyDiscountValue != null ? Number(input.familyDiscountValue) : 0;
  const notes = typeof input.notes === 'string' ? input.notes.trim().slice(0, 500) : null;

  const billId = runTransaction(db, () => {
    const settings = getSettingsMap(db);
    const seller = db.prepare('SELECT id, full_name, is_active FROM users WHERE id = ?').get(soldById);
    if (!seller || seller.is_active !== 1) {
      throw new AppError(400, 'Selected selling employee not found or inactive', 'VALIDATION_ERROR');
    }

    let customer = null;
    if (customerIdInput != null) {
      customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(customerIdInput);
      if (!customer) throw new AppError(404, 'Customer not found', 'NOT_FOUND');
    } else if (customerPhone) {
      customer = db.prepare('SELECT * FROM customers WHERE phone = ?').get(customerPhone);
      if (!customer) {
        const finalName = customerName || `Customer ${customerPhone}`;
        const insCust = db.prepare('INSERT INTO customers (name, phone) VALUES (?, ?)').run(finalName, customerPhone);
        customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(Number(insCust.lastInsertRowid));
      } else if (customerName && (customer.name.startsWith('Customer ') || customer.name === 'Walk-in Customer')) {
        db.prepare("UPDATE customers SET name = ?, updated_at = datetime('now', 'localtime') WHERE id = ?").run(
          customerName,
          customer.id
        );
        customer.name = customerName;
      }
    } else if (redeemPoints > 0) {
      throw new AppError(400, 'Customer phone number is required to redeem loyalty points', 'VALIDATION_ERROR');
    }

    const mergedItems = new Map();
    const getByIdStmt = db.prepare('SELECT * FROM products WHERE id = ?');
    const getByCodeStmt = db.prepare('SELECT * FROM products WHERE LOWER(item_code) = LOWER(?)');

    for (const rawItem of input.items) {
      const quantity = requirePositiveInt(rawItem.quantity, 'items[].quantity');
      let product = null;
      if (rawItem.productId != null) {
        product = getByIdStmt.get(requirePositiveInt(rawItem.productId, 'items[].productId'));
      } else if (typeof rawItem.itemCode === 'string' && rawItem.itemCode.trim()) {
        product = getByCodeStmt.get(rawItem.itemCode.trim());
      } else {
        throw new AppError(400, 'Each item requires productId or itemCode', 'VALIDATION_ERROR');
      }

      if (!product || product.is_active !== 1) {
        throw new AppError(404, 'One or more scanned items were not found or are inactive', 'NOT_FOUND');
      }

      const prev = mergedItems.get(product.id);
      if (prev) prev.quantity += quantity;
      else mergedItems.set(product.id, { product, quantity });
    }

    const preparedLines = [];
    let subtotal = 0;
    let totalTax = 0;
    let grossLinesTotal = 0;

    for (const { product, quantity } of mergedItems.values()) {
      if (product.stock_qty < quantity) {
        throw new AppError(
          409,
          `Insufficient stock for "${product.name}" (${product.item_code}) — available: ${product.stock_qty}, requested: ${quantity}`,
          'INSUFFICIENT_STOCK'
        );
      }
      const lineGross = roundMoney(product.unit_price * quantity);
      const lineTax = roundMoney(lineGross * (product.tax_rate / 100));
      const lineTotal = roundMoney(lineGross + lineTax);

      subtotal = roundMoney(subtotal + lineGross);
      totalTax = roundMoney(totalTax + lineTax);
      grossLinesTotal = roundMoney(grossLinesTotal + lineTotal);

      preparedLines.push({
        productId: product.id,
        itemCode: product.item_code,
        name: product.name,
        unitPrice: product.unit_price,
        taxRate: product.tax_rate,
        quantity,
        lineTax,
        lineTotal
      });
    }

    const disc = computeBillDiscounts({
      grossLinesTotal,
      applyFixed20,
      familyDiscountType,
      familyDiscountValue,
      settings
    });

    let loyaltyDiscountAmount = 0;
    if (redeemPoints > 0) {
      if (redeemPoints > customer.loyalty_points) {
        throw new AppError(400, `Customer only has ${customer.loyalty_points} loyalty points available`, 'INSUFFICIENT_POINTS');
      }
      const pointValue = Number(settings.loyalty_point_value) || 1;
      const maxRedeemPct = Number(settings.loyalty_max_redeem_percent) || 100;
      const maxRedeemAmount = roundMoney(disc.totalBeforeLoyalty * (maxRedeemPct / 100));
      const maxRedeemablePoints = Math.floor((maxRedeemAmount + 1e-9) / pointValue);

      if (redeemPoints > maxRedeemablePoints) {
        throw new AppError(400, `At most ${maxRedeemablePoints} points can be redeemed on this bill`, 'LOYALTY_CAP_EXCEEDED');
      }
      loyaltyDiscountAmount = roundMoney(Math.min(disc.totalBeforeLoyalty, redeemPoints * pointValue));
    }

    const totalAmount = roundMoney(Math.max(0, disc.totalBeforeLoyalty - loyaltyDiscountAmount));
    const amountPaid = input.amountPaid != null ? requireNonNegativeNumber(input.amountPaid, 'amountPaid') : totalAmount;
    if (roundMoney(amountPaid) < totalAmount) {
      throw new AppError(400, `Amount paid (${amountPaid}) is less than total (${totalAmount})`, 'INSUFFICIENT_PAYMENT');
    }
    const changeGiven = roundMoney(amountPaid - totalAmount);

    let pointsEarned = 0;
    if (customer) {
      const earnUnit = Math.max(1, Number(settings.loyalty_earn_spend_unit) || 1000);
      const earnRate = Math.max(0, Number(settings.loyalty_earn_points_per_unit) || 10);
      pointsEarned = Math.floor(totalAmount / earnUnit) * earnRate;
    }

    const tempNumber = `TMP-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const billRes = db
      .prepare(
        `INSERT INTO bills (
          bill_number, customer_id, cashier_id, sold_by_id, subtotal,
          fixed_discount_applied, fixed_discount_percent, fixed_discount_amount,
          family_discount_type, family_discount_value, family_discount_amount,
          discount_amount, tax_amount, loyalty_points_redeemed, loyalty_discount_amount,
          total_amount, amount_paid, change_given, payment_method, loyalty_points_earned, status, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'COMPLETED', ?)`
      )
      .run(
        tempNumber,
        customer ? customer.id : null,
        user.id,
        soldById,
        subtotal,
        disc.fixedDiscountApplied,
        disc.fixedDiscountPercent,
        disc.fixedDiscountAmount,
        disc.familyDiscountType,
        disc.familyDiscountValue,
        disc.familyDiscountAmount,
        disc.totalDiscount,
        totalTax,
        redeemPoints,
        loyaltyDiscountAmount,
        totalAmount,
        roundMoney(amountPaid),
        changeGiven,
        paymentMethod,
        pointsEarned,
        notes
      );

    const newBillId = Number(billRes.lastInsertRowid);
    const billNumber = formatDocNumber('INV', newBillId);
    db.prepare('UPDATE bills SET bill_number = ? WHERE id = ?').run(billNumber, newBillId);

    const insertItemStmt = db.prepare(
      `INSERT INTO bill_items (
        bill_id, product_id, item_code_snapshot, product_name_snapshot, unit_price, tax_rate,
        quantity, line_discount, line_tax, line_total
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`
    );
    const deductStockStmt = db.prepare(
      "UPDATE products SET stock_qty = stock_qty - ?, updated_at = datetime('now', 'localtime') WHERE id = ?"
    );

    for (const line of preparedLines) {
      insertItemStmt.run(
        newBillId,
        line.productId,
        line.itemCode,
        line.name,
        line.unitPrice,
        line.taxRate,
        line.quantity,
        line.lineTax,
        line.lineTotal
      );
      deductStockStmt.run(line.quantity, line.productId);
    }

    if (customer) {
      let runningBalance = customer.loyalty_points;
      const insertLoyalty = db.prepare(
        `INSERT INTO loyalty_transactions (
          customer_id, bill_id, type, points, balance_after, description, created_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`
      );

      if (redeemPoints > 0) {
        runningBalance -= redeemPoints;
        insertLoyalty.run(customer.id, newBillId, 'REDEEM', -redeemPoints, runningBalance, `Redeemed on ${billNumber}`, user.id);
      }
      if (pointsEarned > 0) {
        runningBalance += pointsEarned;
        insertLoyalty.run(customer.id, newBillId, 'EARN', pointsEarned, runningBalance, `Earned on ${billNumber}`, user.id);
      }

      db.prepare(
        "UPDATE customers SET loyalty_points = ?, total_spent = ?, updated_at = datetime('now', 'localtime') WHERE id = ?"
      ).run(runningBalance, roundMoney(customer.total_spent + totalAmount), customer.id);
    }

    recordAudit(db, {
      userId: user.id,
      username: user.username,
      action: 'BILL_CREATED',
      entityType: 'BILL',
      entityId: billNumber,
      details: { soldById, totalAmount, discountAmount: disc.totalDiscount, paymentMethod, redeemPoints, pointsEarned },
      ipAddress
    });

    return newBillId;
  });

  return getBillDetails(db, billId);
}

function reprintBill(db, billId, input, user, ipAddress) {
  const result = runTransaction(db, () => {
    const bill = db.prepare('SELECT * FROM bills WHERE id = ?').get(billId);
    if (!bill) throw new AppError(404, 'Bill not found', 'NOT_FOUND');

    const settings = getSettingsMap(db);
    const updateDiscount = Boolean(input && input.updateDiscount);
    let discountDiff = 0;

    if (updateDiscount) {
      const items = db.prepare('SELECT line_total FROM bill_items WHERE bill_id = ?').all(bill.id);
      const grossLinesTotal = roundMoney(items.reduce((acc, it) => acc + it.line_total, 0));

      const applyFixed20 = input.applyFixed20 !== undefined ? Boolean(input.applyFixed20) : bill.fixed_discount_applied === 1;
      const familyDiscountType = input.familyDiscountType !== undefined ? input.familyDiscountType : bill.family_discount_type;
      const familyDiscountValue = input.familyDiscountValue !== undefined ? Number(input.familyDiscountValue) : bill.family_discount_value;

      const disc = computeBillDiscounts({
        grossLinesTotal,
        applyFixed20,
        familyDiscountType,
        familyDiscountValue,
        settings
      });

      const oldTotal = bill.total_amount;
      const newTotal = roundMoney(Math.max(0, disc.totalBeforeLoyalty - bill.loyalty_discount_amount));
      discountDiff = roundMoney(oldTotal - newTotal);

      let newPointsEarned = bill.loyalty_points_earned;
      if (bill.customer_id != null) {
        const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(bill.customer_id);
        if (customer) {
          const earnUnit = Math.max(1, Number(settings.loyalty_earn_spend_unit) || 1000);
          const earnRate = Math.max(0, Number(settings.loyalty_earn_points_per_unit) || 10);
          newPointsEarned = Math.floor(newTotal / earnUnit) * earnRate;
          const ptsDelta = newPointsEarned - bill.loyalty_points_earned;
          const nextPts = Math.max(0, customer.loyalty_points + ptsDelta);
          const nextSpent = Math.max(0, roundMoney(customer.total_spent - oldTotal + newTotal));

          db.prepare(
            "UPDATE customers SET loyalty_points = ?, total_spent = ?, updated_at = datetime('now', 'localtime') WHERE id = ?"
          ).run(nextPts, nextSpent, customer.id);

          if (ptsDelta !== 0) {
            db.prepare(
              `INSERT INTO loyalty_transactions (
                customer_id, bill_id, type, points, balance_after, description, created_by
              ) VALUES (?, ?, 'REPRINT_ADJUST', ?, ?, ?, ?)`
            ).run(customer.id, bill.id, ptsDelta, nextPts, `Adjusted on reprint of ${bill.bill_number}`, user.id);
          }
        }
      }

      db.prepare(
        `UPDATE bills
         SET fixed_discount_applied = ?, fixed_discount_percent = ?, fixed_discount_amount = ?,
             family_discount_type = ?, family_discount_value = ?, family_discount_amount = ?,
             discount_amount = ?, total_amount = ?, amount_paid = ?, change_given = 0,
             loyalty_points_earned = ?
         WHERE id = ?`
      ).run(
        disc.fixedDiscountApplied,
        disc.fixedDiscountPercent,
        disc.fixedDiscountAmount,
        disc.familyDiscountType,
        disc.familyDiscountValue,
        disc.familyDiscountAmount,
        disc.totalDiscount,
        newTotal,
        newTotal,
        newPointsEarned,
        bill.id
      );
    }

    const nextCount = bill.reprint_count + 1;
    db.prepare("UPDATE bills SET reprint_count = ?, last_reprinted_at = datetime('now', 'localtime') WHERE id = ?").run(
      nextCount,
      bill.id
    );

    recordAudit(db, {
      userId: user.id,
      username: user.username,
      action: 'BILL_REPRINT',
      entityType: 'BILL',
      entityId: bill.bill_number,
      details: { reprintCount: nextCount, updateDiscount, discountDiff },
      ipAddress
    });

    return { billId: bill.id, discountDiff };
  });

  return { bill: getBillDetails(db, result.billId), discountDiff: result.discountDiff };
}

module.exports = {
  createBill,
  getBillDetails,
  listBills,
  reprintBill
};
