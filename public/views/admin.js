// The admin's only page: whether new accounts wait for a yes at all, the ones that do, with a yes or a no for each, and everyone who is in.
// Above them, while there are any, stand the people who forgot their password and wait for a code.
import { S, on, tell, t, h, esc, icon, bdi, nameHead, avatar, topbar, call, pick, confirmSheet, copyText, toast, empty, row, searchBox, named, isolate, listed, still, locale, restart, $, $$ } from '../ui.js';
import { STUDENTS, TITLES, kindOf, calledBy } from '../core.js';
import { spokenTo } from '../i18n.js';
import { wayTo, discordSheet } from '../contact.js';
import { signOut } from './account.js';

const LOOK = 15_000;   // how often new requests are looked for while the page is on screen
const ROLES = { student: { name: 'students', icon: 'cap', all: 'all_students_ask' }, ta: { name: 'assistants', icon: 'board', all: 'all_assistants_ask' } };
const pause = ms => new Promise(done => setTimeout(done, ms));
let box = STUDENTS ? 'student' : 'ta', asks = [];
const leaving = new Set();   // answered, and still on their way out
const within = role => asks.filter(a => a.role === role);
// The students' box is there once they can sign up, or while one of them waits.
const boxesShown = () => Object.entries(ROLES).filter(([role]) => role === 'ta' || STUDENTS || within(role).length);

// What the other accounts and the courses' lists say about an ID.
function hint(a) {
  if (a.clash) return `<span class="chip ${a.clash === 'used' ? 'red' : 'amber'}">${h(a.clash === 'used' ? 'id_in_use' : 'same_id')}</span>`;
  return a.listed ? `<span class="chip ${a.same ? 'green' : 'amber'}">${a.same ? `${icon('check')}${h('on_list')}` : h('listed_as', { name: a.listed })}</span>` : '';
}
const card = (a, i = 0) => `<article class="applicant" data-tip="ask_card" data-id="${a.id}" style="--i:${Math.min(i, 8)}">
    <div class="who-head">${avatar(a.name)}<div class="grow">${nameHead(calledBy(a))}<p class="id"><bdi dir="ltr">${esc(a.number || a.email)}</bdi></p><div class="says-hint">${hint(a)}</div></div></div>
    <div class="two"><button class="wide soft red" data-do="refuse">${h('refuse')}</button><button class="wide yes" data-do="approve" ${a.clash === 'used' ? 'disabled' : ''}>${icon('check')}${h('approve')}</button></div>
    <div class="seal" aria-hidden="true"><svg viewBox="0 0 52 52"><path class="tick" d="M12 27l10 10 19-22"/><path class="cross" d="M14 14l24 24M38 14L14 38"/></svg></div></article>`;
const nobody = () => empty('checks', t('none_asking'));

/* ---------- assistants who were let in ---------- */
let staff = [], look = '';
const titleOf = (x, title = x.title) => t(`title_${title || 'dr'}`, {}, spokenTo(x, S.lang));
const staffRows = () => staff.map((x, i) => row({ lead: avatar(x.name), title: named(calledBy(x)), sub: `${x.doctor ? `<button class="title-pick" data-do="title" data-id="${x.id}">${esc(titleOf(x))}${icon('down')}</button>${bdi(x.email)}` : bdi(x.number)}${x.stopped ? ` · <span class="red-word">${h('stopped')}</span>` : ''}`, tag: 'div', i: Math.min(i, 8),
  attrs: `data-hay="${esc(`${x.name} ${x.number} ${x.email}`.toLowerCase())}"`, end: `${x.stopped ? `<button class="pill red-word" data-do="delete_account" data-id="${x.id}">${h('delete_account')}</button>` : ''}<button class="pill ${x.stopped ? '' : 'red-word'}" data-do="${x.stopped ? 'open_account' : 'stop_account'}" data-id="${x.id}">${h(x.stopped ? 'open_account' : 'stop_account')}</button>` })).join('');
const showStaff = () => {
  const el = $('.staff'); if (!el) return;
  el.hidden = !staff.length; el.querySelector('.list').innerHTML = staffRows(); el.querySelector('.search').hidden = staff.length < 9; sift();
};
const sift = () => { for (const el of $$('.staff [data-hay]')) el.hidden = !!look && !el.dataset.hay.includes(look); };
async function setStopped(b, stop) {
  const x = staff.find(y => y.id === b.dataset.id);
  if (stop && !await confirmSheet(t('stop_ask', { name: calledBy(x) }), t('stop_account'), true)) return;
  if (await call('setStopped', { user: x.id, stop })) { x.stopped = stop; showStaff(); }
}

// What the site calls a doctor: one, a professor, or by the office they hold in the faculty.
async function setTitle(b) {
  const x = staff.find(y => y.id === b.dataset.id), title = await pick(t('title_ask', { name: calledBy(x) }), ['', ...TITLES].map(k => [k, titleOf(x, k)]), x.title);
  if (title !== undefined && title !== x.title && await call('setTitle', { user: x.id, title })) { x.title = title; showStaff(); }
}
// What goes with the account is asked for again at the moment of the question.
async function deleteTa(b) {
  staff = await call('staff') || staff;
  const x = staff.find(y => y.id === b.dataset.id && y.stopped);
  if (!x) return showStaff();
  const ask = [t('delete_ask', { name: calledBy(x) }), x.alone.length ? t('delete_courses', { names: listed(x.alone.map(isolate)) }) : ''].filter(Boolean).join(' ');
  if (!await confirmSheet(ask, t('delete_account'), true)) return;
  if (await call('deleteTa', { user: x.id })) { staff = staff.filter(y => y.id !== x.id); showStaff(); toast(t('account_deleted')); }
}

/* ---------- forgotten passwords ---------- */
let forgot = [];
const codes = new Map();   // codes made on this page: each is shown here only, until the admin is done with it
// The code goes out only by what the account itself gives, which whoever asked cannot change: the ways to be reached, and the email they sign in with, which everyone has.
function resetCard(r) {
  const code = codes.get(r.id), ways = [...Object.entries(r.contacts), ...(r.contacts.mail === r.email ? [] : [['mail', r.email, 'way_own_mail']])], message = t('reset_message', { code, link: S.api.preview ? '' : `${location.origin}/#/forgot/code` }, spokenTo(r, S.lang)).trim();   // it is read by the owner of the account
  return `<article class="applicant" data-tip="reset_card" data-id="${r.id}">
    <div class="who-head">${avatar(r.name)}<div class="grow">${nameHead(calledBy(r))}<p class="id"><bdi dir="ltr">${esc(r.number || r.email)}</bdi></p><div class="says-hint"><span class="chip">${h(kindOf(r))}</span></div></div></div>
    ${code ? `<button class="code-chip" data-do="copy_code" dir="ltr">${code}${icon('copy')}</button><p class="hint center">${h('reset_to_owner')}</p>
      ${ways.map(([k, to, as], i) => wayTo(k, to, r.name, { say: message, big: 'send_code_on', as, first: !i })).join('')}
      <button class="wide soft" data-do="code_done">${h('done')}</button>`
    : `<div class="two"><button class="wide soft" data-do="drop_reset">${h('ignore')}</button><button class="wide primary" data-do="give_code">${h(r.given ? 'another_code' : 'make_code')}</button></div>`}</article>`;
}
const resets = () => forgot.length ? `<h2 class="section">${h('forgot_box')}</h2>${forgot.map(resetCard).join('')}` : '';
const showResets = () => { const el = $('.resets'); if (el) el.innerHTML = resets(); };

export async function approvals() {
  asks = (await call('accounts') || asks).filter(a => !leaving.has(a.id));
  [forgot, staff] = [await call('resets') || [], await call('staff') || []]; look = '';
  const waiting = S.api.waiting?.();   // in the preview: whoever came here from their own waiting account
  if (waiting && within(waiting.role).length) box = waiting.role;
  else if (!within(box).length && asks.length) box = asks[0].role;   // open on the box that has someone in it
  const find = el => asks.find(a => a.id === el.closest('.applicant').dataset.id);
  const when = at => new Intl.DateTimeFormat(locale(), { dateStyle: 'medium', timeStyle: 'short' }).format(at);

  // Turning it off lets anyone in who has the link, so that is asked about first. Those who are waiting already still get their answer here.
  on.gate = async () => {
    const was = S.me.gate;
    if (was && !await confirmSheet(t('gate_ask'), t('gate_yes'), true)) return;
    if (await call('setGate', { on: !was })) { S.me = await call('me') || S.me; S.render(); }
  };
  on.stop_account = b => setStopped(b, true);
  on.open_account = b => setStopped(b, false);
  on.delete_account = deleteTa;
  on.title = setTitle;
  on.find = el => { look = el.value.trim().toLowerCase(); sift(); };
  on.logout = () => signOut();
  on.back_to_account = async () => { await S.api.turn(); restart(); };
  on.box = b => {
    if (b.dataset.v === box) return;
    box = b.dataset.v;
    for (const x of $$('.box')) { x.classList.toggle('on', x === b); x.setAttribute('aria-selected', x === b); }
    $('.asks').innerHTML = within(box).map(card).join('');
    $('.asks').className = `asks from-${box}`;
    settle();
  };
  const asker = el => forgot.find(r => r.id === el.closest('.applicant').dataset.id);
  on.give_code = async b => { const r = asker(b), made = await call('giveCode', { user: r.id }); if (made) { codes.set(r.id, made.code); r.given = true; showResets(); } };
  on.copy_code = b => copyText(codes.get(asker(b).id));
  on.discord = discordSheet;
  on.code_done = b => { codes.delete(asker(b).id); showResets(); };
  on.drop_reset = async b => { const r = asker(b); if (await call('dropReset', { user: r.id })) { forgot = forgot.filter(x => x !== r); showResets(); } };
  tell.reset_card = el => { const r = asker(el); return r && { title: calledBy(r), text: [r.number, r.email, ...Object.values(r.contacts)].filter(Boolean), list: [[t('asked_at'), when(r.at)]] }; };
  tell.ask_card = el => { const a = find(el); return a && { title: calledBy(a), text: [a.number, a.email].filter(Boolean), list: [[t('signed_up'), when(a.at)]], copy: [...(a.number ? [[t('copy_id'), a.number]] : []), [t('copy_name'), a.name]] }; };
  on.approve = b => answer([b.closest('.applicant')], true, b);
  on.refuse = async b => { const a = find(b); if (a && await confirmSheet(t('refuse_ask', { name: calledBy(a) }), t('refuse'), true) && b.isConnected) answer([b.closest('.applicant')], false, b); };
  on.all = async () => {
    // An approved student sees the marks of their ID at once. So two with one ID, and a name unlike the one on the list, are left for a closer look.
    const sure = within(box).filter(a => !a.clash && (!a.listed || a.same)), left = within(box).length - sure.length;
    if (sure.length && !await confirmSheet(t(ROLES[box].all, { n: sure.length }), t('approve_all'))) return;
    const ids = new Set(sure.map(a => a.id));
    if (left) toast(t('left_to_check', { n: left }));
    answer($$('.asks .applicant').filter(el => ids.has(el.dataset.id)), true);
  };
  on.after = () => { showStaff(); S.timers.push(setInterval(() => { if (!document.hidden) refresh(); }, LOOK)); };

  return `${topbar(h('approvals'), { actions: `<button class="pill" data-do="logout">${icon('exit')}${h('logout')}</button>` })}
    <div class="resets">${resets()}</div>
    ${row({ ic: 'lock', title: h('gate'), sub: h(S.me.gate ? 'gate_on' : 'gate_off'), end: `<span class="switch ${S.me.gate ? 'on' : ''}"><i></i></span>`, attrs: `data-do="gate" data-tip="${S.me.gate ? 'gate_on' : 'gate_off'}" role="switch" aria-checked="${!!S.me.gate}"` })}
    <div class="waiting" ${S.me.gate || asks.length ? '' : 'hidden'}>
    <div class="boxes ${boxesShown().length > 1 ? '' : 'one'}" role="tablist">${boxesShown().map(([role, r]) => `<button class="box ${role === box ? 'on' : ''}" role="tab" aria-selected="${role === box}" data-do="box" data-tip="box_${role}" data-v="${role}"><b>${within(role).length}</b>${icon(r.icon)}<span>${h(r.name)}</span></button>`).join('')}</div>
    <div class="fold ${within(box).length > 1 ? '' : 'shut'}"><div><button class="wide primary" data-do="all" data-tip="approve_all">${icon('checks')}${h('approve_all')}</button></div></div>
    <div class="asks" role="tabpanel">${within(box).map(card).join('') || nobody()}</div></div>
    <div class="staff" ${staff.length ? '' : 'hidden'}><h2 class="section">${h('on_site_tas')}</h2>${searchBox()}<div class="list"></div></div>
    ${waiting ? `<button class="link" data-do="back_to_account">${h('back_to_account', { name: waiting.name })}</button>` : ''}`;
}

// The answer spreads over a card from the button that was pressed, and the card leaves. Many go one after another.
async function answer(els, approve, from) {
  if (!els.length) return;
  const ids = els.map(el => el.dataset.id), before = asks;
  ids.forEach(id => leaving.add(id));
  asks = asks.filter(a => !leaving.has(a.id));
  counts();
  navigator.vibrate?.(30);
  const sent = call('decide', { ids, approve });
  await Promise.all(els.map((el, i) => sendOff(el, approve, from, i)));
  settle();
  const done = await sent;
  ids.forEach(id => leaving.delete(id));
  if (!done) asks = [...before.filter(a => ids.includes(a.id)), ...asks];
  if (!done || done.left.length) S.render(); else refresh();   // whoever was not answered comes back
}
async function sendOff(el, approve, from, i) {
  const r = el.getBoundingClientRect(), b = (from || el.querySelector('[data-do=approve]')).getBoundingClientRect(), seen = r.top < innerHeight && r.bottom > 0;
  if (still() || !seen) return el.remove();
  await pause(Math.min(i, 8) * 90);
  el.style.setProperty('--x', `${b.left + b.width / 2 - r.left}px`); el.style.setProperty('--y', `${b.top + b.height / 2 - r.top}px`);
  el.classList.add(approve ? 'yes' : 'no');
  await pause(560);
  const side = (document.documentElement.dir === 'rtl' ? -1 : 1) * (approve ? 1 : -1), off = `translateX(${side * 80}%) rotate(${side * 6}deg)`, room = { height: `${r.height}px`, marginBottom: '12px', paddingBlock: '14px' };
  await el.animate([{ ...room, opacity: 1, transform: 'none' }, { ...room, opacity: 0, transform: off, offset: .55 }, { height: 0, marginBottom: 0, paddingBlock: 0, opacity: 0, transform: off }], { duration: 420, easing: 'cubic-bezier(.4, 0, .2, 1)', fill: 'forwards' }).finished;
  el.remove();
}

function counts() {
  for (const el of $$('.box')) {
    const b = el.querySelector('b'), n = String(within(el.dataset.v).length);
    if (b.textContent === n) continue;
    b.textContent = n;
    if (!still()) b.animate([{ transform: 'scale(1.45)' }, { transform: 'none' }], { duration: 380, easing: 'cubic-bezier(.34, 1.56, .64, 1)' });
  }
}
// What the page shows once every card is where it belongs.
function settle() {
  if (!$('.asks')) return;
  $('.waiting').hidden = !S.me.gate && !asks.length && !leaving.size;
  if (!$('.asks').children.length) $('.asks').innerHTML = nobody();
  $('.fold').classList.toggle('shut', within(box).length < 2);
  counts();
}
// Whoever asked since comes in where the list has them, a doctor before the assistants; whoever was answered on another device goes. Cards on their way out are left alone.
async function refresh() {
  if (!$('.asks')) return;
  let list, asked, on_site;
  try { [list, asked, on_site] = await Promise.all([S.api.call('accounts'), S.api.call('resets'), S.api.call('staff')]); } catch (e) { if (e.code === 'auth') { S.me = null; restart(); } return; }
  if (String(asked.map(r => r.id)) !== String(forgot.map(r => r.id))) { forgot = asked; showResets(); }
  if (JSON.stringify(on_site) !== JSON.stringify(staff)) { staff = on_site; showStaff(); }
  const holder = $('.asks');
  if (!holder) return;
  asks = list.filter(a => !leaving.has(a.id));
  const shown = new Map($$('.asks .applicant').map(el => [el.dataset.id, el])), wanted = within(box);
  for (const [id, el] of shown) if (!leaving.has(id) && !wanted.some(a => a.id === id)) el.remove();
  if (wanted.length) holder.querySelector('.empty')?.remove();
  let next = null;   // from the last to the first, so that each is put before the one it stands before
  for (const a of [...wanted].reverse()) {
    const el = shown.get(a.id);
    if (el) { el.querySelector('.says-hint').innerHTML = hint(a); el.querySelector('[data-do=approve]').disabled = a.clash === 'used'; next = el; continue; }
    if (next) next.insertAdjacentHTML('beforebegin', card(a)); else holder.insertAdjacentHTML('beforeend', card(a));
    next = next ? next.previousElementSibling : holder.lastElementChild;
  }
  settle();
}
