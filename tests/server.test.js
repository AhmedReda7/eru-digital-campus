import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../server.js';

test('login, permissions, traversal and lockout', async t => {
  const password = 'test-only-' + Math.random().toString(36).slice(2);
  const server = createApp({ password }); await new Promise(r => server.listen(0, '127.0.0.1', r));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (path, body, cookie = '', type = 'application/json') => fetch(base + path, { method: 'POST', headers: { 'content-type': type, cookie }, body: JSON.stringify(body) });
  assert.equal((await post('/api/rpc', { name: 'me' })).status, 401);
  const ok = await post('/api/login', { user: '220001', password });
  const cookie = ok.headers.get('set-cookie').split(';')[0];
  assert.match(ok.headers.get('set-cookie'), /HttpOnly; SameSite=Strict/);
  assert.equal((await (await post('/api/rpc', { name: 'me' }, cookie)).json()).result.id, '220001');
  assert.equal((await post('/api/rpc', { name: 'gradebook', args: { course: 'c1' } }, cookie)).status, 403);
  assert.equal((await post('/api/rpc', { name: 'constructor' }, cookie)).status, 400);
  assert.equal((await post('/api/rpc', { name: 'me' }, cookie, 'text/plain')).status, 405);
  for (const p of ['/..%2fserver.js', '/%2e%2e/package.json', '/..%2f..%2fetc%2fpasswd']) assert.equal((await fetch(base + p)).status, 404, p);
  assert.equal((await fetch(base + '/')).status, 200);
  for (let i = 0; i < 5; i++) assert.equal((await post('/api/login', { user: 'ta1', password: 'wrong' })).status, 401);
  assert.equal((await post('/api/login', { user: 'ta1', password })).status, 429);
  await post('/api/logout', {}, cookie);
  assert.equal((await post('/api/rpc', { name: 'me' }, cookie)).status, 401);
});
