const express = require('express');
const { getSettingsMap } = require('../db/database');
const { recordAudit } = require('../middleware/authMiddleware');
const { hashPassword, verifyPassword, signToken, RateLimiter } = require('../utils/security');
const { AppError, requireNonEmptyString, getClientIp } = require('../utils/validators');

function createAuthRoutes({ db, config, requireAuth }) {
  const router = express.Router();
  const loginLimiter = new RateLimiter(config.rateLimitWindowMs, config.rateLimitMaxAttempts);

  function isSecureRequest(req) {
    return Boolean(config.cookieSecure || req.secure || req.headers['x-forwarded-proto'] === 'https');
  }

  function setSessionCookie(req, res, user) {
    const token = signToken(
      { sub: user.id, role: user.role, tv: user.token_version },
      config.sessionSecret,
      config.tokenTtlSeconds
    );
    res.cookie(config.cookieName, token, {
      httpOnly: true,
      sameSite: 'strict',
      secure: isSecureRequest(req),
      maxAge: config.tokenTtlSeconds * 1000,
      path: '/'
    });
  }

  router.post('/login', (req, res) => {
    const ip = getClientIp(req);
    const rate = loginLimiter.check(ip);
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSec));
      return res.status(429).json({
        error: `Too many login attempts. Try again in ${rate.retryAfterSec}s.`,
        code: 'RATE_LIMITED'
      });
    }

    const username = requireNonEmptyString(req.body.username, 'username', 64).toLowerCase();
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    if (!password) {
      throw new AppError(400, 'password is required', 'VALIDATION_ERROR');
    }

    const user = db.prepare('SELECT * FROM users WHERE LOWER(username) = ?').get(username);
    if (!user) {
      recordAudit(db, {
        username,
        action: 'LOGIN_FAILED',
        entityType: 'AUTH',
        details: { reason: 'unknown_user' },
        ipAddress: ip
      });
      return res.status(401).json({ error: 'Invalid username or password', code: 'INVALID_CREDENTIALS' });
    }

    if (user.is_active !== 1) {
      recordAudit(db, {
        userId: user.id,
        username: user.username,
        action: 'LOGIN_BLOCKED',
        entityType: 'AUTH',
        details: { reason: 'inactive_account' },
        ipAddress: ip
      });
      return res.status(403).json({ error: 'This account has been deactivated', code: 'ACCOUNT_DISABLED' });
    }

    if (user.locked_until && new Date(user.locked_until).getTime() > Date.now()) {
      return res.status(423).json({
        error: 'Account temporarily locked due to failed attempts. Try again later.',
        code: 'ACCOUNT_LOCKED'
      });
    }

    if (!verifyPassword(password, user.password_hash)) {
      const attempts = user.failed_login_attempts + 1;
      const lockedUntil = attempts >= 5 ? new Date(Date.now() + 5 * 60 * 1000).toISOString() : null;
      db.prepare('UPDATE users SET failed_login_attempts = ?, locked_until = ? WHERE id = ?').run(
        attempts,
        lockedUntil,
        user.id
      );
      recordAudit(db, {
        userId: user.id,
        username: user.username,
        action: 'LOGIN_FAILED',
        entityType: 'AUTH',
        details: { attempts, locked: Boolean(lockedUntil) },
        ipAddress: ip
      });
      return res.status(401).json({ error: 'Invalid username or password', code: 'INVALID_CREDENTIALS' });
    }

    db.prepare('UPDATE users SET failed_login_attempts = 0, locked_until = NULL WHERE id = ?').run(user.id);
    loginLimiter.reset(ip);
    setSessionCookie(req, res, user);

    recordAudit(db, {
      userId: user.id,
      username: user.username,
      action: 'LOGIN_SUCCESS',
      entityType: 'AUTH',
      ipAddress: ip
    });

    return res.json({
      user: {
        id: user.id,
        username: user.username,
        fullName: user.full_name,
        role: user.role
      },
      settings: getSettingsMap(db)
    });
  });

  router.post('/logout', (req, res) => {
    res.clearCookie(config.cookieName, {
      httpOnly: true,
      sameSite: 'strict',
      secure: isSecureRequest(req),
      path: '/'
    });
    res.json({ ok: true });
  });

  router.get('/me', requireAuth, (req, res) => {
    res.json({ user: req.user, settings: getSettingsMap(db) });
  });

  router.post('/change-password', requireAuth, (req, res) => {
    const currentPassword = typeof req.body.currentPassword === 'string' ? req.body.currentPassword : '';
    const newPassword = typeof req.body.newPassword === 'string' ? req.body.newPassword : '';
    if (!currentPassword || newPassword.length < 8) {
      throw new AppError(400, 'Current password and new password (min 8 chars) are required', 'VALIDATION_ERROR');
    }

    const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    if (!verifyPassword(currentPassword, userRow.password_hash)) {
      throw new AppError(401, 'Current password is incorrect', 'INVALID_CREDENTIALS');
    }

    const nextHash = hashPassword(newPassword);
    const nextVersion = userRow.token_version + 1;
    db.prepare("UPDATE users SET password_hash = ?, token_version = ?, updated_at = datetime('now', 'localtime') WHERE id = ?").run(
      nextHash,
      nextVersion,
      userRow.id
    );

    setSessionCookie(req, res, { ...userRow, token_version: nextVersion });
    recordAudit(db, {
      userId: req.user.id,
      username: req.user.username,
      action: 'PASSWORD_CHANGED',
      entityType: 'USER',
      entityId: req.user.id,
      ipAddress: getClientIp(req)
    });
    res.json({ ok: true });
  });

  return router;
}

module.exports = { createAuthRoutes };
