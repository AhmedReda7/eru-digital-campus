// The timetable of one course: every section of it, whoever gives it, with its hours and its place. All of it is optional.
// The assistants add to it and change it, each for themselves or for someone else, and the students read it. Both can have it as a file.
import { S, on, tell, tip, t, h, esc, icon, bdi, listed, isolate, call, go, sheet, confirmSheet, celebrate, pickTime, topbar, line, empty, avatar, colorOf, dayName, ENGLISH_INPUT } from '../ui.js';
import { DAYS, held, inMidterms } from '../core.js';
import { clock, placesOf, saveCourse } from '../timetable.js';
import { placeBoxes, placesIn, placeActs } from './schedule.js';
import { eng } from '../util.js';

const hours = x => `${clock(x.from)} – ${clock(x.to)}`;
const where = x => placesOf({ course: true, ...x });
const crosses = (a, b) => a.from < b.to && b.from < a.to;
// A student reads "Eng." before an assistant's name, and so does whoever reads the file.
const called = x => S.me.role === 'ta' ? x.name : eng(x.name);

// The file is made of what the server has now, not of what the page was drawn with.
async function download(id, b) {
  b.disabled = true;
  const c = await call('course', { course: id });
  if (c) await saveCourse(c);
  b.disabled = false;
}

// On the course's own page: the way in, and for an assistant the two things to do. A student has the file on the page itself, so that the marks stay near the top here.
export function timesCards(c) {
  const ta = S.me.role === 'ta' && !S.me.doctor, id = c.id, any = c.times.length > 0;   // the sections are the assistants'; a doctor reads them
  on.time_add = () => timeSheet(c, null, () => go(`#/times/${id}`));
  on.times_pdf = b => download(id, b);
  const card = (what, ic, title, hint) => `<button class="sheet-card ${what}" data-do="${what}">${icon(ic)}<span class="grow"><strong>${h(title)}</strong><small>${h(hint)}</small></span>${icon('next')}</button>`;
  const all = any ? `<a class="sheet-card times" href="#/times/${id}">${icon('home')}<span class="grow"><strong>${h('times')}</strong><small>${h(ta ? 'times_hint' : 'times_hint_s')}</small></span>${ta ? `<em>${c.times.length}</em>` : ''}${icon('next')}</a>` : '';
  return all || ta ? `<div class="group">${all}${ta ? card('time_add', 'pin', 'time_add', 'time_add_hint') : ''}${ta && any ? card('times_pdf', 'download', 'times_pdf', 'times_pdf_hint') : ''}</div>` : '';
}

export async function times(id) {
  const c = await call('course', { course: id }); if (!c) return '';
  const ta = S.me.role === 'ta' && !S.me.doctor, today = new Date().getDay();
  on.time_add = () => timeSheet(c);
  on.times_pdf = b => download(id, b);
  on.section = b => timeSheet(c, c.times[b.dataset.n]);
  tell.section = el => { const x = c.times[el.dataset.n]; return { title: called(x), text: [dayName(x.day), hours(x)], list: where(x).map(place => [t('time_where'), place]), note: ta ? tip(x.edit ? 'section_edit' : 'section_theirs') : '' }; };
  // The same row as a period of a timetable, so it wears whatever the look gives one. Whoever can change it finds it under a tap.
  const section = (x, i) => {
    const tag = x.edit ? 'button' : 'div', places = where(x);
    return `<li style="--i:${i}"><${tag} class="slot ${colorOf(x.name)}" ${x.edit ? 'data-do' : 'data-tip'}="section" data-n="${c.times.indexOf(x)}"><span class="at"><span class="lead who">${avatar(x.name, '', x.photo)}</span></span><span class="grow"><strong>${bdi(called(x))}</strong>${(places.length ? places : [t('place_later')]).map(p => `<small>${esc(p)}</small>`).join('')}</span><time><b>${esc(clock(x.from))}</b><span>${esc(clock(x.to))}</span></time>${x.edit ? icon('edit') : ta ? '<i class="ic-edit"></i>' : ''}</${tag}></li>`;
  };
  const days = DAYS.filter(d => c.times.some(x => x.day === d)).map((d, n) => `<section class="times-day"><h2 class="section">${esc(dayName(d))}${d === today && !inMidterms(S.me) ? `<em>${h('today')}</em>` : ''}</h2><ol class="slots">${c.times.filter(x => x.day === d).map((x, i) => section(x, n + i)).join('')}</ol></section>`).join('');
  const add = `<button class="wide primary" data-do="time_add">${icon('pin')}${h('time_add')}</button>`, save = `<button class="wide soft" data-do="times_pdf">${icon('download')}${h('times_pdf')}</button>`;
  return `${topbar(h('times'), { back: `#/course/${id}` })}
    <p class="ta-courses">${bdi(c.name)}</p>
    ${days ? `<div class="times-acts">${ta ? add : ''}${save}</div>${ta ? `<p class="hint center">${h('times_auto')}</p>` : ''}<div class="times-days">${days}</div>` : empty('home', t(ta ? 'times_none' : 'times_none_s'), ta ? `<button class="primary" data-do="time_add">${icon('pin')}${h('time_add')}</button><p class="hint center">${h('times_auto')}</p>` : '')}`;
}

// One choice out of a few that are all in sight. Native radios, so the keyboard and screen readers know them.
const choice = (name, tipped, v, label, { on: picked, sub = '', off } = {}) => `<label class="choose" data-tip="${tipped}"><input type="radio" name="${name}" value="${esc(v)}" required ${picked ? 'checked' : ''} ${off ? 'disabled' : ''}><span>${label}${sub ? `<small>${esc(sub)}</small>` : ''}</span></label>`;

// Adds a section, or changes one: whose it is, the day, the hours and the place. The hours on offer are the periods of whoever is writing.
function timeSheet(c, old = null, done = () => S.render()) {
  const me = S.me, others = c.times.filter(x => x !== old), days = t('days_short').split(',');
  // Everyone with an account in the course, whoever was typed before, and someone new.
  const typed = [...new Set(c.times.filter(x => !x.ta).map(x => x.name))], own = c.tas.find(x => x.me).id, staff = c.tas.filter(x => !x.me && !x.doctor);
  // Two names are enough to know someone by, unless someone else here has the same two.
  const mates = [...staff.map(x => [x.id, x.name]), ...typed.map(name => [`=${name}`, name])], brief = name => name.split(' ').slice(0, 2).join(' ');
  const people = [[own, h('time_me')], ...mates.map(([v, name]) => [v, bdi(mates.some(x => x[1] !== name && brief(x[1]) === brief(name)) ? name : brief(name))]), ['=', h('time_new')]];
  const now = { who: old ? old.ta || `=${old.name}` : own, day: old?.day, hours: '', from: old?.from || me.periods[0].from, to: old?.to || me.periods[0].to };
  if (old) now.hours = me.periods.find(p => p.from === old.from && p.to === old.to)?.id || 'other';

  const isHim = x => now.who[0] === '=' ? now.who !== '=' && x.name === now.who.slice(1) : x.ta === now.who;
  // What keeps a period from being chosen: a section of the same person, or for oneself anything in one's own timetable.
  const busy = p => {
    if (now.day === undefined) return '';
    if (others.some(x => x.day === now.day && isHim(x) && crosses(x, p))) return t('time_taken');
    const slot = now.who === own && me.schedule[`${now.day}:${p.id}`];
    return held(slot) && old?.id !== `${own}:${now.day}:${p.id}` ? slot.course || t('k_' + slot.kind) : '';
  };
  const dayRow = () => DAYS.map((d, n) => choice('day', 'pick_day', d, esc(days[n]), { on: now.day === d, off: now.who === own && !!me.days?.[d] })).join('');
  const hourRow = () => `${me.periods.map(p => { const sub = busy(p); return choice('hours', 'pick_hours', p.id, esc(hours(p)), { on: now.hours === p.id && !sub, sub, off: !!sub }); }).join('')}${choice('hours', 'pick_other', 'other', h('time_other'), { on: now.hours === 'other' })}`;
  const picked = () => now.hours === 'other' ? now : me.periods.find(p => p.id === now.hours);
  const near = () => { const p = picked(); return p && now.day !== undefined ? others.filter(x => x.day === now.day && crosses(x, p)) : []; };
  const range = () => `<button type="button" class="time" data-do="hour" data-tip="time" data-k="from">${esc(clock(now.from))}</button><i>–</i><button type="button" class="time" data-do="hour" data-tip="time" data-k="to">${esc(clock(now.to))}</button>`;
  // Who else teaches at the same hour, and for oneself where it will be written.
  const says = () => {
    const same = near(), mine = now.who === own && now.hours ? t(now.hours === 'other' ? 'time_apart' : 'time_mine') : '';
    return `${same.length ? `<p class="hint">${h('time_same', { list: listed(same.map(x => [isolate(x.name), where(x).join(' / ')].filter(Boolean).join(' · '))) })}</p>` : ''}${mine ? `<p class="hint">${esc(mine)}</p>` : ''}`;
  };
  // Only there while it is asked for, so nobody is told to fill in a box they cannot see.
  const newcomer = () => line('name', t('time_name'), `required maxlength="80" data-tip="field_ta_name" ${ENGLISH_INPUT}`);
  const group = (title, cls, inside) => `<fieldset class="chooses"><legend>${h(title)}</legend><div class="${cls}">${inside}</div></fieldset>`;
  const s = sheet(`<h2>${h(old ? 'time_edit' : 'time_add')}</h2>
    <form data-do="save" data-tip="time_save">
    ${group('time_who', 'who', people.map(([v, label]) => choice('who', 'pick_who', v, label, { on: v === now.who })).join(''))}
    <div data-new></div>
    ${group('time_day', 'six', dayRow())}
    ${group('time_when', 'pairs', hourRow())}
    <div class="range" data-range ${now.hours === 'other' ? '' : 'hidden'}>${range()}</div>
    <div data-says>${says()}</div>
    <p class="legend">${h('time_where')}</p>${placeBoxes(old?.places, true)}
    <button class="primary wide">${h('save')}</button></form>
    ${old ? `<button class="wide soft red" data-do="time_drop">${icon('trash')}${h('delete')}</button>` : ''}`, {
    ...placeActs,
    input: el => {
      if (!['who', 'day', 'hours'].includes(el.name)) return;
      now[el.name] = el.name === 'day' ? Number(el.value) : el.value;
      // A day that is off for oneself may be open for someone else, and so may a period.
      if (el.name === 'who') { if (now.who === own && me.days?.[now.day]) now.day = undefined; s.$('.six').innerHTML = dayRow(); s.$('[data-new]').innerHTML = now.who === '=' ? newcomer() : ''; }
      const p = now.hours !== 'other' && picked(); if (p && busy(p)) now.hours = '';
      if (el.name !== 'hours') s.$('.pairs').innerHTML = hourRow();
      s.$('[data-range]').hidden = now.hours !== 'other'; s.$('[data-says]').innerHTML = says();
      if (el.name === 'who' && now.who === '=') s.$('[name=name]').focus();
    },
    hour: async b => {
      const k = b.dataset.k, value = await pickTime(t(k), now[k]); if (!value) return;
      now[k] = value; s.$('[data-range]').innerHTML = range(); s.$('[data-says]').innerHTML = says();
    },
    save: async f => {
      const { from, to } = picked(), places = placesIn(f), spot = p => `${p.building}|${p.lab}`.trim().toLowerCase();
      // Two sections in one place at one hour is most likely a slip, so it is asked about. Two in two places is not.
      const clash = near().find(x => x.places.some(a => a.lab && places.some(b => spot(a) === spot(b))));
      if (clash && !await confirmSheet(t('time_clash', { name: clash.name }), t('save'))) return;
      const who = now.who[0] === '=' ? { name: now.who.slice(1) || f.elements.name.value } : { ta: now.who };
      if (!await call('saveTime', { course: c.id, id: old?.id, ...who, day: now.day, from, to, places }, f)) return;
      s.close(); celebrate(); done();
    },
    time_drop: async () => {
      if (!await confirmSheet(t(old.mine ? 'time_drop_mine' : 'time_drop'), t('delete'), true)) return;
      if (await call('dropTime', { course: c.id, id: old.id })) { s.close(); done(); }
    },
  });
}
