const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const Database = require('better-sqlite3');
const { startApp } = require('./helpers');

let app, db, n = 0;
before(async () => { app = await startApp(); db = new Database(app.dbPath); });
after(async () => { db.close(); await app.stop(); });

const SECRET = 'test-session-secret';
const hmac = (s) => crypto.createHmac('sha256', SECRET).update(s).digest('base64url');
const sign = (p) => { const b = Buffer.from(JSON.stringify(p)).toString('base64url'); return `${b}.${hmac(b)}`; };
const ownerRow = (email) => db.prepare('SELECT * FROM owners WHERE email = ?').get(email);
const later = () => Date.now() + 3600e3;

// A browser: keeps its own cookie, and has its own address so the rate limits don't mix tests up.
function browser() {
  const ip = `10.0.${++n >> 8}.${n & 255}`;
  let cookie = '';
  const b = async (method, url, body) => {
    const r = await fetch(app.base + url, {
      method, redirect: 'manual',
      headers: { 'X-Forwarded-For': ip, cookie, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const set = r.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    return { status: r.status, location: r.headers.get('location'), setCookie: set, body: await r.json().catch(() => null) };
  };
  b.useCookie = (c) => { cookie = c; };
  return b;
}
async function salon() {
  const api = browser(), email = `s${n}@example.test`;
  const r = await api('POST', '/api/auth/register', { salonName: `Sec ${n}`, name: 'Owner', email, password: 'password123' });
  assert.equal(r.status, 200);
  return { api, email, slug: r.body.slug };
}
async function signIn(email, password = 'password123') {
  const api = browser();
  const r = await api('POST', '/api/auth/login', { email, password });
  assert.equal(r.status, 200);
  return api;
}
const me = async (api) => (await api('GET', '/api/admin/me')).status;

// ---------- sessions ----------
test('password reset signs out other sessions', async () => {
  const s = await salon();
  const o = ownerRow(s.email);
  const token = sign({ oid: o.id, exp: later(), n: 'pw', m: hmac('pw:' + o.password_hash).slice(0, 16) });
  const other = browser();
  assert.equal((await other('POST', '/api/auth/reset', { token, password: 'newpassword1' })).status, 200);
  assert.equal(await me(s.api), 401);
  assert.equal(await me(other), 200);
});

test('session without password mark is refused', async () => {
  const s = await salon();
  const old = browser();
  old.useCookie(`sb_session=${sign({ oid: ownerRow(s.email).id, exp: later() })}`);
  assert.equal(await me(old), 401);
});

test('verify link signs in only once', async () => {
  const s = await salon();
  db.prepare('UPDATE owners SET email_verified = 0 WHERE email = ?').run(s.email);
  const url = `/api/auth/verify?t=${sign({ oid: ownerRow(s.email).id, exp: later(), n: 'ev', e: s.email })}`;
  assert.match((await browser()('GET', url)).setCookie, /sb_session=/);
  const again = await browser()('GET', url);
  assert.equal(again.setCookie, null);
  assert.equal(again.location, '/admin.html?verified=1');
});
