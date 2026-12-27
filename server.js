import { createServer } from 'node:http';
import { readFile, writeFile, rename, mkdir } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { extname, join, normalize, sep, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { run, isAction, AppError } from './public/core.js';
import { seed } from './public/seed.js';

const root = join(dirname(fileURLToPath(import.meta.url)), 'public');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
const hash = (pw, salt) => scryptSync(pw, salt, 32);

export function createApp({ dataFile = null, password, now = () => Date.now() } = {}) {
  let state = dataFile && existsSync(dataFile) ? JSON.parse(readFileSync(dataFile, 'utf8')) : seed(randomBytes(32).toString('hex'), now());
  const salt = randomBytes(16), expected = hash(password, salt);
  const logins = new Map(), failures = new Map();
  let saving = Promise.resolve();
  const save = () => dataFile && (saving = saving.then(async () => {
    await mkdir(dirname(dataFile), { recursive: true });
    await writeFile(dataFile + '.tmp', JSON.stringify(state)); await rename(dataFile + '.tmp', dataFile);
  }).catch(e => console.error('save failed:', e.message)));

  return createServer(async (req, res) => {
    const send = (code, body, headers = {}) => {
      res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY',
        'content-security-policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; frame-ancestors 'none'", ...headers });
      res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
    };
    try {
      const url = new URL(req.url, 'http://x');
      if (!url.pathname.startsWith('/api/')) {
        const file = normalize(join(root, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname)));
        if (!file.startsWith(root + sep)) return send(404, { error: 'not_found' });
        try { return send(200, await readFile(file), { 'content-type': (types[extname(file)] || 'application/octet-stream') + '; charset=utf-8' }); }
        catch { return send(404, { error: 'not_found' }); }
      }
      // JSON-only POSTs plus SameSite=Strict cookies block cross-site requests.
      if (req.method !== 'POST' || !String(req.headers['content-type']).startsWith('application/json')) return send(405, { error: 'bad_input' });
      let raw = ''; for await (const chunk of req) { raw += chunk; if (raw.length > 200_000) return send(413, { error: 'bad_input' }); }
      const body = JSON.parse(raw || '{}');
      const sid = /(?:^|; )sid=([a-f0-9]+)/.exec(req.headers.cookie || '')?.[1];
      if (url.pathname === '/api/login') {
        const key = `${req.socket.remoteAddress}|${body.user}`, f = failures.get(key);
        if (f && f.n >= 5 && now() - f.at < 15 * 60_000) return send(429, { error: 'too_many' });
        const ok = timingSafeEqual(hash(String(body.password ?? ''), salt), expected) && state.users.some(u => u.id === body.user);
        if (!ok) { failures.set(key, { n: (f && now() - f.at < 15 * 60_000 ? f.n : 0) + 1, at: now() }); return send(401, { error: 'login' }); }
        failures.delete(key);
        const token = randomBytes(24).toString('hex'); logins.set(token, { user: body.user, until: now() + 8 * 3600_000 });
        return send(200, { ok: true }, { 'set-cookie': `sid=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800` });
      }
      if (url.pathname === '/api/logout') { logins.delete(sid); return send(200, { ok: true }, { 'set-cookie': 'sid=; Max-Age=0; Path=/' }); }
      const login = logins.get(sid);
      if (!login || login.until < now()) return send(401, { error: 'auth' });
      const result = run(state, login.user, String(body.name), body.args || {}, now());
      if (isAction(body.name)) save();
      send(200, { result });
    } catch (e) {
      if (e instanceof AppError) return send(e.code === 'forbidden' ? 403 : 400, { error: e.code });
      console.error(e); send(400, { error: 'bad_input' });
    }
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  // Demo only: one shared password for all fictional accounts, printed at start unless DEMO_PASSWORD is set.
  const password = process.env.DEMO_PASSWORD || randomBytes(6).toString('base64url');
  const port = Number(process.env.PORT) || 3000, host = process.env.HOST || '127.0.0.1';
  createApp({ dataFile: join(root, '..', 'data', 'demo.json'), password }).listen(port, host, () =>
    console.log(`http://${host}:${port}\nAccounts: ta1 (TA), dr1 (doctor), 220001 ... 220024 (students)\nDemo password: ${process.env.DEMO_PASSWORD ? '(from DEMO_PASSWORD)' : password}`));
}
