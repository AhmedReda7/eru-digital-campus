// One student in full, for whoever teaches a course: every mark with a button to change it, and the weeks they came and missed.
import { S, t, h, esc, icon, bdi, nameHead, listed, sheet, confirmSheet, call, avatar, toast, QUIET } from '../ui.js';
import { WEEKS, MIDTERM, OPEN_WEEKS, STUDENTS } from '../core.js';
import { standing, lecturesOf } from '../workbook.js';
import { oneCode } from '../codes.js';
import { waysOf, discordSheet } from '../contact.js';
import { bonusAsk, bonusSheet } from './bonus.js';

// Who came to the sections is the assistants' list. A doctor has one of the lectures too, and sees theirs first.
const CAME = { lecture: (p, n) => !!p.lectures[n], section: (p, n) => !!p.weeks[n]?.present };
// A week was held if anyone came. Whoever did not come to it missed it, except in the week that is still going on.
function missedBy(c, p, of) {
  const held = OPEN_WEEKS.filter(n => c.students.some(x => CAME[of](x, n))), now = S.me.term.week || Math.max(0, ...held);
  return held.filter(n => n !== now && !CAME[of](p, n));
}

// `changed` runs after every change, with the student already up to date. `manage`, from the page of students, adds what is done to the student and not to a mark.
export function detailsSheet(c, p, { changed = () => {}, manage } = {}) {
  let editing = '', latest = '';   // the item whose mark is open, and what has just been changed: an item, or a week of one of the lists
  const lists = S.me.doctor ? ['lecture', 'section'] : ['section'];

  const facts = () => {
    const now = standing(p, c.best), sections = Object.values(p.weeks).filter(w => w.present).length, missed = missedBy(c, p, 'section').length;
    return [...(S.me.doctor ? [['lectures', lecturesOf(p), 'green'], ['sections', sections, 'green']] : [['came', sections, 'green'], ...(missed ? [['missed', missed, 'red']] : [])]), ...(now.bonus ? [['bonus', now.left, '']] : []), ...(now.minus ? [['minus', `−${now.minus}`, '']] : []), ['total', now.total, 'solid']]
      .map(([name, n, cls]) => `<span class="chip ${cls}" data-tip="fact_${name}">${h(name)} <bdi dir="ltr">${n}</bdi></span>`).join('');
  };
  const outOf = i => i.max ? `<small>/${i.max}</small>` : '';
  const row = i => {
    const now = standing(p, c.best), plus = p.gifts[i.id] || 0, minus = now.off.items[i.id] || 0, mark = now.mark(i.id);
    return `<div class="mark-line ${latest === i.id ? 'pop' : ''}"><span class="grow"><strong>${bdi(i.name)}</strong>${plus || minus ? `<small dir="ltr"><span>${p.scores[i.id]}</span>${plus ? `<em class="up">+ ${plus}</em>` : ''}${minus ? `<em class="down">− ${minus}</em>` : ''}</small>` : ''}${now.out.has(i.id) ? `<small>${h('best_out')}</small>` : ''}</span>
      <b class="mark-now ${mark === null ? 'none' : now.out.has(i.id) ? 'out' : ''}" data-tip="mark_now" dir="ltr">${mark ?? '—'}${outOf(i)}</b><button class="pill" data-do="edit_mark" data-id="${i.id}" aria-label="${h('edit')} ${esc(i.name)}">${icon('edit')}${h('edit')}</button></div>`;
  };
  const form = i => `<form class="mark-line" data-do="save_mark" data-id="${i.id}"><span class="grow"><strong>${bdi(i.name)}</strong></span>
    <span class="mark-in" dir="ltr"><textarea name="score" data-tip="mark_box" inputmode="decimal" enterkeyhint="done" dir="ltr" maxlength="6" placeholder="—" aria-label="${esc(i.name)}" ${QUIET}>${p.scores[i.id] ?? ''}</textarea>${i.max ? `<small class="max">/ ${i.max}</small>` : ''}</span><button class="pill solid">${h('save')}</button></form>`;
  const marks = () => c.items.map(i => editing === i.id ? form(i) : row(i)).join('');

  const weeks = of => {
    const missed = new Set(missedBy(c, p, of));
    return Array.from({ length: WEEKS }, (_, k) => {
      const n = k + 1, w = of === 'section' && p.weeks[n] || {}, here = CAME[of](p, n), mid = n === MIDTERM, state = mid ? 'mid' : here ? 'on' : missed.has(n) ? 'off' : '', says = mid ? h('midterm') : here ? h('came') : missed.has(n) ? h('missed') : '';
      const circle = `<b>${n}</b>`;
      return `<li class="${state} ${latest === `${of} ${n}` ? 'pop' : ''}">${mid ? circle : `<button data-do="flip_week" data-of="${of}" data-n="${n}" aria-pressed="${here}" aria-label="${h('week_n', { n })}${says ? `: ${says}` : ''}">${circle}</button>`}${state === 'off' || mid ? `<em>${says}</em>` : ''}${w.bonus ? `<em class="up">+${w.bonus}</em>` : ''}${w.minus ? `<em class="down">−${w.minus}</em>` : ''}</li>`;
    }).join('');
  };
  const absences = of => { const list = missedBy(c, p, of); return list.length ? h('missed_weeks', { list: listed(list) }) : h('missed_none'); };

  const parts = { facts, marks, bonus: () => bonusAsk(c, p), ...Object.fromEntries(lists.flatMap(of => [[`absences ${of}`, () => absences(of)], [`weeks ${of}`, () => weeks(of)]])) };
  const attendance = of => `<h3 class="section">${h(S.me.doctor ? `${of}_attendance` : 'attendance')}</h3>
    <p class="absences" data-tip="fact_missed" data-part="absences ${of}">${absences(of)}</p>
    <ol class="weeks" data-part="weeks ${of}" aria-label="${h(S.me.doctor ? `${of}_attendance` : 'attendance')}">${weeks(of)}</ol>`;
  const s = sheet(`<div class="split three"><div><section class="hero small">${avatar(p.name, 'xl', p.photo)}${nameHead(p.name)}<p dir="ltr">${esc(p.id)}</p></section>
    <div class="chips center" data-part="facts">${facts()}</div>
    ${manage && (p.member || STUDENTS) ? `<p class="hint center">${h(p.member ? 'is_member' : 'not_member')}</p>` : ''}
    <div class="chips center"><button class="pill" data-do="one_code">${icon('qr')}${h('student_code')}</button></div>
    ${Object.keys(p.contacts).length ? `<div class="reach"><h3>${h('reach_them')}</h3>${waysOf(p.contacts, p.name)}</div>` : ''}</div>
    <div><h3 class="section first">${h('grades')}</h3>
    ${c.items.length ? `<div class="marks" data-part="marks">${marks()}</div><div data-part="bonus">${bonusAsk(c, p)}</div>` : `<p class="muted center">${h('no_items')}</p><a class="wide soft" href="#/items/${c.id}">${h('step_items')}</a>`}</div>
    <div>${lists.map(attendance).join('')}
    <p class="hint center">${h('weeks_hint')}</p></div></div>
    ${manage ? `<button class="wide soft red apart" data-do="remove" data-tip="remove_student">${icon('trash')}${h('remove_student')}</button>
    ${p.member ? `<button class="link" data-do="unlink">${h('not_theirs')}</button>` : ''}` : ''}`, {
    discord: discordSheet,
    one_code: () => oneCode(c, p),
    edit_mark: b => { editing = b.dataset.id; draw(); const box = s.$('textarea[name=score]'); box.focus(); box.select(); },
    // An empty box takes the mark away.
    save_mark: async f => {
      const item = f.dataset.id, typed = f.elements.score.value.trim();
      if (typed !== String(p.scores[item] ?? '')) {
        const r = await call('saveScores', { course: c.id, student: p.id, scores: { [item]: typed } }, f);
        if (!r) return;
        take(r, item);
        if (r.back) toast(t('bonus_returned', { n: r.back }));
      }
      if (editing === item) editing = '';
      draw();
    },
    flip_week: async b => {
      const n = Number(b.dataset.n), { of } = b.dataset, was = CAME[of](p, n);
      if (was && !await confirmSheet(t('unmark_ask', { name: p.name, n }), t('unmark'), true)) return;
      const r = await call('attend', { course: c.id, week: n, student: p.id, present: !was, of });
      if (r) { take(r, `${of} ${n}`); draw(); }
    },
    bonus_put: b => bonusSheet(c, p, () => { draw(); changed(); }, b.dataset.id),
    unlink: async () => {
      if (!await confirmSheet(t('reset_ask', { name: p.name }), t('reset_account'), true)) return;
      if (await call('unlink', { course: c.id, student: p.id })) { s.close(); toast(t('reset_done')); manage(); }
    },
    remove: async () => {
      if (!await confirmSheet(t('remove_ask', { name: p.name }), t('remove_student'), true)) return;
      if (await call('removeStudent', { course: c.id, student: p.id })) { s.close(); manage(); }
    },
  }, { large: true });
  const take = (r, what) => { Object.assign(p, r.record); latest = what; navigator.vibrate?.(30); changed(); };
  // Only the parts that show numbers are drawn again, so the sheet stays where it was scrolled to. A mark that is being typed is kept.
  const draw = () => {
    const typed = s.$('textarea[name=score]')?.value;
    for (const [name, html] of Object.entries(parts)) { const el = s.$(`[data-part="${name}"]`); if (el) el.innerHTML = html(); }
    const box = s.$('textarea[name=score]');
    if (box && typed !== undefined) box.value = typed;
    latest = '';
  };
  return s;
}
