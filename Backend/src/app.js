const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const cors = require('cors');
const cookieParser = require('cookie-parser');

const { createConfig, BACKEND_ROOT } = require('./config/env');
const { initDatabase } = require('./db/database');
const { createAuthMiddleware } = require('./middleware/authMiddleware');
const { AppError } = require('./utils/validators');

const { createAuthRoutes } = require('./routes/authRoutes');
const { createProductRoutes } = require('./routes/productRoutes');
const { createBillRoutes } = require('./routes/billRoutes');
const { createReturnRoutes } = require('./routes/returnRoutes');
const { createCustomerRoutes } = require('./routes/customerRoutes');
const { createEmployeeRoutes } = require('./routes/employeeRoutes');
const { createDashboardRoutes } = require('./routes/dashboardRoutes');
const { createSettingsRoutes } = require('./routes/settingsRoutes');

function createApp(overrides = {}) {
  const config = createConfig(overrides);
  const db = initDatabase(config.dbPath);
  const app = express();
  app.set('trust proxy', 1);

  const { requireCsrf, requireAuth, requireRoles } = createAuthMiddleware(db, config);

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });

  const allowedOrigins = new Set([
    config.frontendOrigin,
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    ...(process.env.RENDER_EXTERNAL_URL ? [process.env.RENDER_EXTERNAL_URL] : [])
  ]);

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || allowedOrigins.has(origin)) {
          return callback(null, true);
        }
        return callback(null, false);
      },
      credentials: true
    })
  );
  app.use(cookieParser());
  app.use(express.json({ limit: '1mb' }));
  app.use('/api', requireCsrf);

  app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', time: new Date().toISOString() });
  });

  app.use('/api/auth', createAuthRoutes({ db, config, requireAuth }));
  app.use('/api/products', createProductRoutes({ db, requireAuth, requireRoles }));
  app.use('/api/bills', createBillRoutes({ db, requireAuth }));
  app.use('/api/returns', createReturnRoutes({ db, requireAuth }));
  app.use('/api/customers', createCustomerRoutes({ db, requireAuth, requireRoles }));

  const { empRouter, userRouter } = createEmployeeRoutes({ db, requireAuth, requireRoles });
  app.use('/api/employees', empRouter);
  app.use('/api/users', userRouter);

  const { dashRouter, auditRouter } = createDashboardRoutes({ db, requireAuth, requireRoles });
  app.use('/api/dashboard', dashRouter);
  app.use('/api/audit-logs', auditRouter);

  app.use('/api/settings', createSettingsRoutes({ db, requireAuth, requireRoles }));

  app.use('/api', (req, res) => {
    res.status(404).json({ error: 'API endpoint not found', code: 'NOT_FOUND' });
  });

  // Serve built React Frontend in production if Frontend/dist exists
  const frontendDist = path.resolve(BACKEND_ROOT, '../Frontend/dist');
  if (fs.existsSync(frontendDist)) {
    app.use(express.static(frontendDist));
    app.get('/{*splat}', (req, res) => {
      res.sendFile(path.join(frontendDist, 'index.html'));
    });
  }

  // Centralized error handler
  app.use((err, req, res, next) => {
    if (err instanceof AppError) {
      return res.status(err.status).json({ error: err.message, code: err.code });
    }
    if (err && err.type === 'entity.too.large') {
      return res.status(413).json({ error: 'Payload too large', code: 'PAYLOAD_TOO_LARGE' });
    }
    if (err instanceof SyntaxError && err.status === 400) {
      return res.status(400).json({ error: 'Malformed JSON body', code: 'INVALID_JSON' });
    }
    console.error('Unhandled Express error:', err);
    return res.status(500).json({ error: 'Internal server error', code: 'INTERNAL_ERROR' });
  });

  return { app, db, config };
}

module.exports = { createApp };
