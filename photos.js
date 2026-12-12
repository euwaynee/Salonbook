// Cover and gallery photos for the booking page. Kept in the database so the backups include them.
const db = require('./db');

const MAX_CHARS = 250000; // the whole data URL; fits under the 300 KB request limit
const MAX_GALLERY = 4;
const MAGIC = {
  'image/png': (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  'image/jpeg': (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  'image/webp': (b) => b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP',
};

const urlFor = (salon, id) => `/api/public/${encodeURIComponent(salon.slug)}/photos/${id}`;

function photosFor(salon) {
  const rows = db.prepare('SELECT id, kind FROM salon_photos WHERE salon_id = ? ORDER BY id').all(salon.id);
  const out = (r) => ({ id: r.id, url: urlFor(salon, r.id) });
  const cover = rows.find((r) => r.kind === 'cover');
  return { cover: cover ? out(cover) : null, gallery: rows.filter((r) => r.kind === 'gallery').map(out) };
}

function parse(data) {
  if (typeof data !== 'string' || data.length > MAX_CHARS) return null;
  const m = data.match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!m) return null;
  const bytes = Buffer.from(m[2], 'base64');
  return MAGIC[m[1]](bytes) ? { mime: m[1], bytes } : null;
}

// `router` is the signed-in owner router, so req.salon is set.
function adminRoutes(router) {
  router.post('/photos', (req, res) => {
    const { kind, data } = req.body || {};
    if (kind !== 'cover' && kind !== 'gallery') return res.status(400).json({ error: 'Choose a cover or a gallery photo.' });
    const img = parse(data);
    if (!img) return res.status(400).json({ error: 'Photo must be a PNG, JPEG or WebP image of about 180 KB or less.' });
    const sid = req.salon.id;
    if (kind === 'gallery' && db.prepare("SELECT COUNT(*) AS n FROM salon_photos WHERE salon_id = ? AND kind = 'gallery'").get(sid).n >= MAX_GALLERY)
      return res.status(400).json({ error: 'You can have up to four gallery photos. Remove one first.' });
    const id = db.transaction(() => {
      if (kind === 'cover') db.prepare("DELETE FROM salon_photos WHERE salon_id = ? AND kind = 'cover'").run(sid);
      return db.prepare('INSERT INTO salon_photos (salon_id, kind, mime, data) VALUES (?,?,?,?)').run(sid, kind, img.mime, img.bytes).lastInsertRowid;
    })();
    res.json({ id, url: urlFor(req.salon, id) });
  });
  router.delete('/photos/:id', (req, res) => {
    const gone = db.prepare('DELETE FROM salon_photos WHERE id = ? AND salon_id = ?').run(Number(req.params.id), req.salon.id).changes;
    if (!gone) return res.status(404).json({ error: 'Photo not found.' });
    res.json({ ok: true });
  });
}

function publicRoute(app) {
  app.get('/api/public/:slug/photos/:id', (req, res) => {
    const p = db.prepare(`SELECT p.mime, p.data FROM salon_photos p JOIN salons s ON s.id = p.salon_id
      WHERE p.id = ? AND s.slug = ? AND s.suspended_at IS NULL`).get(Number(req.params.id), String(req.params.slug));
    if (!p) return res.status(404).json({ error: 'Photo not found.' });
    // Replaces the no-store set for /api/. A new upload gets a new id, so a cached copy is never stale.
    res.set({ 'Cache-Control': 'public, max-age=86400', 'Content-Type': p.mime }).send(p.data);
  });
}

module.exports = { photosFor, adminRoutes, publicRoute };
