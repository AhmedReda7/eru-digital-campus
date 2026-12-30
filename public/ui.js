// Shared state and building blocks used by every page.
import { STRINGS } from './i18n.js';
import { esc, csv } from './util.js';
import { icon } from './icons.js';
export { esc, csv, icon };

export const store = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
export const S = { lang: store.get('lang') || 'ar', api: null, me: null, timers: [], camera: null, flash: null };
export const on = {};
export const app = document.getElementById('app');
export const $ = s => app.querySelector(s);
export const $$ = s => [...app.querySelectorAll(s)];

export const t = (k, v = {}) => (STRINGS[S.lang][k] ?? k).replace(/\{(\w+)\}/g, (_, n) => v[n] ?? '');
export const h = (k, v) => esc(t(k, v));
export const locale = () => ({ ar: 'ar-EG-u-nu-latn', en: 'en-GB', ru: 'ru-RU' }[S.lang]);
export const day = (ms, opt = { day: 'numeric', month: 'short' }) => new Date(ms).toLocaleDateString(locale(), opt);
export const stamp = ms => new Date(ms).toLocaleString(locale(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
export const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const weekdays = () => t('days').split(',');
export const go = hash => { if (location.hash === hash) S.render(); else location.hash = hash; };
// Back to the first screen with exactly one redraw: a second one would wipe what is being typed.
export const restart = () => go(location.hash.length > 2 ? '#/' : location.hash);
export const isStaff = () => S.me.role !== 'student';

export function toast(msg, bad) {
  const el = document.getElementById('toast');
  el.textContent = msg; el.className = bad ? 'bad show' : 'show';
  clearTimeout(el._t); el._t = setTimeout(() => el.className = '', 3500);
}
export const oops = e => toast(t('e_' + (e.code || 'network')), true);
export async function call(name, args) {
  try { return await S.api.call(name, args); }
  catch (e) { oops(e); if (e.code === 'auth') { S.me = null; go('#/'); } return null; }
}

export const card = (body, cls = '', id = '') => `<section class="card ${cls}"${id ? ` id="${id}"` : ''}>${body}</section>`;
export const title = (text, iconName) => `<h2>${iconName ? icon(iconName) : ''}<span>${text}</span></h2>`;
// A section that stays folded until it is needed.
export const fold = (key, label, iconName, body, open) => card(`<details data-fold="${key}" ${open || S.open?.has(key) ? 'open' : ''}><summary>${icon(iconName)}${label}</summary>${body}</details>`, 'fold noprint');
export const empty = (key = 'empty_list', name = 'spark') => `<div class="empty"><span>${icon(name)}</span><p>${h(key)}</p></div>`;
export const head = (text, sub = '', actions = '') => `<div class="page-head"><div><h1>${text}</h1>${sub ? `<p class="muted">${sub}</p>` : ''}</div>${actions ? `<div class="row noprint">${actions}</div>` : ''}</div>`;
export const field = (label, html) => `<label>${esc(label)}${html}</label>`;
export const input = (name, attrs = '', label = t(name)) => field(label, `<input name="${name}" ${attrs}>`);
export const select = (name, options, label = t(name), value) => field(label, `<select name="${name}">${options.map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(value) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`);
export const statusChip = s => `<span class="chip s-${s || 'none'}">${h(s || 'none')}</span>`;
export const ring = (pct, label) => `<div class="ring" style="--p:${pct ?? 0}" role="img" aria-label="${esc(label)} ${pct ?? '—'}%"><b>${pct === null || pct === undefined ? '—' : pct + '%'}</b></div>`;
export const bdi = v => `<bdi>${esc(v)}</bdi>`;

export function stopCamera() { S.camera?.getTracks().forEach(x => x.stop()); S.camera = null; }
export async function scanner(box, onToken) {
  if (S.camera) { stopCamera(); box.innerHTML = ''; return; }
  try { S.camera = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }); }
  catch { toast(t('no_camera'), true); return; }
  box.innerHTML = '<video playsinline muted></video>';
  const video = box.firstChild, canvas = document.createElement('canvas'), ctx = canvas.getContext('2d', { willReadFrequently: true });
  video.srcObject = S.camera; await video.play();
  let last = '', lastAt = 0;
  const loop = setInterval(async () => {
    if (!S.camera || !video.isConnected) return clearInterval(loop);
    if (!video.videoWidth) return;
    canvas.width = video.videoWidth; canvas.height = video.videoHeight; ctx.drawImage(video, 0, 0);
    const found = window.jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height);
    if (found?.data && (found.data !== last || Date.now() - lastAt > 4000)) { last = found.data; lastAt = Date.now(); navigator.vibrate?.(80); await onToken(found.data); }
  }, 250);
  S.timers.push(loop);
}
export const qrSvg = text => { const q = window.qrcode(0, 'M'); q.addData(text); q.make(); return q.createSvgTag({ cellSize: 4, margin: 8, scalable: true }); };

// In-page dialog: native prompt/confirm are blocked inside some embedded viewers.
export function ask(question, withText) {
  return new Promise(done => {
    const d = document.createElement('dialog');
    d.innerHTML = `<form method="dialog"><p>${esc(question)}</p>${withText ? `<textarea rows="3" maxlength="300" aria-label="${esc(question)}"></textarea>` : ''}<div class="row"><button class="primary" value="ok">✓</button><button value="no">✕</button></div></form>`;
    document.body.append(d); d.showModal();
    d.onclose = () => { const ok = d.returnValue === 'ok', v = d.querySelector('textarea')?.value; d.remove(); done(ok ? (withText ? v : true) : null); };
  });
}

/* ---------- files ---------- */
async function copyRows(rows) {
  const tsv = rows.map(r => r.map(v => v ?? '').join('\t')).join('\n');
  try { await navigator.clipboard.writeText(tsv); toast(t('copied')); }
  catch { const done = ask(t('copy_manual'), true), area = document.querySelector('dialog textarea'); area.removeAttribute('maxlength'); area.value = tsv; await done; }
}
function save(name, blob) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
// Inside embedded viewers downloads are blocked, so the table is copied instead.
export async function exportRows(name, rows, type = 'xlsx') {
  if (S.api.limited) return copyRows(rows);
  if (type === 'csv') return save(name + '.csv', new Blob([csv(rows)], { type: 'text/csv;charset=utf-8' }));
  save(name + '.xlsx', await window.XLSXLite.write(rows, S.lang === 'ar'));
}
export async function readRows(file) {
  if (/\.xlsx$/i.test(file.name)) return window.XLSXLite.read(file);
  const text = (await file.text()).replace(/^\uFEFF/, '');
  return text.split(/\r?\n/).filter(l => l.trim()).map(l => l.split(/[\t,;]/).map(v => v.trim().replace(/^"(.*)"$/, '$1')));
}
export const exportButtons = (act = 'xlsx') => S.api.limited ? `<button data-do="${act}">${icon('sheet')}${h('copy')}</button>` : `<button data-do="${act}">${icon('sheet')}Excel</button>`;
