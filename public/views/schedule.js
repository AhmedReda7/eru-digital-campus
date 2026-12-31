// The week's timetable: days as circles, periods as cards. This is the home screen.
import { S, on, t, h, esc, icon, bdi, call, sheet, pickTime, celebrate, topbar, field, dayName, toast, still } from '../ui.js';
import { DAYS, KINDS, CLASSES, minutesOf } from '../core.js';
import { setNotify } from '../notify.js';

const ICONS = { section: 'board', lecture: 'cap', office: 'office', quality: 'shield' };
export const clock = time => {
  const [hour, minute] = time.split(':').map(Number);
  return S.lang === 'ru' ? time : `${hour % 12 || 12}:${String(minute).padStart(2, '0')} ${t(hour < 12 ? 'am' : 'pm')}`;
};
const place = slot => [slot.building && t('building_n', { n: slot.building }), slot.lab && t('lab_n', { n: slot.lab })].filter(Boolean).join(' · ');
const today = () => { const d = new Date().getDay(); return DAYS.includes(d) ? d : DAYS[0]; };

export async function schedule() {
  const me = S.me, day = S.day ?? today(), now = new Date(), minutes = now.getHours() * 60 + now.getMinutes();
  const names = t('days_short').split(',');
  const days = DAYS.map((d, n) => {
    const count = me.periods.filter(p => me.schedule[`${d}:${p.id}`]).length;
    return `<button class="story ${d === day ? 'on' : ''} ${d === now.getDay() ? 'today' : ''}" data-do="day" data-d="${d}" aria-pressed="${d === day}" aria-label="${esc(dayName(d))}" style="--i:${n}"><span><b>${esc(names[n])}</b></span><small>${'<i></i>'.repeat(Math.min(count, 4))}</small></button>`;
  }).join('');
  const slots = me.periods.map((p, n) => {
    const slot = me.schedule[`${day}:${p.id}`], live = day === now.getDay() && minutes >= minutesOf(p.from) && minutes < minutesOf(p.to);
    const inside = slot
      ? `<i>${icon(ICONS[slot.kind])}</i><span class="grow"><strong>${slot.course ? bdi(slot.course) : h('k_' + slot.kind)}</strong><small>${slot.course ? [h('k_' + slot.kind), esc(place(slot))].filter(Boolean).join(' · ') : ''}</small></span>`
      : `<i>${icon('plus')}</i><span class="grow"><small>${h('free')}</small></span>`;
    return `<li class="${live ? 'live' : ''}" style="--i:${n}"><time><b>${esc(clock(p.from))}</b><span>${esc(clock(p.to))}</span></time><button class="slot ${slot ? 'k-' + slot.kind : 'free'}" data-do="slot" data-p="${p.id}">${inside}${live ? `<em>${h('now')}</em>` : ''}</button></li>`;
  }).join('');

  on.day = b => {
    const next = Number(b.dataset.d), forward = DAYS.indexOf(next) > DAYS.indexOf(S.day ?? today());
    S.day = next; S.render().then(() => { if (!still()) document.querySelector('.slots')?.classList.add(forward ? 'swipe-next' : 'swipe-prev'); });
  };
  on.bell = async () => { if (await setNotify(!S.me.notify)) S.render(); };
  on.periods = () => editPeriods();
  on.slot = b => editSlot(day, me.periods.find(p => p.id === b.dataset.p));

  const bell = `<button class="round ${me.notify ? 'lit' : ''}" data-do="bell" aria-pressed="${me.notify}" aria-label="${h('notifications')}">${icon(me.notify ? 'bell' : 'bell_off')}</button>`;
  return `${topbar(h('hello', { name: me.name.trim().split(/\s+/)[0] }), { actions: bell })}
    <div class="stories">${days}</div>
    ${Object.keys(me.schedule).length ? '' : `<div class="nudge"><i>${icon('edit')}</i><p><strong>${h('write_schedule')}</strong><span>${h('write_schedule_hint')}</span></p></div>`}
    <div class="day-title"><h2>${esc(dayName(day))}</h2><button class="pill" data-do="periods">${icon('clock')}${h('edit_periods')}</button></div>
    <ol class="slots">${slots}</ol>`;
}

async function editSlot(day, period) {
  const me = S.me, old = me.schedule[`${day}:${period.id}`], student = me.role === 'student';
  const courses = await call('courses') || [];
  const names = [...new Set([...courses.map(c => c.name), ...Object.values(me.schedule).map(x => x.course).filter(Boolean)])].slice(0, 8);
  const save = async (value, from) => {
    if (!await call('saveSlot', { day, period: period.id, ...value })) return;
    from.close(); celebrate(); S.me = await call('me') || S.me; S.render();
  };
  const form = kind => `<form data-do="class" data-kind="${kind}">${field('course', t('course_name'), `required maxlength="80" value="${esc(old?.course || '')}"`)}
    ${names.length ? `<div class="chips">${names.map(n => `<button type="button" class="chip-btn" data-do="name" data-v="${esc(n)}">${bdi(n)}</button>`).join('')}</div>` : ''}
    <div class="two">${field('building', t('building'), `maxlength="40" value="${esc(old?.building || '')}"`)}${field('lab', t('lab'), `maxlength="40" value="${esc(old?.lab || '')}"`)}</div>
    <button class="primary wide">${h('save')}</button></form>`;
  const s = sheet(`<h2>${esc(dayName(day))}</h2><p class="muted">${esc(clock(period.from))} – ${esc(clock(period.to))}</p>
    <div class="kinds">${KINDS[me.role].map(k => `<button class="kind k-${k} ${old?.kind === k ? 'on' : ''}" data-do="kind" data-v="${k}"><i>${icon(ICONS[k])}</i>${h('k_' + k)}</button>`).join('')}${student ? `<button class="kind k-free ${old ? '' : 'on'}" data-do="kind" data-v=""><i>${icon('cup')}</i>${h('k_free')}</button>` : ''}</div>
    <div data-form>${CLASSES.includes(old?.kind) ? form(old.kind) : ''}</div>
    ${old && !student ? `<button class="wide soft red" data-do="clear">${icon('trash')}${h('make_free')}</button>` : ''}`, {
    kind: (b, _, from) => {
      // The student's third choice leaves the period empty.
      if (!b.dataset.v) return old ? save({ kind: '' }, from) : from.close();
      s.$$('.kind').forEach(x => x.classList.toggle('on', x === b));
      // Office and quality hours need no details, so one tap saves them.
      if (!CLASSES.includes(b.dataset.v)) return save({ kind: b.dataset.v }, from);
      s.$('[data-form]').innerHTML = form(b.dataset.v);
    },
    name: b => { s.$('input[name=course]').value = b.dataset.v; },
    class: (f, _, from) => save({ kind: f.dataset.kind, course: f.course.value, building: f.building.value, lab: f.lab.value }, from),
    clear: (_, __, from) => save({ kind: '' }, from),
  });
}

function editPeriods() {
  let draft = S.me.periods.map(p => ({ ...p }));
  const list = () => `<h2>${h('periods')}</h2><ol class="periods">${draft.map((p, n) => `<li><span>${n + 1}</span><button class="time" data-do="time" data-n="${n}" data-k="from">${esc(clock(p.from))}</button><i>–</i><button class="time" data-do="time" data-n="${n}" data-k="to">${esc(clock(p.to))}</button><button class="round" data-do="drop" data-n="${n}" aria-label="${h('delete')}" ${draft.length < 2 ? 'disabled' : ''}>${icon('trash')}</button></li>`).join('')}</ol>
    ${draft.length < 10 ? `<button class="wide soft" data-do="add">${icon('plus')}${h('add_period')}</button>` : ''}<button class="wide primary" data-do="save">${h('save')}</button>`;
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
