const { runTransaction } = require('../db/database');
const { recordAudit } = require('../middleware/authMiddleware');
const { AppError, requireNonEmptyString } = require('../utils/validators');

function listCustomers(db, search = '') {
  if (search.trim()) {
    const like = `%${search.trim().toLowerCase()}%`;
    return db
      .prepare(
        `SELECT * FROM customers
         WHERE LOWER(name) LIKE ? OR LOWER(phone) LIKE ? OR LOWER(COALESCE(email, '')) LIKE ?
         ORDER BY name ASC`
      )
      .all(like, like, like);
  }
  return db.prepare('SELECT * FROM customers ORDER BY id DESC').all();
}

function getCustomerDetails(db, customerId) {
  const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(customerId);
  if (!customer) throw new AppError(404, 'Customer not found', 'NOT_FOUND');

  const loyaltyHistory = db
    .prepare(
      `SELECT lt.*, b.bill_number, u.full_name AS created_by_name
       FROM loyalty_transactions lt
       LEFT JOIN bills b ON b.id = lt.bill_id
       LEFT JOIN users u ON u.id = lt.created_by
       WHERE lt.customer_id = ?
       ORDER BY lt.id DESC
       LIMIT 50`
    )
    .all(customerId);

  const bills = db
    .prepare(
      `SELECT id, bill_number, total_amount, loyalty_points_earned, loyalty_points_redeemed, status, created_at
       FROM bills
       WHERE customer_id = ?
       ORDER BY id DESC
       LIMIT 25`
    )
    .all(customerId);

  return { customer, loyaltyHistory, bills };
}

function createCustomer(db, body, user, ipAddress) {
  const phone = requireNonEmptyString(body.phone, 'phone', 25).replace(/\s+/g, '');
  const rawName = typeof body.name === 'string' ? body.name.trim().slice(0, 100) : '';
  const name = rawName || `Customer ${phone}`;
  const email = typeof body.email === 'string' && body.email.trim() ? body.email.trim().slice(0, 120) : null;

  try {
    const r = db.prepare('INSERT INTO customers (name, phone, email) VALUES (?, ?, ?)').run(name, phone, email);
    const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(Number(r.lastInsertRowid));
    recordAudit(db, {
      userId: user.id,
      username: user.username,
      action: 'CUSTOMER_CREATED',
      entityType: 'CUSTOMER',
      entityId: customer.id,
      details: { name, phone },
      ipAddress
    });
    return customer;
  } catch (err) {
    if (String(err.message).includes('UNIQUE')) {
      throw new AppError(409, 'A customer with this phone number already exists', 'DUPLICATE_PHONE');
    }
    throw err;
  }
}

function updateCustomer(db, customerId, body) {
  const existing = db.prepare('SELECT * FROM customers WHERE id = ?').get(customerId);
  if (!existing) throw new AppError(404, 'Customer not found', 'NOT_FOUND');

  const phone = body.phone != null ? requireNonEmptyString(body.phone, 'phone', 25).replace(/\s+/g, '') : existing.phone;
  const rawName = body.name !== undefined ? String(body.name || '').trim().slice(0, 100) : existing.name;
  const name = rawName || `Customer ${phone}`;
  const email =
    body.email !== undefined
      ? typeof body.email === 'string' && body.email.trim()
        ? body.email.trim().slice(0, 120)
        : null
      : existing.email;

  try {
    db.prepare(
      "UPDATE customers SET name = ?, phone = ?, email = ?, updated_at = datetime('now', 'localtime') WHERE id = ?"
    ).run(name, phone, email, customerId);
  } catch (err) {
    if (String(err.message).includes('UNIQUE')) {
      throw new AppError(409, 'Phone number already belongs to another customer', 'DUPLICATE_PHONE');
    }
    throw err;
  }
  return db.prepare('SELECT * FROM customers WHERE id = ?').get(customerId);
}

function adjustLoyaltyPoints(db, customerId, body, user, ipAddress) {
  const delta = Number(body.points);
  if (!Number.isInteger(delta) || delta === 0) {
    throw new AppError(400, 'points must be a non-zero integer', 'VALIDATION_ERROR');
  }
  const reason = requireNonEmptyString(body.reason, 'reason', 200);

  return runTransaction(db, () => {
    const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(customerId);
    if (!customer) throw new AppError(404, 'Customer not found', 'NOT_FOUND');
    const nextBalance = customer.loyalty_points + delta;
    if (nextBalance < 0) {
      throw new AppError(400, 'Resulting loyalty balance cannot be negative', 'INSUFFICIENT_POINTS');
    }
    db.prepare("UPDATE customers SET loyalty_points = ?, updated_at = datetime('now', 'localtime') WHERE id = ?").run(
      nextBalance,
      customerId
    );
    db.prepare(
      `INSERT INTO loyalty_transactions (customer_id, type, points, balance_after, description, created_by)
       VALUES (?, 'MANUAL_ADJUST', ?, ?, ?, ?)`
    ).run(customerId, delta, nextBalance, reason, user.id);

    recordAudit(db, {
      userId: user.id,
      username: user.username,
      action: 'LOYALTY_MANUAL_ADJUST',
      entityType: 'CUSTOMER',
      entityId: customerId,
      details: { delta, nextBalance, reason },
      ipAddress
    });
    return db.prepare('SELECT * FROM customers WHERE id = ?').get(customerId);
  });
}

module.exports = {
  listCustomers,
  getCustomerDetails,
  createCustomer,
  updateCustomer,
  adjustLoyaltyPoints
};
