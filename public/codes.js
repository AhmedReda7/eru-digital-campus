// The code of a student for one course: with everyone else's in one PDF, to be printed or sent to the group, or as a picture of its own.
import { S, t, h, esc, icon, nameHead, sheet, call, qrCode, qrSvg, colorOf } from './ui.js';
import { NAME } from './core.js';
import { onApple } from './util.js';
import { codesPdf } from './pdf.js';
import { saveFile, fileName, canShare } from './files.js';

const PNG = 'image/png', PDF = 'application/pdf';

/* ---------- one of them ---------- */
// Black on white so that any camera reads it, with the name and ID to be checked against the face.
// It wears the university's white, blue and red, as the PDF does, whatever look the site has.
async function picture({ token, id, name, course = '' }) {
  const code = qrCode(token), n = code.getModuleCount(), cell = Math.floor(800 / n), side = cell * n, W = 1080, left = Math.floor((W - side) / 2), top = 210, H = top + side + (course ? 370 : 310);
  const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H }), g = canvas.getContext('2d'), font = (weight, size) => `${weight} ${size}px 'Reddit Sans', sans-serif`;
  await Promise.all([700, 600].map(weight => document.fonts.load(font(weight, 40), name))).catch(() => {});
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
  ['#cdd7e8', '#0a3fa8', '#d52b1e'].forEach((color, i) => { g.fillStyle = color; g.fillRect(0, i * 14, W, 14); });
  g.textAlign = 'center'; g.fillStyle = '#0a3fa8';
  g.font = font(700, 46); g.fillText(NAME, W / 2, 140);
  g.fillStyle = '#000';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (code.isDark(y, x)) g.fillRect(left + x * cell, top + y * cell, cell, cell);
  // A long name gets smaller before it gets cut off by the edge.
  const fitted = (words, weight, size) => { do g.font = font(weight, size -= 2); while (g.measureText(words).width > W - 120 && size > 24); };
  fitted(name, 700, 62); g.fillText(name, W / 2, top + side + 120);
  g.font = font(700, 52); g.letterSpacing = '5px';
  const wide = g.measureText(id).width + 90;
  g.fillStyle = '#0a3fa8'; g.beginPath(); g.roundRect(W / 2 - wide / 2, top + side + 152, wide, 84, 42); g.fill();
  g.fillStyle = '#fff'; g.fillText(id, W / 2, top + side + 212); g.letterSpacing = '0px';
  if (course) { g.fillStyle = '#555f7b'; fitted(course, 600, 42); g.fillText(course, W / 2, top + side + 306); }
  const blob = await new Promise(done => canvas.toBlob(done, PNG));
  return new File([blob], fileName(`QR ${id} ${name}`, 'png'), { type: PNG });
}
// An iPhone puts a picture in its gallery from its own menu, not from a download.
export async function saveCode(one) {
  const file = await picture(one);
  if (onApple() && !S.api.preview && canShare(PNG)) { try { return await navigator.share({ files: [file] }); } catch (e) { if (e?.name === 'AbortError') return; } }
  return saveFile(file.name, file);
}

// For one student of a course: on the screen, to be photographed from it, and as a picture to send.
export async function oneCode(c, p) {
  const r = await call('codes', { course: c.id, student: p.id }); if (!r) return;
  const one = { ...r.list[0], course: [r.code, r.name].filter(Boolean).join(' · ') };
  sheet(`<div class="qr-card ${colorOf(one.name)}"><div class="qr-frame" role="img" aria-label="${h('student_code')}">${qrSvg(one.token)}</div>${nameHead(one.name)}<p dir="ltr">${esc(one.id)}</p><p class="of-course" dir="ltr">${esc(one.course)}</p></div>
    <p class="hint center">${h('one_code_hint')}</p>
    <button class="wide primary" data-do="save_code">${icon('download')}${h('save_qr')}</button>
    <button class="wide soft" data-close>${h('done')}</button>`, { save_code: () => saveCode(one) });
}

/* ---------- all of them ---------- */
const today = () => new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', dateStyle: 'long' }).format(Date.now());
const dotsOf = token => { const q = qrCode(token), n = q.getModuleCount(); return Array.from({ length: n }, (_, y) => Array.from({ length: n }, (_, x) => q.isDark(y, x))); };
// Hundreds of codes take a phone some seconds. So they are made a few at a time, and the page answers in between. `tell` hears how far it is, and ends it by saying false.
async function everyone(c, tell) {
  const r = await call('codes', { course: c.id }); if (!r) return null;
  const list = [];
  let since = performance.now();
  for (const p of r.list) {
    list.push({ ...p, dots: dotsOf(p.token) });
    if (performance.now() - since < 40) continue;
    if (tell(list.length / r.list.length) === false) return null;
    await new Promise(go => setTimeout(go));
    since = performance.now();
  }
  tell(1);
  const bytes = codesPdf({ university: NAME, course: r.name, code: r.code, date: today(), list });
  return new File([bytes], fileName(`${r.name} - QR`, 'pdf'), { type: PDF });
}
// `ready`: it opens by itself, because the names have just gone in. The file is made while the sheet comes up: a phone opens its own menu only right after a tap.
export function codesSheet(c, { ready = false } = {}) {
  let part = 1, saved = false, shut = false;
  const says = () => part < 1 ? h('codes_making', { n: Math.round(part * 100) }) : '';
  const make = () => everyone(c, now => { part = now; s.$('.making').innerHTML = says(); return !shut; });
  let making = make();
  const made = async () => { const file = await making; if (!file) making = make(); return file; };   // the line was lost: the next tap asks again
  const view = () => `<i class="ring">${icon('qr')}</i><h2>${h(ready ? 'codes_ready' : 'codes_title')}</h2>
    <p class="say-big">${h('codes_send')}</p><p class="note center">${h('code_both')}</p><p class="hint center">${h('codes_text')}</p><p class="hint center making">${says()}</p>
    <button class="wide primary" data-do="codes_save">${icon('download')}${h('codes_save')}</button>
    ${canShare(PDF) ? `<button class="wide soft" data-do="codes_send">${icon('share')}${h('pdf_share')}</button>` : ''}
    ${c.groupLink ? `<a class="wa wide ${saved ? 'next-step' : ''}" href="${esc(c.groupLink)}" target="_blank" rel="noopener">${icon('people')}<span>${h('pdf_group')}</span></a>` : ''}
    <button class="wide soft" data-close>${h(ready ? 'later' : 'done')}</button>`;
  const save = async file => { if (await saveFile(file.name, file)) { saved = true; s.set(view()); } };
  const busy = async (b, job) => { b.disabled = true; try { const file = await made(); if (file) await job(file); } finally { b.disabled = false; } };
  const s = sheet(view(), {
    codes_save: b => busy(b, save),
    codes_send: b => busy(b, async file => { try { await navigator.share({ files: [file] }); } catch (e) { if (e?.name !== 'AbortError') await save(file); } }),
  }, { onClose: () => { shut = true; } });
}
