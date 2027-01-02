// The code of a student for one course: with everyone else's in one PDF, to be printed or sent to the group, or as a picture of its own.
import { S, t, h, esc, icon, nameHead, sheet, call, qrCode, qrSvg, colorOf, QUIET } from './ui.js';
import { NAME, digits } from './core.js';
import { onApple } from './util.js';
import { codesPdf, cardsOn, MOST_CARDS } from './pdf.js';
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
async function everyone(c, tell) {   // gives what makes the file, with so many codes to a page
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
  return per => new File([codesPdf({ university: NAME, course: r.name, code: r.code, date: today(), list, per })], fileName(`${r.name} - QR - ${per} per page`, 'pdf'), { type: PDF });
}
// A page as it will be, in small.
function page(per) {
  const { across, side, wide, tall, drop } = cardsOn(per, 541, 728), k = 30 / 595;
  return `<svg class="page-pic" viewBox="0 0 30 42.4" aria-hidden="true"><rect x=".5" y=".5" width="29" height="41.4" rx="2" fill="none" stroke="currentColor"/>${Array.from({ length: per }, (_, i) => {
    const line = Math.floor(i / across), short = across - Math.min(across, per - line * across), x = (27 + wide * (i % across + short / 2) + (wide - side) / 2) * k, y = (76 + tall * line + drop) * k, w = side * k;
    return `<path fill="currentColor" d="M${x} ${y}h${w}v${w}h-${w}zM${x + w * .15} ${y + w * 1.1}h${w * .7}v${w * .1}h-${w * .7}z"/>`;
  }).join('')}</svg>`;
}
// `ready`: it opens by itself, because the names have just gone in. The file is made while the sheet comes up: a phone opens its own menu only right after a tap.
export function codesSheet(c, { ready = false } = {}) {
  let per = 1, part = 1, saved = false, shut = false;
  const says = () => part < 1 ? h('codes_making', { n: Math.round(part * 100) }) : '';
  const make = () => everyone(c, now => { part = now; s.$('.making').innerHTML = says(); return !shut; });
  let making = make();
  const made = async () => { const asked = per, file = await making; if (!file) making = make(); return file && file(asked); };   // the line was lost: the next tap asks again
  const count = c.students?.length;
  const looks = () => per ? `${page(per)}<b>${count ? h('codes_pages', { n: Math.ceil(count / per) }) : ''}</b>` : `<b class="bad">${h('codes_range', { n: MOST_CARDS })}</b>`;
  const settle = () => {
    s.$('.per-page').innerHTML = looks();
    s.$('[data-do=codes_less]').disabled = per === 1; s.$('[data-do=codes_more]').disabled = per === MOST_CARDS;
    for (const b of s.$$('[data-do=codes_save], [data-do=codes_send]')) b.disabled = !per;
  };
  const step = by => () => { per = Math.min(MOST_CARDS, Math.max(1, per + by)); s.$('[name=per]').value = per; settle(); };
  const view = () => `<h2>${h(ready ? 'codes_ready' : 'codes_title')}</h2>
    <p class="say-big">${h('codes_send')}</p><p class="note center">${h('code_both')}</p>
    <p class="ask">${h('codes_per')}</p>
    <div class="stepper how-many" dir="ltr"><button data-do="codes_less" aria-label="${h('less')}">${icon('minus')}</button><textarea name="per" data-tip="codes_per" inputmode="numeric" enterkeyhint="done" dir="ltr" maxlength="2" aria-label="${h('codes_per')}" ${QUIET}>${per || ''}</textarea><button data-do="codes_more" aria-label="${h('more')}">${icon('plus')}</button></div>
    <div class="per-page" aria-live="polite">${looks()}</div>
    <p class="note center">${h('codes_fewer')}</p><p class="note center">${h('codes_more_of')}</p>
    <p class="hint center making">${says()}</p>
    <button class="wide primary" data-do="codes_save">${icon('download')}${h('codes_save')}</button>
    ${canShare(PDF) ? `<button class="wide soft" data-do="codes_send">${icon('share')}${h('pdf_share')}</button>` : ''}
    ${c.groupLink ? `<a class="wa wide ${saved ? 'next-step' : ''}" href="${esc(c.groupLink)}" target="_blank" rel="noopener">${icon('people')}<span>${h('pdf_group')}</span></a>` : ''}
    <button class="wide soft" data-close>${h(ready ? 'later' : 'done')}</button>`;
  const save = async file => { if (await saveFile(file.name, file)) { saved = true; s.set(view()); settle(); } };
  const busy = async (b, job) => { b.disabled = true; try { const file = await made(); if (file) await job(file); } finally { b.disabled = !per; } };
  const s = sheet(view(), {
    codes_less: step(-1), codes_more: step(1),
    input: box => { if (box.name !== 'per') return; const v = digits(box.value).trim(); per = /^\d+$/.test(v) && v >= 1 && v <= MOST_CARDS ? Number(v) : 0; settle(); },
    codes_save: b => busy(b, save),
    codes_send: b => busy(b, async file => { try { await navigator.share({ files: [file] }); } catch (e) { if (e?.name !== 'AbortError') await save(file); } }),
  }, { onClose: () => { shut = true; } });
  settle();
}
