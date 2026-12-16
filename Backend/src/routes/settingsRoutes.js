const express = require('express');
const { getSettingsMap } = require('../db/database');
const { recordAudit } = require('../middleware/authMiddleware');
const { AppError, getClientIp } = require('../utils/validators');

function createSettingsRoutes({ db, requireAuth, requireRoles }) {
  const router = express.Router();
  router.use(requireAuth);

  router.get('/', (req, res) => {
    res.json({ settings: getSettingsMap(db) });
  });

  router.put('/', requireRoles('admin'), (req, res) => {
    const allowedKeys = [
      'store_name',
      'store_address',
      'store_phone',
      'store_tax_id',
      'currency_symbol',
      'loyalty_earn_spend_unit',
      'loyalty_earn_points_per_unit',
      'loyalty_point_value',
      'loyalty_max_redeem_percent',
      'fixed_discount_percent',
      'receipt_footer'
    ];
    const numericKeys = new Set([
      'loyalty_earn_spend_unit',
      'loyalty_earn_points_per_unit',
      'loyalty_point_value',
      'loyalty_max_redeem_percent',
      'fixed_discount_percent'
    ]);

    const upsert = db.prepare(
      'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
    );
    for (const key of allowedKeys) {
      if (req.body[key] === undefined) continue;
      const val = String(req.body[key]).trim();
      if (!val) throw new AppError(400, `${key} cannot be empty`, 'VALIDATION_ERROR');
      if (numericKeys.has(key)) {
        const num = Number(val);
        if (!Number.isFinite(num) || num <= 0) {
          throw new AppError(400, `${key} must be a positive number`, 'VALIDATION_ERROR');
        }
        if ((key === 'loyalty_max_redeem_percent' || key === 'fixed_discount_percent') && num > 100) {
          throw new AppError(400, `${key} cannot exceed 100`, 'VALIDATION_ERROR');
        }
      }
      upsert.run(key, val.slice(0, 300));
    }

    recordAudit(db, {
      userId: req.user.id,
      username: req.user.username,
      action: 'SETTINGS_UPDATED',
      entityType: 'SETTINGS',
      ipAddress: getClientIp(req)
    });
    res.json({ settings: getSettingsMap(db) });
  });

  return router;
}

module.exports = { createSettingsRoutes };
