const express = require('express');
const { recordAudit } = require('../middleware/authMiddleware');
const { getEmployeePerformance } = require('../services/analyticsService');
const { hashPassword } = require('../utils/security');
const { AppError, requireNonEmptyString, getClientIp } = require('../utils/validators');

function normalizeRole(rawRole) {
  const r = String(rawRole || 'employee').toLowerCase().trim();
  if (r === 'cashier') return 'employee';
  return r;
}

function createEmployeeRoutes({ db, requireAuth, requireRoles }) {
  const empRouter = express.Router();
  empRouter.use(requireAuth);

  empRouter.get('/', (req, res) => {
    const employees = db
      .prepare('SELECT id, username, full_name, role FROM users WHERE is_active = 1 ORDER BY full_name ASC')
      .all();
    res.json({ employees });
  });

  empRouter.get('/performance', requireRoles('admin', 'manager'), (req, res) => {
    const period = String(req.query.period || 'all').toLowerCase();
    const performance = getEmployeePerformance(db, period);
    res.json({ period, performance });
  });

  const userRouter = express.Router();
  userRouter.use(requireAuth, requireRoles('admin'));

  userRouter.get('/', (req, res) => {
    const users = db
      .prepare('SELECT id, username, full_name, phone, role, is_active, failed_login_attempts, locked_until, created_at FROM users ORDER BY id ASC')
      .all();
    res.json({ users });
  });

  userRouter.post('/', (req, res) => {
    const username = requireNonEmptyString(req.body.username, 'username', 40).toLowerCase();
    if (!/^[a-z0-9._-]{3,40}$/.test(username)) {
      throw new AppError(400, 'Username must be 3-40 chars (letters, numbers, ., _, -)', 'VALIDATION_ERROR');
    }
    const fullName = requireNonEmptyString(req.body.fullName, 'fullName', 100);
    const phone = typeof req.body.phone === 'string' && req.body.phone.trim() ? req.body.phone.trim().slice(0, 25) : null;
    const role = normalizeRole(req.body.role || 'employee');
    if (!['admin', 'manager', 'employee'].includes(role)) {
      throw new AppError(400, 'Invalid role', 'VALIDATION_ERROR');
    }
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    if (password.length < 8) {
      throw new AppError(400, 'Password must be at least 8 characters', 'VALIDATION_ERROR');
    }

    try {
      const r = db
        .prepare('INSERT INTO users (username, full_name, phone, password_hash, role) VALUES (?, ?, ?, ?, ?)')
        .run(username, fullName, phone, hashPassword(password), role);
      const created = db
        .prepare('SELECT id, username, full_name, phone, role, is_active, created_at FROM users WHERE id = ?')
        .get(Number(r.lastInsertRowid));
      recordAudit(db, {
        userId: req.user.id,
        username: req.user.username,
        action: 'USER_CREATED',
        entityType: 'USER',
        entityId: username,
        details: { role },
        ipAddress: getClientIp(req)
      });
      res.status(201).json({ user: created });
    } catch (err) {
      if (String(err.message).includes('UNIQUE')) {
        throw new AppError(409, `Username "${username}" already exists`, 'DUPLICATE_USERNAME');
      }
      throw err;
    }
  });

  userRouter.patch('/:id', (req, res) => {
    const targetId = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(targetId);
    if (!existing) throw new AppError(404, 'User not found', 'NOT_FOUND');

    const fullName = req.body.fullName != null ? requireNonEmptyString(req.body.fullName, 'fullName', 100) : existing.full_name;
    const phone =
      req.body.phone !== undefined
        ? typeof req.body.phone === 'string' && req.body.phone.trim()
          ? req.body.phone.trim().slice(0, 25)
          : null
        : existing.phone;
    const role = req.body.role != null ? normalizeRole(req.body.role) : existing.role;
    if (!['admin', 'manager', 'employee'].includes(role)) {
      throw new AppError(400, 'Invalid role', 'VALIDATION_ERROR');
    }
    const isActive = req.body.isActive != null ? (req.body.isActive ? 1 : 0) : existing.is_active;

    if (targetId === req.user.id && (isActive === 0 || role !== 'admin')) {
      throw new AppError(400, 'You cannot deactivate or demote your own admin account', 'SELF_LOCKOUT_PREVENTED');
    }

    let passwordHash = existing.password_hash;
    let tokenVersion = existing.token_version;
    if (typeof req.body.newPassword === 'string' && req.body.newPassword.length > 0) {
      if (req.body.newPassword.length < 8) {
        throw new AppError(400, 'newPassword must be at least 8 characters', 'VALIDATION_ERROR');
      }
      passwordHash = hashPassword(req.body.newPassword);
      tokenVersion += 1;
    } else if (isActive === 0 || role !== existing.role) {
      tokenVersion += 1;
    }

    db.prepare(
      `UPDATE users
       SET full_name = ?, phone = ?, role = ?, is_active = ?, password_hash = ?, token_version = ?,
           failed_login_attempts = 0, locked_until = NULL, updated_at = datetime('now', 'localtime')
       WHERE id = ?`
    ).run(fullName, phone, role, isActive, passwordHash, tokenVersion, targetId);

    const updated = db
      .prepare('SELECT id, username, full_name, phone, role, is_active, created_at FROM users WHERE id = ?')
      .get(targetId);
    recordAudit(db, {
      userId: req.user.id,
      username: req.user.username,
      action: 'USER_UPDATED',
      entityType: 'USER',
      entityId: updated.username,
      details: { role, isActive, passwordReset: Boolean(req.body.newPassword) },
      ipAddress: getClientIp(req)
    });
    res.json({ user: updated });
  });

  return { empRouter, userRouter };
}

module.exports = { createEmployeeRoutes };
