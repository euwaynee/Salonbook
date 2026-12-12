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
