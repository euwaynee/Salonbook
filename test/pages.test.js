const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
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
