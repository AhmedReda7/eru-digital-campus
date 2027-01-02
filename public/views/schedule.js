// The week's timetable, which is the home screen: on a phone days as tabs and periods as a list, and the whole week at once where there is room for it.
import { S, $, on, tell, tip, t, h, esc, icon, bdi, hail, myself, call, go, sheet, pick, pickTime, celebrate, topbar, line, empty, ring, avatar, courseTile, colorOf, row, tabbar, renderTab, dayName, toast, still, serious, roomy, ENGLISH_INPUT } from '../ui.js';
import { DAYS, DAY_TYPES, KINDS, CLASSES, WEEKS, MIDTERM, MAX_PLACES, defaultPeriods, minutesOf, held, inMidterms, allOff, hardWeek, kindOf } from '../core.js';
import { setNotify, ringing } from '../notify.js';
import { clock, placesOf, saveWeek } from '../timetable.js';
import { showQuote, quoteDue } from '../quote.js';
import { eng } from '../util.js';

const ICONS = { section: 'board', lecture: 'cap', office: 'office', quality: 'quality' };
// A day that holds nothing: its picture, its name on the choice, its title, and what it says to whoever it belongs to.
const AWAY = { off: { icon: 'cup', name: 'day_off', title: 'away_off', own: 'away_off_mine' }, research: { icon: 'book', name: 'day_research', title: 'away_research', own: 'away_research_mine' }, midterm: { icon: 'mark', name: 'midterm', title: 'away_midterm', own: 'midterm_mine', theirs: 'midterm_theirs' } };
const typeOf = (who, day) => inMidterms(who) ? 'midterm' : who.days?.[day] || '';
const today = () => { const d = new Date().getDay(); return DAYS.includes(d) ? d : DAYS[0]; };

/* ---------- boxes for where something is held ---------- */
const placeRow = ({ building, lab } = {}, more, room = 'lab') => `<div class="place-row">${line('building', t('building'), 'maxlength="40"', building)}${line('lab', t(room), 'maxlength="40"', lab)}${more ? `<button type="button" class="round" data-do="drop_place" aria-label="${h('delete')}">${icon('x')}</button>` : ''}</div>`;
// One place, or as many as an assistant may hold a section in at once. A student sits in one, and a lecture is in one.
export const placeBoxes = (places, many, room) => `<div data-places>${(places?.length ? places : [{}]).map((p, n) => placeRow(p, n > 0, room)).join('')}</div>${many ? `<button type="button" class="link add-place" data-do="add_place" ${(places?.length || 1) >= MAX_PLACES ? 'hidden' : ''}>${icon('plus')}${h('add_place')}</button>` : ''}`;
export const placesIn = form => [...form.querySelectorAll('.place-row')].map(r => Object.fromEntries(['building', 'lab'].map(k => [k, r.querySelector(`[name=${k}]`).value])));
const countPlaces = form => { const b = form.querySelector('.add-place'); if (b) b.hidden = form.querySelectorAll('.place-row').length >= MAX_PLACES; };
export const placeActs = {
  add_place: b => { const form = b.form; form.querySelector('[data-places]').insertAdjacentHTML('beforeend', placeRow({}, true)); countPlaces(form); [...form.querySelectorAll('.place-row')].at(-1).querySelector('textarea').focus(); },
  drop_place: b => { const form = b.form; b.closest('.place-row').remove(); countPlaces(form); },
};

// The picture of a course, which a timetable knows by its name.
const cover = name => S.me.covers?.[name.toLowerCase()];
// What stands at the start of a period: the course's picture or letters with the kind on their corner, the kind alone, or a place to fill.
const lead = (slot, own) => slot?.kind === 'free' ? `<span class="lead none">${icon('cup')}</span>` : slot?.course ? `<span class="lead">${courseTile(slot.course, '', cover(slot.course))}<i>${icon(ICONS[slot.kind], true)}</i></span>`
  : slot ? `<span class="lead alone">${icon(ICONS[slot.kind], true)}</span>` : `<span class="lead none">${icon(own ? 'plus' : 'cup')}</span>`;

// What is written of a period: what it is, and under it its kind and every place it is held in. In a narrow cell the kind has a line of its own.
function words(slot, narrow) {
  if (!held(slot)) return `${slot ? `<strong class="plan">${bdi(slot.note)}</strong>` : ''}<small>${h('empty_slot')}</small>`;
  const kind = slot.course ? h('k_' + slot.kind) : '', places = placesOf(slot).map(esc), lines = narrow ? [kind, ...places] : [[kind, places[0]].filter(Boolean).join(' · '), ...places.slice(1)];
  return `<strong>${slot.course ? bdi(slot.course) : h('k_' + slot.kind)}</strong>${lines.filter(Boolean).map(x => `<small>${x}</small>`).join('')}`;
}
// What a day without periods shows instead: its picture, its name, and a word about it.
// What stands under it is a joke to most people, and nothing to someone with whom the site does not joke.
const under = (tag, key) => { const words = h(key); return words ? `<${tag}>${words}</${tag}>` : ''; };
const restCard = (type, own) => { const away = AWAY[type]; return `<div class="away ${type === 'midterm' ? '' : 'shut'}"><div>${ring(away.icon)}<strong>${h(away.title)}</strong>${under('span', own ? away.own : away.theirs || 'away_theirs')}</div></div>`; };
// A whole week off is a joke, and there is a way back from it.
const jokeCard = () => `<div class="away shut"><div>${ring(serious() ? 'cup' : 'game')}<strong>${h('all_off')}</strong><span>${h('all_off_text')}</span><button class="primary" data-do="open_days">${h('all_off_back')}</button></div></div>`;
// In place of the periods: for the whole week in the midterms or when every day is off, and for one day when that day is.
const instead = (who, own) => inMidterms(who) ? restCard('midterm', own) : own && allOff(who) ? jokeCard() : '';
const isLive = (now, d, p) => { const minutes = now.getHours() * 60 + now.getMinutes(); return d === now.getDay() && minutes >= minutesOf(p.from) && minutes < minutesOf(p.to); };

// Holding a day lists what is in it; holding a period says what, where and when.
function explain(who, day, own, now) {
  tell.day = tell.daykind = b => {
    const d = Number(b.dataset.d), gone = AWAY[typeOf(who, d)], filled = gone ? [] : who.periods.filter(p => who.schedule[`${d}:${p.id}`]);
    return { title: d === now.getDay() ? `${dayName(d)} (${t('today')})` : dayName(d), note: gone ? t(gone.title) : filled.length ? '' : tip('day_empty'), list: filled.map(p => { const slot = who.schedule[`${d}:${p.id}`]; return [clock(p.from), slot.course || slot.note || t('k_' + slot.kind), placesOf(slot).join(' / ')]; }) };
  };
  tell.slot = b => {
    const p = who.periods.find(x => x.id === b.dataset.p), slot = who.schedule[`${b.dataset.d ?? day}:${p.id}`], hours = `${clock(p.from)} – ${clock(p.to)}`;
    return slot ? { title: slot.course || slot.note || t('k_' + slot.kind), text: [slot.course ? t('k_' + slot.kind) : slot.note && t('empty_slot'), ...placesOf(slot), hours], note: own ? tip('slot_mine') : '' } : { title: hours, note: tip(own ? 'slot_free' : 'slot_theirs') };
  };
}

// One person's week: the days, and what one of them holds. Only your own week can be changed.
function week(who, day, own, now = new Date()) {
  // A day off or a research day is hatched, in the row of days and when it is open.
  const shut = d => !!who.days?.[d] && !inMidterms(who);
  const names = t('days_short').split(',');
  const days = DAYS.map((d, n) => {
    const away = AWAY[typeOf(who, d)], isToday = d === now.getDay();
    const count = away ? 0 : who.periods.filter(p => held(who.schedule[`${d}:${p.id}`])).length;
    return `<button class="day ${d === day ? 'on' : ''} ${isToday ? 'today' : ''} ${shut(d) ? 'shut' : ''}" style="--n:${Math.min(count, 4)}" data-do="day" data-d="${d}" aria-pressed="${d === day}" aria-label="${esc(dayName(d))}${isToday ? ` (${h('today')})` : ''}${away ? ` - ${h(away.name)}` : ''}"><b>${esc(names[n])}</b><small aria-hidden="true">${!away ? '<i></i>'.repeat(Math.min(count, 4)) : inMidterms(who) ? '' : icon(away.icon)}</small></button>`;
  }).join('');
  const type = typeOf(who, day), tag = own ? 'button' : 'div';
  explain(who, day, own, now);
  const periods = () => who.periods.map((p, n) => {
    const slot = who.schedule[`${day}:${p.id}`], live = isLive(now, day, p);
    return `<li class="${live ? 'live' : ''}" style="--i:${n}"><${tag} class="slot ${held(slot) ? colorOf(slot.course || slot.kind) : 'free'}" ${held(slot) ? `data-kind="${slot.kind}"` : ''} ${own ? 'data-do="slot"' : 'data-tip="slot"'} data-p="${p.id}"><span class="at">${lead(slot, own)}${live ? `<em>${h('now')}</em>` : ''}</span><span class="grow">${words(slot)}</span><time><b>${esc(clock(p.from))}</b><span>${esc(clock(p.to))}</span></time></${tag}></li>`;
  }).join('');
  return {
    days: `<div class="days">${days}</div>`,
    body: instead(who, own) || (type ? restCard(type, own) : `<ol class="slots">${periods()}</ol>`),
  };
}

// The same week on one page: a column for each day and a line for each period. A day off closes its column, and its kind is changed from its name.
function board(who, own, now = new Date()) {
  const short = t('days_short').split(','), rows = who.periods.length, tag = own ? 'button' : 'div', whole = instead(who, own), change = own && !inMidterms(who);
  explain(who, null, own, now);
  const head = (d, n) => {
    const away = AWAY[typeOf(who, d)], isToday = d === now.getDay(), says = `${dayName(d)}${isToday ? ` (${t('today')})` : ''}${away ? ` - ${t(away.name)}` : ''}`;
    const inside = `<b class="long">${esc(dayName(d))}</b><b class="short">${esc(short[n])}</b>${away && !inMidterms(who) ? icon(away.icon) : ''}${change ? icon('down') : ''}`, cls = `col ${isToday ? 'today' : ''} ${away && !inMidterms(who) ? 'shut' : ''}`;
    return change ? `<button class="${cls}" style="grid-column:${n + 2}" data-do="daykind" data-d="${d}" aria-label="${esc(says)}">${inside}</button>` : `<div class="${cls}" style="grid-column:${n + 2}" data-tip="daykind" data-d="${d}">${inside}</div>`;
  };
  const cells = (d, n) => {
    const away = AWAY[typeOf(who, d)], place = (from, all = 1) => `style="grid-area:${from + 2}/${n + 2}/span ${all};--i:${n + from}"`;
    if (away) return `<${tag} class="cell rest" ${place(0, rows)} ${own ? 'data-do="daykind"' : 'data-tip="daykind"'} data-d="${d}"><span>${ring(away.icon)}<strong>${h(away.title)}</strong>${own ? under('small', away.own) : ''}</span></${tag}>`;
    return who.periods.map((p, r) => {
      const slot = who.schedule[`${d}:${p.id}`], live = isLive(now, d, p);
      return `<${tag} class="cell ${held(slot) ? colorOf(slot.course || slot.kind) : 'free'} ${live ? 'on-now' : ''}" ${place(r)} ${held(slot) ? `data-kind="${slot.kind}"` : ''} ${own ? 'data-do="slot"' : 'data-tip="slot"'} data-d="${d}" data-p="${p.id}" ${own ? `aria-label="${esc(dayName(d))} ${esc(clock(p.from))}: ${esc(slot ? slot.course || slot.note || t('k_' + slot.kind) : t('empty_slot'))}"` : ''}>${held(slot) ? lead(slot, own) : slot ? icon('cup') : own ? icon('plus') : ''}${live ? `<em>${h('now')}</em>` : ''}${slot ? `<span>${words(slot, true)}</span>` : ''}</${tag}>`;
    }).join('');
  };
  return `<div class="week" style="--rows:${rows}">${DAYS.map(head).join('')}
    ${who.periods.map((p, r) => `<time style="grid-row:${r + 2}"><b>${esc(clock(p.from))}</b><span>${esc(clock(p.to))}</span></time>`).join('')}
    ${whole ? `<div class="whole" style="grid-row:2/span ${rows}">${whole}</div>` : DAYS.map(cells).join('')}</div>`;
}
// A tablet that is turned, or a window that is made wider, changes one into the other.
roomy.addEventListener?.('change', () => { if ($('.days, .week')) S.render(); });

// Their own name is the largest word on the page.
const hello = () => `<small>${esc(hail())}</small><span>${esc(myself())}</span>`;
// The greeting with the bell, and what both timetable screens answer to.
export function greeting() {
  const rings = ringing();
  on.bell = async () => { if (await setNotify(!rings)) S.render(); };
  on.page = b => go(b.dataset.v);
  on.day = b => {
    const next = Number(b.dataset.d), forward = DAYS.indexOf(next) > DAYS.indexOf(S.day ?? today());
    S.day = next;
    renderTab('.days').then(() => {
      if (still()) return;
      document.querySelector('.slots')?.classList.add(forward ? 'swipe-next' : 'swipe-prev');
      document.querySelector('.away')?.classList.add('pop-in');
    });
  };
  const bell = `<button class="round ${rings ? 'lit' : ''}" data-do="bell" data-tip="${rings ? 'bell_on' : 'bell_off'}" aria-pressed="${rings}" aria-label="${h('notifications')}">${icon(rings ? 'bell' : 'bell_off', rings)}</button>`;
  return topbar(hello(), { actions: bell });
}

// Where the term stands, in twelve bars; the running week fills up day by day, from Friday on. The week is said once and counted from then on; a student takes it from their assistants.
function termStrip({ week, fixed }, now = new Date()) {
  on.term = async () => {
    const chosen = await pick(t('term_ask'), Array.from({ length: WEEKS }, (_, i) => [i + 1, i + 1, i + 1 === MIDTERM ? t('midterm') : '']), week, { grid: true, note: t('term_hint') });
    if (!chosen || !await call('saveWeek', { week: Number(chosen) })) return;
    S.me = await call('me') || S.me; S.render();
  };
  const part = Math.round(100 * ((now.getDay() + 2) % 7 + 1) / 7);
  const bars = Array.from({ length: WEEKS }, (_, i) => `<i class="${i + 1 === MIDTERM ? 'mid' : ''} ${i + 1 < week ? 'done' : i + 1 === week ? 'now' : ''}" style="--i:${i}${i + 1 === week ? `;--part:${part}` : ''}"></i>`).join('');
  const inside = (end = '') => `<span class="say">${week ? h('term_week', { n: week, all: WEEKS }) : h('term_ask')}${end}</span><span class="bars" aria-hidden="true">${bars}</span>`;
  return fixed ? `<div class="term" data-tip="term_fixed">${inside()}</div>` : `<button class="term" data-do="term">${inside(icon(week ? 'edit' : 'next'))}</button>`;
}

// A student switches between their own week and their assistants'.
const switcher = own => `<nav class="pages">${[['#/', 'my_schedule', own], ['#/tas', 'ta_schedules', !own]].map(([to, label, current]) => `<button data-do="page" data-tip="${label === 'my_schedule' ? 'page_mine' : 'page_theirs'}" data-v="${to}" class="${current ? 'on' : ''}" ${current ? 'aria-current="page"' : ''}>${h(label)}</button>`).join('')}</nav>`;

const kindsOfDay = kind => ['', ...DAY_TYPES[kind]].map(v => [v, t(v ? AWAY[v].name : 'day_work')]);
const typesRow = (kind, type) => `<div class="chips types">${kindsOfDay(kind).map(([v, label]) => `<button data-do="daytype" data-tip="daytype_${v || 'work'}" data-v="${v}" class="chip-btn ${type === v ? 'on' : ''}" aria-pressed="${type === v}">${esc(label)}</button>`).join('')}</div>`;

let strained = null;   // whether the week was a hard one already when the page was last drawn
export async function schedule() {
  const me = S.me, midterms = inMidterms(me), day = S.day ?? today(), type = me.days?.[day] || '', top = greeting(), all = roomy.matches, hard = hardWeek(me), news = hard && strained === false;
  strained = hard;

  const phoneWeek = () => { const { days, body } = week(me, day, true); return `${days}${midterms ? '' : typesRow(kindOf(me), type)}${body}`; };
  on.after = showQuote;
  on.periods = () => editPeriods();
  on.slot = b => editSlot(Number(b.dataset.d ?? day), me.periods.find(p => p.id === b.dataset.p));
  const show = async () => { S.me = await call('me') || S.me; await S.render(); if (!still()) $('.away')?.classList.add('pop-in'); };
  on.daytype = async b => { if (b.dataset.v !== type && await call('saveDay', { day, type: b.dataset.v })) show(); };
  // The same choice from the name of a day, where the whole week is on the page.
  on.daykind = async b => {
    const d = Number(b.dataset.d), now = me.days?.[d] || '', chosen = await pick(dayName(d), kindsOfDay(kindOf(me)).map(([v, label]) => [v, label]), now);
    if (chosen !== undefined && chosen !== now && await call('saveDay', { day: d, type: chosen })) show();
  };
  on.open_days = async () => { if (await call('openDays')) show(); };
  on.my_pdf = async b => { b.disabled = true; await saveWeek(me); b.disabled = false; };

  return `${top}${me.role === 'student' ? switcher(true) : ''}
    <div class="home-top ${quoteDue() ? 'two-up' : ''}"><div id="quote" class="quote-slot"></div><div>${termStrip(me.term)}
    ${hard && !serious() ? `<p class="hard ${news && !still() ? 'pop-in' : ''}" data-tip="hard">${h('hard_week')}</p>` : ''}
    ${Object.values(me.schedule).some(held) || midterms ? '' : `<div class="nudge">${icon('edit')}<p><strong>${h('write_schedule')}</strong><span>${h(all ? 'write_schedule_all' : 'write_schedule_hint')}</span></p></div>`}</div></div>
    ${all ? board(me, true) : phoneWeek()}
    <div class="under">${midterms ? '' : row({ ic: 'tune', title: h('edit_periods'), end: icon('next'), attrs: 'data-do="periods"', i: me.periods.length })}
    ${Object.values(me.schedule).some(held) ? row({ ic: 'download', title: h('my_pdf'), sub: h('my_pdf_hint'), end: icon('next'), attrs: 'data-do="my_pdf"', i: me.periods.length + 1 }) : ''}</div>`;
}

// The same page on a made-up Monday morning, for a picture of each look. Nothing in it can be pressed.
export function samplePage() {
  const kind = kindOf(S.me), lesson = kind === 'dr' ? 'lecture' : 'section', periods = defaultPeriods(), [first, second, , last] = periods, now = new Date(2027, 1, 1, 9, 40);
  const at = (day, period, kind, course, places = []) => [`${day}:${period.id}`, { kind, course, places }];
  const schedule = Object.fromEntries([
    at(6, first, lesson, 'Physics'), at(6, second, lesson, 'Physics'), at(6, last, lesson, 'Physics'), at(0, first, lesson, 'Physics'),
    at(1, first, lesson, 'Programming', [{ building: 'B', lab: '3' }]), kind !== 'student' ? at(1, second, 'office', '', [{ building: '', lab: '12' }]) : at(1, second, 'lecture', 'Physics', [{ building: 'A', lab: '' }]), at(1, last, lesson, 'Statistics', [{ building: 'A', lab: '1' }]),
    at(3, first, lesson, 'Physics'), at(3, second, lesson, 'Physics'), at(4, first, lesson, 'Physics'),
  ]);
  const { days, body } = week({ term: { week: 5 }, periods, schedule, days: { 2: 'off' } }, 1, true, now);
  return `<header class="top"><h1>${hello()}</h1><div class="actions"><span class="round">${icon('bell', true)}</span></div></header>${termStrip({ week: 5 }, now)}${days}${typesRow(kind, '')}${body}${tabbar('home', 0)}`;
}

// The weeks of the assistants who teach a student. Nothing in it can be changed.
export async function tas() {
  const r = await call('taSchedules'); if (!r) return '';
  const top = `${greeting()}${switcher(false)}`;
  if (!r.tas.length) return `${top}${empty('people', t('tas_none'))}`;
  const ta = r.tas.find(x => x.id === S.ta) || r.tas[0], { days, body } = roomy.matches ? { days: '', body: board(ta, false) } : week(ta, S.day ?? today(), false);
  const written = Object.keys(ta.schedule).length || Object.keys(ta.days).length;

  on.ta = b => { S.ta = b.dataset.id; S.render(); };
  tell.ta = b => { const x = r.tas.find(y => y.id === b.dataset.id); return { title: eng(x.name), text: x.courses }; };
  return `${top}
    <div class="tas">${r.tas.map(x => `<button class="ta ${x.id === ta.id ? 'on' : ''}" data-do="ta" data-id="${x.id}" aria-pressed="${x.id === ta.id}">${avatar(x.name, '', x.photo)}<span>${bdi(eng(x.name))}</span></button>`).join('')}</div>
    <p class="ta-courses">${ta.courses.map(bdi).join(' · ')}</p>
    ${written ? `${days}${body}` : empty('clock', t('ta_no_schedule'))}`;
}

async function editSlot(day, period) {
  const me = S.me, old = me.schedule[`${day}:${period.id}`];
  const courses = await call('courses') || [];
  const names = [...new Set([...courses.map(c => c.name), ...Object.values(me.schedule).map(x => x.course).filter(Boolean)])].slice(0, 8);
  const save = async (value, from, f) => {
    if (!await call('saveSlot', { day, period: period.id, ...value }, f)) return;
    from.close(); celebrate(); S.me = await call('me') || S.me; S.render();
  };
  const classForm = kind => `<form data-do="class" data-kind="${kind}">${line('course', t('course_name'), `required maxlength="80" ${ENGLISH_INPUT}`, old?.course)}
    ${names.length ? `<div class="chips">${names.map(n => `<button type="button" class="chip-btn" data-do="name" data-v="${esc(n)}">${bdi(n)}</button>`).join('')}</div>` : ''}
    ${placeBoxes(old?.places, kindOf(me) === 'ta', kind === 'lecture' ? 'hall' : 'lab')}
    <button class="primary wide">${h('save')}</button></form>`;
  // Office and quality hours may say where, and a free period what for. All of it can be left out.
  const shortForm = kind => `<form data-do="class" data-kind="${kind}">${kind
    ? `${placeRow(CLASSES.includes(old?.kind) ? {} : old?.places?.[0], false, 'room')}<p class="hint">${h('place_hint')}</p>`
    : `${line('note', t('free_note'), 'maxlength="90"', old?.note)}<p class="hint">${h(me.role === 'ta' ? 'free_hint_ta' : 'free_hint')}</p>`}
    <button class="primary wide">${h('save')}</button></form>`;
  const form = kind => CLASSES.includes(kind) ? classForm(kind) : shortForm(kind);
  const mine = old ? held(old) ? old.kind : '' : null;   // the choice that stands: null while nothing was ever written here
  const s = sheet(`<h2>${esc(dayName(day))}</h2><p class="muted">${esc(clock(period.from))} – ${esc(clock(period.to))}</p>
    <div class="kinds">${KINDS[kindOf(me)].map(k => `<button class="kind ${mine === k ? 'on' : ''}" data-do="kind" data-v="${k}"><i>${icon(ICONS[k], true)}</i>${h('k_' + k)}</button>`).join('')}<button class="kind ${mine ? '' : 'on'}" data-do="kind" data-tip="kind_free" data-v=""><i>${icon('cup', true)}</i>${h('k_free')}</button></div>
    <div data-form>${mine === null ? '' : form(mine)}</div>`, {
    kind: b => {
      s.$$('.kind').forEach(x => x.classList.toggle('on', x === b));
      s.$('[data-form]').innerHTML = form(b.dataset.v);
    },
    name: b => { s.$('textarea[name=course]').value = b.dataset.v; },
    ...placeActs,
    class: (f, _, from) => save({ kind: f.dataset.kind, course: f.elements.course?.value, note: f.elements.note?.value, places: placesIn(f) }, from, f),
  });
}

function editPeriods() {
  let draft = S.me.periods.map(p => ({ ...p }));
  const list = () => `<h2>${h('periods')}</h2><ol class="periods">${draft.map((p, n) => `<li><span>${n + 1}</span><button class="time" data-do="time" data-n="${n}" data-k="from">${esc(clock(p.from))}</button><i>–</i><button class="time" data-do="time" data-n="${n}" data-k="to">${esc(clock(p.to))}</button><button class="round" data-do="drop" data-n="${n}" aria-label="${h('delete')}" ${draft.length < 2 ? 'disabled' : ''}>${icon('trash')}</button></li>`).join('')}</ol>
    ${draft.length < 10 ? `<button class="wide soft" data-do="add" data-tip="add_period">${icon('plus')}${h('add_period')}</button>` : ''}<button class="wide primary" data-do="save" data-tip="save_periods">${h('save')}</button>`;
  const later = (time, by) => { const m = Math.min(23 * 60 + 55, minutesOf(time) + by); return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
  const s = sheet(list(), {
    time: async b => {
      const n = Number(b.dataset.n), k = b.dataset.k, value = await pickTime(t(k === 'from' ? 'from' : 'to'), draft[n][k]);
      if (value) { draft[n][k] = value; s.set(list()); }
    },
    drop: b => { draft.splice(Number(b.dataset.n), 1); s.set(list()); },
    add: () => { const from = draft.at(-1).to; draft.push({ from, to: later(from, 90) }); s.set(list()); },
    save: async (_, __, from) => {
      const removed = S.me.periods.filter(p => !draft.some(x => x.id === p.id)).map(p => p.id);
      const lost = Object.keys(S.me.schedule).filter(k => removed.includes(k.split(':')[1])).length;
      if (!await call('savePeriods', { periods: draft })) return;
      from.close(); S.me = await call('me') || S.me; S.render();
      if (lost) toast(t('lost_slots', { n: lost }));
    },
  });
}
