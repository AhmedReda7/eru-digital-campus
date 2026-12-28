import { boot } from './app.js';
async function post(path, body = {}) {
  const r = await fetch('/api/' + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const data = await r.json();
  if (!r.ok) throw Object.assign(new Error(data.error), { code: data.error });
  return data;
}
boot({
  status: () => post('status'), places: () => post('places').then(d => d.result), setup: v => post('setup', v), login: v => post('login', v), activate: v => post('activate', v), logout: () => post('logout'),
  password: v => post('password', v), join: v => post('join', v), taSignup: v => post('ta-signup', v), upload: v => post('upload', v).then(d => d.result), file: id => post('file', { id }).then(d => d.result), codes: ids => post('codes', { ids }).then(d => d.result), call: (name, args) => post('rpc', { name, args }).then(d => d.result),
});
