// Runs the real server against a throwaway database. Never touches salonbook.db.
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const net = require('net');

const freePort = () => new Promise((ok) => {
  const s = net.createServer().listen(0, () => { const { port } = s.address(); s.close(() => ok(port)); });
});

async function startApp() {
  const port = await freePort();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'salonbook-test-'));
  const dbPath = path.join(dir, 'test.db');
  const base = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..'),
    env: {
      PATH: process.env.PATH, PORT: String(port), DB_PATH: dbPath, BASE_URL: base,
      SESSION_SECRET: 'test-session-secret', DATA_KEY: 'ab'.repeat(32), SMTP_HOST: '', REGISTRATION_CODE: '',
    },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  await new Promise((ok, no) => {
    child.stdout.on('data', (d) => { if (String(d).includes('running at')) ok(); });
    child.on('exit', (c) => no(new Error(`server exited ${c}`)));
  });

  let n = 0;
  async function newSalon() {
    let cookie = '';
    const api = async (method, url, body) => {
      const r = await fetch(base + url, {
        method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), cookie },
        body: body ? JSON.stringify(body) : undefined,
      });
      const set = r.headers.get('set-cookie');
      if (set) cookie = set.split(';')[0];
      return { status: r.status, headers: r.headers, body: await r.json().catch(() => null) };
    };
    n += 1;
    const r = await api('POST', '/api/auth/register', { salonName: `Test Salon ${n}`, name: 'Owner', email: `o${n}@example.test`, password: 'password123' });
    if (r.status !== 200) throw new Error(`register failed: ${r.status}`);
    return { slug: r.body.slug, api };
  }

  const stop = () => new Promise((ok) => {
    child.on('exit', () => { fs.rmSync(dir, { recursive: true, force: true }); ok(); });
    child.kill();
  });
  return { base, dbPath, newSalon, stop };
}
module.exports = { startApp };
