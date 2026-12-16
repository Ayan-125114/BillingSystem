const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const BACKEND_ROOT = path.resolve(__dirname, '../..');
const DEFAULT_DATA_DIR = process.env.DATA_DIR || path.join(BACKEND_ROOT, 'data');

function ensureDir(dir) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function loadOrCreateSecret(dataDir) {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 32) {
    return process.env.SESSION_SECRET;
  }
  ensureDir(dataDir);
  const secretFile = path.join(dataDir, '.session_secret');
  if (fs.existsSync(secretFile)) {
    const existing = fs.readFileSync(secretFile, 'utf8').trim();
    if (existing.length >= 32) return existing;
  }
  const generated = crypto.randomBytes(48).toString('hex');
  fs.writeFileSync(secretFile, generated, { mode: 0o600 });
  return generated;
}

function createConfig(overrides = {}) {
  const dataDir = overrides.dataDir || DEFAULT_DATA_DIR;
  ensureDir(dataDir);
  const isCloudOrProd = Boolean(process.env.PORT || process.env.NODE_ENV === 'production');
  return {
    port: Number(overrides.port ?? process.env.PORT ?? 5000),
    host: overrides.host || process.env.HOST || (isCloudOrProd ? '0.0.0.0' : '127.0.0.1'),
    frontendOrigin: overrides.frontendOrigin || process.env.FRONTEND_ORIGIN || 'http://127.0.0.1:5173',
    dataDir,
    dbPath: overrides.dbPath || process.env.DB_PATH || path.join(dataDir, 'billing.db'),
    sessionSecret: overrides.sessionSecret || loadOrCreateSecret(dataDir),
    tokenTtlSeconds: Number(overrides.tokenTtlSeconds ?? 8 * 60 * 60),
    cookieName: 'bs_session',
    cookieSecure: Boolean(overrides.cookieSecure ?? (process.env.COOKIE_SECURE === 'true')),
    rateLimitWindowMs: 15 * 60 * 1000,
    rateLimitMaxAttempts: Number(overrides.rateLimitMaxAttempts ?? 15)
  };
}

module.exports = { createConfig, BACKEND_ROOT };
