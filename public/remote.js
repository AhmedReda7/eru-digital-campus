import { boot } from './app.js';
async function post(url, body) {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const data = await r.json();
  if (!r.ok) throw Object.assign(new Error(data.error), { code: data.error });
  return data;
}
boot({ login: (user, password) => post('/api/login', { user, password }), logout: () => post('/api/logout', {}), call: (name, args) => post('/api/rpc', { name, args }).then(d => d.result) });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
