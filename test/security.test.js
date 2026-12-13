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

// ---------- change password, remove co-owners ----------
test('changing the password needs the current one and ends other sessions', async () => {
  const s = await salon(), other = await signIn(s.email);
  const change = (current, password) => s.api('POST', '/api/admin/password', { current, password });
  assert.equal((await change('wrongpassword', 'newpassword1')).status, 403);
  assert.equal((await change('password123', 'short')).status, 400);
  assert.equal((await change('password123', 'newpassword1')).status, 200);
  assert.equal(await me(s.api), 200);
  assert.equal(await me(other), 401);
});

test('only the first owner can remove co-owners', async () => {
  const s = await salon(), stranger = await salon();
  const add = (name) => s.api('POST', '/api/admin/owners', { name, email: `${name}-${s.slug}@example.test`, password: 'password123' });
  await add('co'); await add('two');
  const rows = (await s.api('GET', '/api/admin/owners')).body;
  const [first, co, two] = rows;
  assert.deepEqual([first.first, first.you, first.removable], [true, true, false]);
  assert.deepEqual([co.first, co.you, co.removable], [false, false, true]);
  const coApi = await signIn(co.email);
  assert.equal((await coApi('GET', '/api/admin/owners')).body.some((o) => o.removable), false);
  assert.equal((await coApi('DELETE', `/api/admin/owners/${first.id}`)).status, 403);
  assert.equal((await coApi('DELETE', `/api/admin/owners/${two.id}`)).status, 403);
  assert.equal((await s.api('DELETE', `/api/admin/owners/${first.id}`)).status, 409);
  assert.equal((await stranger.api('DELETE', `/api/admin/owners/${co.id}`)).status, 404);
  assert.equal((await s.api('DELETE', `/api/admin/owners/${co.id}`)).status, 200);
  assert.equal(await me(coApi), 401);
});

// ---------- one email address ----------
test('validEmail accepts one plain address only', () => {
  const { validEmail } = require('../email');
  for (const bad of ['a@b.com,c@d.com', 'a@b.com;c@d.com', 'x<a@b.com>', '"a"@b.com', 'a@b@c.com', 'a b@c.com', 'a@b']) assert.equal(validEmail(bad), false, bad);
  for (const ok of ["o'neil+salon@mail.co.uk", 'first.last-x@sub.example.gy']) assert.equal(validEmail(ok), true, ok);
});

async function bookable() {
  const s = await salon();
  const svc = (await s.api('POST', '/api/admin/services', { name: 'Cut', durationMin: 30, price: 1000 })).body.id;
  const all = [0, 1, 2, 3, 4, 5, 6];
  await s.api('PUT', '/api/admin/salon', { hours: Object.fromEntries(all.map((d) => [d, ['09:00', '17:00']])) });
  const date = new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10);
  const client = browser();
  let slot = 9 * 60;
  const book = (extra = {}) => {
    const time = `${String(Math.floor(slot / 60)).padStart(2, '0')}:${String(slot % 60).padStart(2, '0')}`;
    slot += 30;
    return client('POST', `/api/public/${s.slug}/book`, { serviceId: svc, date, time, name: 'Client', phone: '600-1234', ...extra });
  };
  return { ...s, book };
}

test('booking refuses a list of email addresses', async () => {
  const s = await bookable();
  assert.equal((await s.book({ email: 'a@b.com,c@d.com' })).status, 400);
  assert.equal((await s.book({ email: 'a+x@b.com' })).status, 200);
});

// ---------- unconfirmed bookings per phone ----------
test('one phone number holds at most 3 unconfirmed bookings', async () => {
  const s = await bookable();
  for (const phone of ['600-1234', '+592 600 1234', '6001234']) assert.equal((await s.book({ phone })).status, 200, phone);
  const fourth = await s.book({ phone: '592-600-1234' });
  assert.equal(fourth.status, 409);
  assert.equal((await s.book({ phone: '600-9999' })).status, 200);
  const rows = (await s.api('GET', '/api/admin/appointments')).body;
  await s.api('POST', `/api/admin/appointments/${rows[0].id}/confirm`);
  assert.equal((await s.book()).status, 200);
});

test('old unconfirmed bookings do not count', async () => {
  const s = await bookable();
  for (let i = 0; i < 3; i++) await s.book();
  db.prepare(`UPDATE appointments SET status = 'payment_submitted', start_local = '2020-01-01T09:00', end_local = '2020-01-01T09:30'
    WHERE salon_id = (SELECT id FROM salons WHERE slug = ?)`).run(s.slug);
  assert.equal((await s.book()).status, 200);
});

// ---------- Google Calendar connect, old page copies ----------
test('Google connect finishes only for the owner who started it', async () => {
  const a = await salon(), b = await salon();
  const url = `/api/google/callback?code=x&state=${sign({ oid: ownerRow(a.email).id, exp: later(), n: 'g' })}`;
  for (const who of [browser(), b.api]) assert.equal((await who('GET', url)).location, '/admin.html?google=other-user');
});

test('old copies of pages are not served', async () => {
  assert.equal((await browser()('GET', '/index.html.bak-20261106')).status, 404);
});
