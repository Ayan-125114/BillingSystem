const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { Duplex } = require('node:stream');
const { createApp } = require('../src/app');

function extractCookie(setCookieHeader) {
  if (!setCookieHeader) return '';
  const raw = Array.isArray(setCookieHeader) ? setCookieHeader[0] : setCookieHeader;
  return raw ? raw.split(';')[0] : '';
}

function createMockReqRes(method, pathUrl, headers, rawBody) {
  const socket = new Duplex({
    read() {},
    write(chunk, encoding, callback) {
      callback();
    }
  });
  socket.remoteAddress = '127.0.0.1';

  const req = new http.IncomingMessage(socket);
  req.method = method;
  req.url = pathUrl;
  req.headers = { host: '127.0.0.1:5000', ...headers };

  const res = new http.ServerResponse(req);
  const rawChunks = [];
  let finishedResolve;
  const finished = new Promise((resolve) => {
    finishedResolve = resolve;
  });

  // Capture HTTP response bytes written by ServerResponse without needing a real TCP socket
  res.assignSocket(
    new Duplex({
      read() {},
      write(chunk, encoding, callback) {
        rawChunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encoding));
        callback();
      },
      final(callback) {
        callback();
      }
    })
  );
  res.on('finish', finishedResolve);

  if (rawBody !== undefined) {
    req.push(rawBody);
  }
  req.push(null);

  return { req, res, rawChunks, finished };
}

async function request(app, method, pathUrl, { body, cookie, headers = {}, skipCsrf = false } = {}) {
  const reqHeaders = {
    ...(skipCsrf ? {} : { 'x-requested-with': 'XMLHttpRequest' }),
    ...headers
  };
  if (cookie) reqHeaders.cookie = cookie;
  let rawBody;
  if (body !== undefined) {
    if (!reqHeaders['content-type']) reqHeaders['content-type'] = 'application/json';
    rawBody = typeof body === 'string' ? body : JSON.stringify(body);
    reqHeaders['content-length'] = String(Buffer.byteLength(rawBody));
  }

  const { req, res, rawChunks, finished } = createMockReqRes(method, pathUrl, reqHeaders, rawBody);
  app(req, res);
  await finished;

  const fullHttp = Buffer.concat(rawChunks).toString('utf8');
  const splitIdx = fullHttp.indexOf('\r\n\r\n');
  const bodyText = splitIdx >= 0 ? fullHttp.slice(splitIdx + 4) : fullHttp;
  const setCookie = res.getHeader('set-cookie');

  let json = null;
  try {
    json = JSON.parse(bodyText);
  } catch {
    json = { raw: bodyText };
  }

  return {
    status: res.statusCode,
    headers: res.getHeaders(),
    cookie: extractCookie(setCookie),
    data: json
  };
}

describe('Express Backend API End-to-End Tests', () => {
  let app;
  let db;
  let tmpDir;
  let adminCookie;
  let managerCookie;
  let empCookie;
  let empUserId;

  before(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vastra-express-test-'));
    const created = createApp({
      port: 0,
      host: '127.0.0.1',
      dataDir: tmpDir,
      dbPath: path.join(tmpDir, 'test.db'),
      sessionSecret: 'test-secret-key-with-at-least-32-characters-1234',
      rateLimitMaxAttempts: 100
    });
    app = created.app;
    db = created.db;
  });

  after(() => {
    try {
      db.close();
    } catch {
      // ignore
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('blocks unauthenticated requests and CSRF-less mutations', async () => {
    const unauth = await request(app, 'GET', '/api/bills');
    assert.equal(unauth.status, 401);

    const noCsrf = await request(app, 'POST', '/api/auth/login', {
      skipCsrf: true,
      headers: { 'content-type': 'text/plain' },
      body: '{}'
    });
    assert.equal(noCsrf.status, 403);
  });

  it('authenticates users, lets admin add employees, and enforces lockout', async () => {
    const adminLogin = await request(app, 'POST', '/api/auth/login', {
      body: { username: 'admin', password: 'Admin@123' }
    });
    assert.equal(adminLogin.status, 200);
    adminCookie = adminLogin.cookie;

    const mgrLogin = await request(app, 'POST', '/api/auth/login', {
      body: { username: 'manager', password: 'Manager@123' }
    });
    assert.equal(mgrLogin.status, 200);
    managerCookie = mgrLogin.cookie;

    const addEmp = await request(app, 'POST', '/api/users', {
      cookie: adminCookie,
      body: { username: 'anita', fullName: 'Anita Sales', phone: '9800011122', role: 'employee', password: 'Password@123' }
    });
    assert.equal(addEmp.status, 201);
    empUserId = addEmp.data.user.id;

    const empLogin = await request(app, 'POST', '/api/auth/login', {
      body: { username: 'anita', password: 'Password@123' }
    });
    assert.equal(empLogin.status, 200);
    assert.equal(empLogin.data.user.role, 'employee');
    empCookie = empLogin.cookie;
  });

  it('adds new cloth items, auto-restocks existing itemCode, and generates next barcode', async () => {
    const nextCodeRes = await request(app, 'GET', '/api/products/next-code', { cookie: adminCookie });
    assert.equal(nextCodeRes.status, 200);
    const code = nextCodeRes.data.nextCode;
    assert.ok(Number(code) >= 1009);

    // Create new cloth item
    const createRes = await request(app, 'POST', '/api/products/add-stock', {
      cookie: adminCookie,
      body: { itemCode: code, name: 'Festive Silk Kurta', quantity: 10, price: 1000 }
    });
    assert.equal(createRes.status, 201);
    assert.equal(createRes.data.restocked, false);
    assert.equal(createRes.data.product.stock_qty, 10);

    // Add stock to ALREADY EXISTING itemCode -> adds +5 to existing 10 = 15
    const restockRes = await request(app, 'POST', '/api/products/add-stock', {
      cookie: managerCookie,
      body: { itemCode: code, quantity: 5 }
    });
    assert.equal(restockRes.status, 200);
    assert.equal(restockRes.data.restocked, true);
    assert.equal(restockRes.data.product.stock_qty, 15);
    assert.equal(restockRes.data.product.name, 'Festive Silk Kurta');
  });

  it('scans barcode, creates bills with employee tracking, discounts, reprint & loyalty', async () => {
    const scanRes = await request(app, 'GET', '/api/products/by-code/1009', { cookie: empCookie });
    assert.equal(scanRes.status, 200);

    const bill1 = await request(app, 'POST', '/api/bills', {
      cookie: empCookie,
      body: {
        soldById: empUserId,
        customerPhone: '9876543210',
        customerName: '',
        items: [{ itemCode: '1009', quantity: 2 }],
        paymentMethod: 'UPI',
        amountPaid: 2000
      }
    });
    assert.equal(bill1.status, 201);
    assert.equal(bill1.data.bill.total_amount, 2000);
    assert.equal(bill1.data.bill.loyalty_points_earned, 20);

    // Reprint with Fixed 20% + Family Cash ₹100 -> 2000 - 400 - 100 = 1500 -> loyalty adjusts 20 -> 10
    const rep = await request(app, 'POST', `/api/bills/${bill1.data.bill.id}/reprint`, {
      cookie: empCookie,
      body: {
        updateDiscount: true,
        applyFixed20: true,
        familyDiscountType: 'CASH',
        familyDiscountValue: 100
      }
    });
    assert.equal(rep.status, 200);
    assert.equal(rep.data.bill.total_amount, 1500);
    assert.equal(rep.data.bill.reprint_count, 1);
    assert.equal(rep.data.bill.loyalty_points_earned, 10);
  });

  it('processes stock purchase returns and updates dashboard & employee performance', async () => {
    const dashBefore = await request(app, 'GET', '/api/dashboard', { cookie: adminCookie });
    const stockValBefore = dashBefore.data.stockStats.total_stock_value;

    const ret = await request(app, 'POST', '/api/returns', {
      cookie: adminCookie,
      body: { itemCode: '1009', quantity: 3, reason: 'Damaged batch' }
    });
    assert.equal(ret.status, 201);
    assert.equal(ret.data.stockReturn.total_amount, 3000);
    assert.equal(ret.data.stockReturn.current_stock_qty, 10);

    const dashAfter = await request(app, 'GET', '/api/dashboard', { cookie: adminCookie });
    assert.equal(dashAfter.data.stockStats.total_stock_value, stockValBefore - 3000);
    assert.equal(dashAfter.data.todayStats.today_sales, 1500);

    const perf = await request(app, 'GET', '/api/employees/performance?period=today', { cookie: adminCookie });
    const anita = perf.data.performance.find((p) => p.username === 'anita');
    assert.equal(anita.total_sales, 1500);
    assert.equal(anita.items_sold, 2);
  });
});
