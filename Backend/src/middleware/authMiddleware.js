const { verifyToken } = require('../utils/security');
const { getClientIp } = require('../utils/validators');

function recordAudit(db, { userId = null, username = null, action, entityType, entityId = null, details = null, ipAddress = null }) {
  try {
    const serialized = details == null ? null : typeof details === 'string' ? details : JSON.stringify(details);
    db.prepare(
      `INSERT INTO audit_logs (user_id, username, action, entity_type, entity_id, details, ip_address)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(userId, username, action, entityType, entityId != null ? String(entityId) : null, serialized, ipAddress);
  } catch (err) {
    console.error('Failed to write audit log:', err.message);
  }
}

function createAuthMiddleware(db, config) {
  function requireCsrf(req, res, next) {
    const method = req.method.toUpperCase();
    if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
      return next();
    }
    const xrw = req.headers['x-requested-with'];
    const contentType = String(req.headers['content-type'] || '').toLowerCase();
    if (xrw === 'XMLHttpRequest' || contentType.startsWith('application/json')) {
      return next();
    }
    return res.status(403).json({ error: 'Missing required CSRF protection header', code: 'CSRF_REJECTED' });
  }

  function requireAuth(req, res, next) {
    const token = req.cookies?.[config.cookieName];
    if (!token) {
      return res.status(401).json({ error: 'Authentication required', code: 'UNAUTHORIZED' });
    }
    const payload = verifyToken(token, config.sessionSecret);
    if (!payload || !payload.sub) {
      return res.status(401).json({ error: 'Invalid or expired session', code: 'UNAUTHORIZED' });
    }
    const user = db
      .prepare('SELECT id, username, full_name, role, is_active, token_version FROM users WHERE id = ?')
      .get(payload.sub);

    if (!user || user.is_active !== 1 || user.token_version !== payload.tv) {
      return res.status(401).json({ error: 'Session revoked or account inactive', code: 'UNAUTHORIZED' });
    }
    req.user = {
      id: user.id,
      username: user.username,
      fullName: user.full_name,
      role: user.role
    };
    return next();
  }

  function requireRoles(...allowedRoles) {
    return (req, res, next) => {
      if (!req.user) {
        return res.status(401).json({ error: 'Authentication required', code: 'UNAUTHORIZED' });
      }
      if (!allowedRoles.includes(req.user.role)) {
        recordAudit(db, {
          userId: req.user.id,
          username: req.user.username,
          action: 'ACCESS_DENIED',
          entityType: 'ROUTE',
          entityId: req.originalUrl,
          details: { role: req.user.role, requiredRoles: allowedRoles },
          ipAddress: getClientIp(req)
        });
        return res.status(403).json({ error: 'Insufficient permissions for this action', code: 'FORBIDDEN' });
      }
      return next();
    };
  }

  return { requireCsrf, requireAuth, requireRoles };
}

module.exports = { recordAudit, createAuthMiddleware };
