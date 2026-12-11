'use strict';

/**
 * Forge Athletic — trial booking API
 *
 * Zero dependencies. Node 18+ only.
 *   node server/server.js
 *
 * Serves the static site from ../gym and exposes:
 *   POST   /api/trials        create a trial request   (public, rate limited)
 *   GET    /api/trials        list requests            (admin token)
 *   PATCH  /api/trials/:id    mark contacted / reopen  (admin token)
 *   GET    /api/health        liveness probe
 */

const http = require('node:http');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT, 'gym');
const DATA_DIR = path.join(ROOT, 'data');
const DATA_FILE = path.join(DATA_DIR, 'trials.json');

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';

const ADMIN_TOKEN = process.env.ADMIN_TOKEN || crypto.randomBytes(12).toString('hex');

const WINDOW_MS = 10 * 60 * 1000;
const MAX_PER_WINDOW = 5;

const PROGRAMS = [
  'Strength Foundations',
  'Conditioning',
  'Olympic Lifting',
  'One-to-one',
  'Not sure yet'
];

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.ico': 'image/x-icon',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8'
};

/* ---------------------------------------------------------------- storage */

let writeChain = Promise.resolve();

async function readAll() {
  try {
    const raw = await fsp.readFile(DATA_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw err;
  }
}

function writeAll(rows) {
  writeChain = writeChain.then(async () => {
    await fsp.mkdir(DATA_DIR, { recursive: true });
    const tmp = DATA_FILE + '.' + process.pid + '.tmp';
    await fsp.writeFile(tmp, JSON.stringify(rows, null, 2), 'utf8');
    await fsp.rename(tmp, DATA_FILE);
  });
  return writeChain;
}

/* ------------------------------------------------------------ validation */

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;

function validate(body) {
  const errors = {};
  const clean = {};

  const name = String(body.name || '').trim();
  if (name.length < 2 || name.length > 80) errors.name = 'Enter your full name.';
  else clean.name = name;

  const email = String(body.email || '').trim();
  if (!EMAIL_RE.test(email) || email.length > 160) errors.email = 'That email doesn\'t look right.';
  else clean.email = email;

  const phone = String(body.phone || '').trim();
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 20) errors.phone = 'Add a number we can reach you on.';
  else clean.phone = phone;

  const program = String(body.program || '').trim();
  if (!PROGRAMS.includes(program)) errors.program = 'Pick a programme.';
  else clean.program = program;

  const when = String(body.when || '').trim().slice(0, 80);
  clean.when = when;

  const message = String(body.message || '').trim();
  if (message.length > 1000) errors.message = 'Keep it under 1000 characters.';
  else clean.message = message;

  if (body.consent !== true) errors.consent = 'We need permission to contact you.';

  return { errors, clean };
}

/* ------------------------------------------------------------ rate limit */

const hits = new Map();

function rateLimited(ip) {
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter(function (t) { return now - t < WINDOW_MS; });
  if (recent.length >= MAX_PER_WINDOW) {
    hits.set(ip, recent);
    return true;
  }
  recent.push(now);
  hits.set(ip, recent);
  return false;
}

setInterval(function () {
  const now = Date.now();
  for (const [ip, times] of hits) {
    const keep = times.filter(function (t) { return now - t < WINDOW_MS; });
    if (keep.length) hits.set(ip, keep);
    else hits.delete(ip);
  }
}, WINDOW_MS).unref();

/* --------------------------------------------------------------- helpers */

function json(res, status, body, extraHeaders) {
  const payload = JSON.stringify(body);
  res.writeHead(status, Object.assign({
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
    'Cache-Control': 'no-store'
  }, extraHeaders || {}));
  res.end(payload);
}

function clientIp(req) {
  const fwd = req.headers['x-forwarded-for'];
  if (fwd) return String(fwd).split(',')[0].trim();
  return req.socket.remoteAddress || 'unknown';
}

function readJson(req, limit) {
  return new Promise(function (resolve, reject) {
    let size = 0;
    const chunks = [];
    req.on('data', function (chunk) {
      size += chunk.length;
      if (size > limit) {
        reject(Object.assign(new Error('payload too large'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', function () {
      if (!chunks.length) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch (err) {
        reject(Object.assign(new Error('invalid json'), { status: 400 }));
      }
    });
    req.on('error', reject);
  });
}

function authorised(req) {
  const header = req.headers['x-admin-token'] || '';
  if (header.length !== ADMIN_TOKEN.length) return false;
  return crypto.timingSafeEqual(Buffer.from(header), Buffer.from(ADMIN_TOKEN));
}

async function serveStatic(req, res, pathname) {
  let rel = decodeURIComponent(pathname);
  if (rel === '/' || rel === '') rel = '/index.html';
  if (rel.endsWith('/')) rel += 'index.html';

  const target = path.join(PUBLIC_DIR, path.normalize(rel));
  if (!target.startsWith(PUBLIC_DIR + path.sep) && target !== PUBLIC_DIR) {
    return json(res, 403, { error: 'forbidden' });
  }

  let stat;
  try {
    stat = await fsp.stat(target);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end('<h1>404</h1><p>Not found. <a href="/">Back to the site</a>.</p>');
  }

  if (stat.isDirectory()) {
    return serveStatic(req, res, rel.replace(/\/?$/, '/index.html'));
  }

  const ext = path.extname(target).toLowerCase();
  const type = MIME[ext] || 'application/octet-stream';
  const cache = 'no-cache, must-revalidate';

  res.writeHead(200, {
    'Content-Type': type,
    'Content-Length': stat.size,
    'Cache-Control': cache
  });
  fs.createReadStream(target).pipe(res);
}

/* ------------------------------------------------------------------ routes */

async function handleCreate(req, res) {
  const ip = clientIp(req);
  if (rateLimited(ip)) {
    return json(res, 429, { error: 'Too many requests. Try again later.' }, { 'Retry-After': '600' });
  }

  let body;
  try {
    body = await readJson(req, 16 * 1024);
  } catch (err) {
    return json(res, err.status || 400, { error: err.message });
  }

  if (String(body.website || '').trim()) {
    return json(res, 201, { id: crypto.randomUUID(), createdAt: new Date().toISOString() });
  }

  const { errors, clean } = validate(body);
  if (Object.keys(errors).length) {
    return json(res, 422, { error: 'validation failed', errors: errors });
  }

  const record = Object.assign(clean, {
    id: crypto.randomUUID(),
    status: 'new',
    createdAt: new Date().toISOString(),
    ip: ip,
    userAgent: String(req.headers['user-agent'] || '').slice(0, 200)
  });

  const rows = await readAll();
  rows.unshift(record);
  await writeAll(rows);

  console.log('[trial] ' + record.name + ' · ' + record.program + ' · ' + record.email);
  json(res, 201, { id: record.id, createdAt: record.createdAt });
}

async function handleList(req, res) {
  if (!authorised(req)) return json(res, 401, { error: 'unauthorised' });
  const rows = await readAll();
  json(res, 200, { trials: rows, total: rows.length });
}

async function handlePatch(req, res, id) {
  if (!authorised(req)) return json(res, 401, { error: 'unauthorised' });

  let body;
  try {
    body = await readJson(req, 4 * 1024);
  } catch (err) {
    return json(res, err.status || 400, { error: err.message });
  }

  const status = body.status === 'contacted' ? 'contacted' : 'new';
  const rows = await readAll();
  const row = rows.find(function (r) { return r.id === id; });
  if (!row) return json(res, 404, { error: 'not found' });

  row.status = status;
  row.updatedAt = new Date().toISOString();
  await writeAll(rows);
  json(res, 200, { ok: true, trial: row });
}

/* -------------------------------------------------------------------- boot */

const server = http.createServer(function (req, res) {
  const url = new URL(req.url, 'http://' + (req.headers.host || 'localhost'));
  const pathname = url.pathname;

  if (pathname === '/api/health') {
    return json(res, 200, { ok: true, uptime: Math.round(process.uptime()) });
  }

  if (pathname === '/api/trials') {
    if (req.method === 'POST') return handleCreate(req, res).catch(fail(res));
    if (req.method === 'GET') return handleList(req, res).catch(fail(res));
    return json(res, 405, { error: 'method not allowed' });
  }

  const patchMatch = pathname.match(/^\/api\/trials\/([\w-]+)$/);
  if (patchMatch) {
    if (req.method === 'PATCH') return handlePatch(req, res, patchMatch[1]).catch(fail(res));
    return json(res, 405, { error: 'method not allowed' });
  }

  if (pathname.startsWith('/api/')) return json(res, 404, { error: 'no such endpoint' });

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return json(res, 405, { error: 'method not allowed' });
  }

  serveStatic(req, res, pathname).catch(fail(res));
});

function fail(res) {
  return function (err) {
    console.error('[error]', err);
    if (!res.headersSent) json(res, 500, { error: 'server error' });
    else res.end();
  };
}

server.listen(PORT, HOST, function () {
  console.log('');
  console.log('  Forge Athletic');
  console.log('  site    http://localhost:' + PORT + '/');
  console.log('  admin   http://localhost:' + PORT + '/admin.html');
  console.log('  api     http://localhost:' + PORT + '/api/health');
  console.log('');
  if (!process.env.ADMIN_TOKEN) {
    console.log('  ADMIN_TOKEN not set. Using a generated one for this run:');
    console.log('  ' + ADMIN_TOKEN);
    console.log('  Paste it into /admin.html. Set ADMIN_TOKEN to keep it stable.');
    console.log('');
  }
  console.log('  data    ' + DATA_FILE);
  console.log('');
});
