// What a student sees: their own code, and their own grades, with a cheer for the good ones.
import { S, on, tell, tip, t, h, esc, icon, bdi, nameHead, named, isolate, listed, call, topbar, empty, courseTile, colorOf, qrSvg, celebrate, store } from '../ui.js';
import { WEEKS, MIDTERM } from '../core.js';
import { eng, praise } from '../util.js';
import { reachable, discordSheet } from '../contact.js';
import { saveCode } from '../codes.js';
import { timesCards } from './times.js';

export async function qr() {
  on.save_qr = () => saveCode({ token: S.me.qr, id: S.me.studentId, name: S.me.name });
  return `${topbar(h('my_qr'))}
    <div class="split even"><div>
    <div class="qr-card ${colorOf(S.me.name)}"><div class="qr-frame" role="img" aria-label="${h('my_qr')}">${qrSvg(S.me.qr)}</div>
      ${nameHead(S.me.name)}<p dir="ltr">${esc(S.me.studentId)}</p></div></div><div>
    <p class="hint center">${h('qr_hint')}</p>
    <p class="note warn center">${h('qr_warn')}</p>
    <button class="wide primary" data-do="save_qr">${icon('download')}${h('save_qr')}</button>
    <p class="hint center">${h('save_qr_hint')}</p></div></div>`;
}

// The course's group, and every assistant with the ways they gave.
const contact = c => {
  const people = reachable(c.tas), group = c.groupLink ? `<a class="wa" href="${esc(c.groupLink)}" target="_blank" rel="noopener">${icon('chat')}<span>${h('course_group')}</span></a>` : '';
  return group || people ? `<div class="contacts">${group}${people}</div>` : '';
};

/* ---------- a cheer ---------- */
const CHEERS = 10, KEPT = 'eru-cheered';   // how many there are, and the full marks already celebrated on this device
let cheer = {};   // the one that stands: the same while a course is open, and another the next time
function cheerFor(course) {
  if (cheer.course !== course) { let n; do n = 1 + Math.floor(Math.random() * CHEERS); while (n === cheer.n); cheer = { course, n }; }
  return t(`cheer_${cheer.n}`);
}
// Coming back to the list, the next course opened gets a new one.
export const nextCheer = () => { cheer = { n: cheer.n }; };
// A full mark that is seen for the first time bursts, once.
function burst(items, words) {
  let seen = [];
  try { seen = JSON.parse(store.get(KEPT)) || []; } catch {}
  const fresh = items.map(x => `${S.me.id}:${x.id}`).filter(k => !seen.includes(k));
  if (!fresh.length) return;
  store.set(KEPT, JSON.stringify([...seen, ...fresh].slice(-300)));
  celebrate(words);
}

export async function studentCourse(id) {
  const c = await call('course', { course: id }); if (!c) return '';
  on.discord = discordSheet;
  const silent = c.tas.filter(x => !Object.keys(x.contacts).length);   // the others stand below, each with their ways
  const { full, great } = praise(c.items), words = full.length || great ? cheerFor(id) : '';
  const cheered = words && `<div class="cheer" data-tip="cheer"><i>${icon('trophy', true)}</i><p><strong>${esc(words)}</strong><span>${full.length ? h('full_in', { names: listed(full.map(x => isolate(x.name))) }) : h('doing_great')}</span></p></div>`;
  on.after = () => burst(full, words);
  const head = `<section class="hero">${courseTile(c.name, 'xl', c.photo)}${silent.length ? `<p>${listed(silent.map(x => bdi(eng(x.name))))}</p>` : ''}</section>${cheered}${timesCards(c)}${contact(c)}`;
  const placeName = from => ({ bonus: t('place_bonus'), attendance: t('place_attendance') })[from] || c.items.find(i => i.id === from)?.name || '';
  tell.grade = el => { const x = c.items[el.dataset.n]; return { title: x.name, text: x.score === null ? '' : `${x.score}${x.max ? ` / ${x.max} · ${Math.round(100 * x.score / x.max)}%` : ''}`, note: x.score === null ? tip('no_score') : [x.plus && `${t('bonus')} +${x.plus}`, x.minus && `${t('minus')} −${x.minus}`].filter(Boolean) }; };
  tell.weekday = el => {
    const n = Number(el.dataset.n), w = c.weeks[n] || {}, title = t('week_n', { n });
    if (n === MIDTERM) return { title, note: tip('midterm_week') };
    return { title, text: [w.present && t('present'), w.bonus > 0 && `${t('bonus')} +${w.bonus}`, ...Object.entries(w.from || (w.minus > 0 ? { bonus: w.minus } : {})).map(([from, off]) => `${t('minus')} −${off} ${t('taken_from', { name: placeName(from) })}`)], note: w.present ? '' : tip('absent') };
  };
  const grades = c.items.length ? `<ul class="grades">${c.items.map((x, i) => {
    const done = x.score !== null, pct = done && x.max ? Math.round(100 * x.score / x.max) : done ? 100 : 0;
    return `<li class="grade ${done ? '' : 'pending'}" data-tip="grade" data-n="${i}" style="--i:${i};--p:${pct}"><span>${bdi(x.name)}${full.includes(x) ? `<em class="full">${icon('trophy', true)}${h('full_mark')}</em>` : ''}</span><b dir="ltr">${done ? x.score : '—'}${x.max ? `<small>/${x.max}</small>` : ''}${x.plus ? `<em class="up">+${x.plus}</em>` : ''}${x.minus ? `<em class="down">−${x.minus}</em>` : ''}</b></li>`;
  }).join('')}</ul>` : empty('chart', '', `<p>${h('no_grades_yet')}</p>`);
  const dots = Array.from({ length: WEEKS }, (_, i) => {
    const w = c.weeks[i + 1], mid = i + 1 === MIDTERM, minus = (w?.from ? (w.from.bonus || 0) + (w.from.attendance || 0) : w?.minus) || 0;   // one taken from a mark is written on that mark
    return `<li class="${mid ? 'mid' : w?.present ? 'on' : ''}" data-tip="weekday" data-n="${i + 1}" style="--i:${i}"><b>${i + 1}</b>${mid ? `<em>${h('midterm')}</em>` : ''}${w?.bonus ? `<em class="up">+${w.bonus}</em>` : ''}${minus ? `<em class="down">−${minus}</em>` : ''}</li>`;
  }).join('');
  return `${topbar(named(c.name), { back: '#/courses' })}<div class="split side"><div>${head}</div><div><h2 class="section first">${h('grades')}</h2>${grades}
    <h2 class="section">${h('attendance')}</h2>
    <div class="att-summary"><p data-tip="attended"><b>${c.attended}</b><span>${h('attended')}</span></p><p class="up" data-tip="bonus_sum"><b dir="ltr">+${c.bonus}</b><span>${h('bonus')}${c.items.some(x => x.plus) ? ` · ${h('bonus_left_n', { n: c.left })}` : ''}</span></p><p class="down" data-tip="minus_sum"><b dir="ltr">−${c.minus}</b><span>${h('minus')}</span></p></div>
    <ol class="weeks" aria-label="${h('attendance')}">${dots}</ol></div></div>`;
}
