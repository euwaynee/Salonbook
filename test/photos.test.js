const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');
const { startApp } = require('./helpers');

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
// A data URL of at least n characters that starts like a real PNG.
const pad = (n) => PNG.slice(0, 22) + Buffer.concat([Buffer.from(PNG.slice(22), 'base64'), Buffer.alloc(Math.ceil((n * 3) / 4))]).toString('base64');

let app;
before(async () => { app = await startApp(); });
after(async () => { await app.stop(); });

const pub = async (s) => (await s.api('GET', `/api/public/${s.slug}`)).body.salon;
const add = (s, kind, data = PNG) => s.api('POST', '/api/admin/photos', { kind, data });

test('new salon is classic with no photos', async () => {
  const s = await app.newSalon();
  const salon = await pub(s);
  assert.equal(salon.design, 'classic');
  assert.deepEqual(salon.photos, { cover: null, gallery: [] });
  const me = (await s.api('GET', '/api/admin/me')).body.salon;
  assert.equal(me.design, 'classic');
  assert.deepEqual(me.photos, { cover: null, gallery: [] });
});

test('design can be changed', async () => {
  const s = await app.newSalon();
  assert.equal((await s.api('PUT', '/api/admin/design', { design: 'studio' })).status, 200);
  assert.equal((await pub(s)).design, 'studio');
  assert.equal((await s.api('PUT', '/api/admin/design', { design: 'neon' })).status, 400);
  assert.equal((await pub(s)).design, 'studio');
});

test('photo round trip', async () => {
  const s = await app.newSalon();
  const r = await add(s, 'cover');
  assert.equal(r.status, 200);
  const img = await fetch(app.base + r.body.url);
  assert.equal(img.status, 200);
  assert.equal(img.headers.get('content-type'), 'image/png');
  assert.equal(img.headers.get('cache-control'), 'public, max-age=86400');
  assert.equal((await s.api('DELETE', `/api/admin/photos/${r.body.id}`)).status, 200);
  assert.equal((await fetch(app.base + r.body.url)).status, 404);
});

test('a second cover replaces the first', async () => {
  const s = await app.newSalon();
  const a = (await add(s, 'cover')).body, b = (await add(s, 'cover')).body;
  assert.equal((await fetch(app.base + a.url)).status, 404);
  assert.equal((await pub(s)).photos.cover.id, b.id);
});

test('fifth gallery photo refused', async () => {
  const s = await app.newSalon();
  for (let i = 0; i < 4; i++) assert.equal((await add(s, 'gallery')).status, 200);
  const r = await add(s, 'gallery');
  assert.equal(r.status, 400);
  assert.equal(r.body.error, 'You can have up to four gallery photos. Remove one first.');
  assert.equal((await pub(s)).photos.gallery.length, 4);
});

test('bad uploads refused', async () => {
  const s = await app.newSalon();
  const bad = [
    `data:image/png;base64,${Buffer.from('just some text').toString('base64')}`,
    `data:image/svg+xml;base64,${Buffer.from('<svg/>').toString('base64')}`,
    pad(250001),
  ];
  for (const data of bad) {
    const r = await add(s, 'cover', data);
    assert.equal(r.status, 400);
    assert.ok(r.body.error);
  }
  assert.equal((await add(s, 'banner')).status, 400);
  assert.equal((await pub(s)).photos.cover, null);
});

test('one salon cannot delete or serve another salon’s photo', async () => {
  const a = await app.newSalon(), b = await app.newSalon();
  const p = (await add(a, 'cover')).body;
  assert.equal((await b.api('DELETE', `/api/admin/photos/${p.id}`)).status, 404);
  assert.equal((await fetch(`${app.base}/api/public/${b.slug}/photos/${p.id}`)).status, 404);
  assert.equal((await fetch(app.base + p.url)).status, 200);
});

test('suspended salon photos are not served', async () => {
  const s = await app.newSalon();
  const p = (await add(s, 'cover')).body;
  const db = new Database(app.dbPath);
  db.prepare("UPDATE salons SET suspended_at = datetime('now') WHERE slug = ?").run(s.slug);
  db.close();
  assert.equal((await fetch(app.base + p.url)).status, 404);
});
