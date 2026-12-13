const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { startApp } = require('./helpers');

const PUBLIC = path.join(__dirname, '..', 'public');
let app, salon;
before(async () => { app = await startApp(); salon = await app.newSalon(); });
after(async () => { await app.stop(); });

const get = async (url) => { const r = await fetch(app.base + url); return { status: r.status, text: await r.text() }; };

test('booking page loads its scripts from files', async () => {
  const { text } = await get(`/s/${salon.slug}`);
  assert.match(text, /<script src="\/booking-logic\.js\?v=\w+"><\/script>/);
  assert.match(text, /<script src="\/book\.js\?v=\w+"><\/script>/);
  assert.doesNotMatch(text, /<script>/);
});

test('booking assets are served', async () => {
  for (const url of ['/booking-logic.js', '/book.js', '/designs/classic.css', '/designs/classic.js'])
    assert.equal((await get(url)).status, 200, url);
});

test('every public script parses', () => {
  for (const f of fs.readdirSync(PUBLIC, { recursive: true }).filter((f) => f.endsWith('.js')))
    execFileSync(process.execPath, ['--check', path.join(PUBLIC, f)]);
});

const loadDesign = (name) => {
  const window = { Designs: {} };
  vm.runInNewContext(fs.readFileSync(path.join(PUBLIC, 'designs', `${name}.js`), 'utf8'), { window });
  return window.Designs[name];
};

test('studio and express show the right sections at each step', async () => {
  const want = {
    studio: [['step-service'], ['step-time'], ['step-details']],
    express: [['step-service'], ['step-time', 'step-details'], ['step-time', 'step-details']],
  };
  for (const [name, steps] of Object.entries(want)) {
    for (const ext of ['css', 'js']) assert.equal((await get(`/designs/${name}.${ext}`)).status, 200, `${name}.${ext}`);
    const d = loadDesign(name);
    steps.forEach((ids, i) => assert.deepEqual(Array.from(d.visible(i + 1)), ids, `${name} step ${i + 1}`));
    assert.equal(d.advanceOnSelect, false);
  }
});

test('booking page gets the salon’s cancellation policy', async () => {
  await salon.api('PUT', '/api/admin/client-changes', { enabled: true, cutoffHours: 24, policy: 'Deposits are kept for late changes.' });
  assert.equal((await salon.api('GET', `/api/public/${salon.slug}`)).body.salon.policy, 'Deposits are kept for late changes.');
});

test('settings offers all three designs and photo uploads', async () => {
  const { text } = await get('/admin.html');
  for (const d of ['classic', 'studio', 'express']) assert.match(text, new RegExp(`name="design" value="${d}"`));
  assert.match(text, /id="f-cover"/);
  assert.match(text, /id="f-gallery"/);
});

test('book, pay, move and cancel under each design', async () => {
  const s = await app.newSalon();
  const ok = async (p) => { const r = await p; assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body; };
  await ok(s.api('PUT', '/api/admin/salon', { mmgNumber: '6000000' }));
  const { id } = await ok(s.api('POST', '/api/admin/services', { name: 'Cut', durationMin: 30, price: 2000 }));
  for (const design of ['classic', 'studio', 'express']) {
    await ok(s.api('PUT', '/api/admin/design', { design }));
    // A date a few weeks out, stepping over Sundays.
    const d = new Date(Date.now() + 20 * 864e5);
    if (d.getUTCDay() === 0) d.setUTCDate(d.getUTCDate() + 1);
    const date = d.toISOString().slice(0, 10);
    const base = `/api/public/${s.slug}`;
    const { slots } = await ok(s.api('GET', `${base}/slots?service=${id}&date=${date}`));
    const b = await ok(s.api('POST', `${base}/book`, { serviceId: id, date, time: slots[0], name: 'Test Client', phone: '6001234' }));
    const a = `${base}/appointments/${b.code}`;
    await ok(s.api('POST', `${a}/payment`, { method: 'mmg', reference: 'TXN12345' }));
    await ok(s.api('POST', `${a}/reschedule`, { t: b.token, date, time: slots[4] }));
    await ok(s.api('POST', `${a}/cancel`, { t: b.token }));
  }
});

test('booking page has a Find my booking form', async () => {
  const { text } = await get(`/s/${salon.slug}`);
  for (const id of ['find-open', 'find-form', 'find-code', 'find-last4']) assert.match(text, new RegExp(`id="${id}"`));
});

test('every page links the SalonBook icons', async () => {
  for (const url of ['/', '/admin.html', '/platform.html', '/reset.html', `/s/${salon.slug}`, '/privacy', '/terms']) {
    const { text } = await get(url);
    assert.match(text, /rel="icon" href="\/favicon\.ico"/, url);
    assert.match(text, /rel="icon" href="\/icon\.svg" type="image\/svg\+xml"/, url);
    assert.match(text, /rel="apple-touch-icon" href="\/apple-touch-icon\.png"/, url);
  }
  for (const url of ['/favicon.ico', '/icon.svg', '/apple-touch-icon.png']) assert.equal((await get(url)).status, 200, url);
});
