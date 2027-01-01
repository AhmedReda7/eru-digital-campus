// One student in full, for the assistants of a course: every mark with a button to change it, and the weeks they came and missed.
import { S, on, t, h, esc, icon, bdi, nameHead, listed, sheet, confirmSheet, call, avatar, toast, QUIET } from '../ui.js';
import { WEEKS, MIDTERM } from '../core.js';
import { standing } from '../workbook.js';
import { waysOf, discordSheet } from '../contact.js';
import { bonusAsk, bonusSheet } from './bonus.js';

// A week was held if anyone came. Whoever did not come to it missed it, except in the week that is still going on.
function missedBy(c, p) {
  const held = new Set(c.students.flatMap(x => Object.entries(x.weeks).filter(([, w]) => w.present).map(([n]) => Number(n)))), now = S.me.term.week || Math.max(0, ...held);
  return [...held].filter(n => n !== now && !p.weeks[n]?.present).sort((a, b) => a - b);
}

// `changed` runs after every change, with the student already up to date. `manage`, from the page of students, adds what is done to the student and not to a mark.
export function detailsSheet(c, p, { changed = () => {}, manage } = {}) {
  let editing = '', latest = '';   // the item whose mark is open, and what has just been changed

  const facts = () => {
    const now = standing(p), missed = missedBy(c, p).length;
    return [['came', Object.values(p.weeks).filter(w => w.present).length, 'green'], ...(missed ? [['missed', missed, 'red']] : []), ...(now.bonus ? [['bonus', now.left, '']] : []), ...(now.minus ? [['minus', `−${now.minus}`, '']] : []), ['total', now.total, 'solid']]
      .map(([name, n, cls]) => `<span class="chip ${cls}" data-tip="fact_${name}">${h(name)} <bdi dir="ltr">${n}</bdi></span>`).join('');
  };
  const outOf = i => i.max ? `<small>/${i.max}</small>` : '';
  const row = i => {
    const now = standing(p), plus = p.gifts[i.id] || 0, minus = now.off.items[i.id] || 0, mark = now.mark(i.id);
    return `<div class="mark-line ${latest === i.id ? 'pop' : ''}"><span class="grow"><strong>${bdi(i.name)}</strong>${plus || minus ? `<small dir="ltr"><span>${p.scores[i.id]}</span>${plus ? `<em class="up">+ ${plus}</em>` : ''}${minus ? `<em class="down">− ${minus}</em>` : ''}</small>` : ''}</span>
      <b class="mark-now ${mark === null ? 'none' : ''}" data-tip="mark_now" dir="ltr">${mark ?? '—'}${outOf(i)}</b><button class="pill" data-do="edit_mark" data-id="${i.id}" aria-label="${h('edit')} ${esc(i.name)}">${icon('edit')}${h('edit')}</button></div>`;
  };
  const form = i => `<form class="mark-line" data-do="save_mark" data-id="${i.id}"><span class="grow"><strong>${bdi(i.name)}</strong></span>
    <span class="mark-in" dir="ltr"><textarea name="score" data-tip="mark_box" inputmode="decimal" enterkeyhint="done" dir="ltr" maxlength="6" placeholder="—" aria-label="${esc(i.name)}" ${QUIET}>${p.scores[i.id] ?? ''}</textarea>${i.max ? `<small class="max">/ ${i.max}</small>` : ''}</span><button class="pill solid">${h('save')}</button></form>`;
  const marks = () => c.items.map(i => editing === i.id ? form(i) : row(i)).join('');

  const weeks = () => {
    const missed = new Set(missedBy(c, p));
    return Array.from({ length: WEEKS }, (_, k) => {
      const n = k + 1, w = p.weeks[n] || {}, mid = n === MIDTERM, state = mid ? 'mid' : w.present ? 'on' : missed.has(n) ? 'off' : '', says = mid ? h('midterm') : w.present ? h('came') : missed.has(n) ? h('missed') : '';
      const circle = `<b>${n}</b>`;
      return `<li class="${state} ${latest === n ? 'pop' : ''}">${mid ? circle : `<button data-do="flip_week" data-n="${n}" aria-pressed="${!!w.present}" aria-label="${h('week_n', { n })}${says ? `: ${says}` : ''}">${circle}</button>`}${state === 'off' || mid ? `<em>${says}</em>` : ''}${w.bonus ? `<em class="up">+${w.bonus}</em>` : ''}${w.minus ? `<em class="down">−${w.minus}</em>` : ''}</li>`;
    }).join('');
  };
  const absences = () => { const list = missedBy(c, p); return list.length ? h('missed_weeks', { list: listed(list) }) : h('missed_none'); };

  const parts = { facts, marks, bonus: () => bonusAsk(c, p), absences, weeks };
  const s = sheet(`<div class="split three"><div><section class="hero small">${avatar(p.name, 'xl', p.photo)}${nameHead(p.name)}<p dir="ltr">${esc(p.id)}</p></section>
    <div class="chips center" data-part="facts">${facts()}</div>
    ${manage ? `<p class="hint center">${h(p.member ? 'is_member' : 'not_member')}</p>` : ''}
    ${Object.keys(p.contacts).length ? `<div class="reach"><h3>${h('reach_them')}</h3>${waysOf(p.contacts, p.name)}</div>` : ''}</div>
    <div><h3 class="section first">${h('grades')}</h3>
    ${c.items.length ? `<div class="marks" data-part="marks">${marks()}</div><div data-part="bonus">${bonusAsk(c, p)}</div>` : `<p class="muted center">${h('no_items')}</p><a class="wide soft" href="#/items/${c.id}">${h('step_items')}</a>`}</div>
    <div><h3 class="section">${h('attendance')}</h3>
    <p class="absences" data-tip="fact_missed" data-part="absences">${absences()}</p>
    <ol class="weeks" data-part="weeks" aria-label="${h('attendance')}">${weeks()}</ol>
    <p class="hint center">${h('weeks_hint')}</p></div></div>
    ${manage ? `<button class="wide soft red apart" data-do="remove" data-tip="remove_student">${icon('trash')}${h('remove_student')}</button>
    ${p.member ? `<button class="link" data-do="unlink">${h('not_theirs')}</button>` : ''}` : ''}`, {
    discord: discordSheet,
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
      const n = Number(b.dataset.n), was = !!p.weeks[n]?.present;
      if (was && !await confirmSheet(t('unmark_ask', { name: p.name, n }), t('unmark'), true)) return;
      const r = await call('attend', { course: c.id, week: n, student: p.id, present: !was });
      if (r) { take(r, n); draw(); }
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
