// The marks of a whole course in one table, for a doctor to go over: a tap on any of them opens it where it stands, and Enter goes on to the next student.
import { S, on, tell, t, h, esc, icon, bdi, named, call, topbar, empty, searchBox, toast, QUIET, $, $$ } from '../ui.js';
import { digits, toNumber } from '../core.js';
import { standing, lecturesOf } from '../workbook.js';
import { detailsSheet } from './details.js';
import { editItem, itemFacts } from './courses.js';
import { fromFile } from './upload.js';
import { bestCard, bestSheet } from './best.js';

let only = '', slid = { left: 0, top: 0 };   // the course of which only those who lack a mark are shown, and how far the table was pushed
// Where there is more than fits, the last column in sight is cut in half, so that nobody has to guess that the table can be pushed.
function fit() {
  const book = $('.book'); if (!book) return;
  book.style.setProperty('--col', '');
  const room = book.clientWidth - book.querySelector('tbody th').offsetWidth;
  if (book.scrollWidth > book.clientWidth + 1) book.style.setProperty('--col', `${room / (Math.floor(room / 62) - .5)}px`);
}
addEventListener('resize', fit);
export async function marks(id) {
  const c = await call('course', { course: id }); if (!c) return '';
  const title = topbar(h('review_grades'), { back: `#/course/${id}` }), items = c.items;
  if (!c.students.length) return `${title}${empty('people', t('no_students'), `<a class="btn primary" href="#/students/${id}">${h('step_students')}</a>`)}`;
  on.marks_file = () => fromFile(c, 'marks');
  if (!items.length) return `${title}${empty('chart', t('no_items'), `<a class="btn primary" href="#/items/${id}">${h('step_items')}</a><button class="soft" data-do="marks_file">${icon('upload')}${h('marks_file')}</button>`)}`;

  // Somebody lacks a mark when it was given to others: an exam that has not been held yet is missing for nobody.
  const lacking = () => { const given = items.filter(i => c.students.some(p => p.scores[i.id] !== undefined)); return c.students.filter(p => given.some(i => p.scores[i.id] === undefined)); };
  const mark = (p, i, now = standing(p, c.best)) => {
    const n = now.mark(i.id), plus = p.gifts[i.id] || 0, minus = now.off.items[i.id] || 0;
    return `<button class="mark ${n === null ? 'none' : now.out.has(i.id) ? 'out' : ''}" data-do="mark_cell" aria-label="${esc(i.name)}: ${esc(p.name)}"><b dir="ltr">${n ?? '—'}</b>${plus || minus ? `<small dir="ltr">${plus ? `<em class="up">+${plus}</em>` : ''}${minus ? `<em class="down">−${minus}</em>` : ''}</small>` : ''}</button>`;
  };
  const { doctor } = S.me, counts = (p, now = standing(p, c.best)) => [...(doctor ? [lecturesOf(p)] : []), now.attended, now.left];
  const line = p => {
    const now = standing(p, c.best);
    return `<tr data-id="${esc(p.id)}" data-hay="${esc(`${p.name} ${p.id}`.toLowerCase())}"><th scope="row"><button data-do="student">${named(p.name)}<small>${bdi(p.id)}</small></button></th>
      <td class="all" data-tip="sum_total"><b>${now.total}</b></td>${items.map(i => `<td data-item="${i.id}">${mark(p, i, now)}</td>`).join('')}${counts(p, now).map(n => `<td class="count">${n}</td>`).join('')}</tr>`;
  };

  const rowOf = p => $$('.book tbody tr').find(tr => tr.dataset.id === p.id), studentOf = el => c.students.find(p => p.id === el.closest('tr').dataset.id);
  // Draws one student again, all but a mark that is being written.
  const refresh = p => {
    const tr = rowOf(p), now = standing(p, c.best); if (!tr) return;
    tr.querySelector('.all b').textContent = now.total;
    for (const i of items) { const td = tr.querySelector(`[data-item="${i.id}"]`); if (!td.querySelector('textarea')) td.innerHTML = mark(p, i, now); }
    tr.querySelectorAll('.count').forEach((td, k) => { td.textContent = counts(p, now)[k]; });
    tally();
  };
  const tally = () => { const n = lacking().length; $('.lacking b').textContent = n; $('.sift').hidden = !n && only !== id; };
  const sift = () => {
    const q = digits($('.search textarea')?.value || '').trim().toLowerCase(), some = only === id && new Set(lacking().map(p => p.id));
    for (const tr of $$('.book tbody tr')) tr.hidden = (!!q && !tr.dataset.hay.includes(q)) || (some && !some.has(tr.dataset.id));
    Object.assign($('.nobody'), { hidden: $$('.book tbody tr').some(tr => !tr.hidden), textContent: t(q ? 'not_in_list' : 'lacking_none') });
  };

  const open = td => {
    const p = studentOf(td), i = items.find(x => x.id === td.dataset.item), was = String(p.scores[i.id] ?? '');
    td.innerHTML = `<textarea name="mark" data-tip="mark_cell" inputmode="decimal" enterkeyhint="next" dir="ltr" maxlength="6" placeholder="—" aria-label="${esc(i.name)}: ${esc(p.name)}" ${QUIET}>${was}</textarea>`;
    const box = td.firstElementChild;
    let left = false;   // Escape leaves the mark as it was
    box.addEventListener('keydown', e => {
      if (e.key === 'Escape') { left = true; box.blur(); }
      const to = { ArrowDown: [0, 1], ArrowUp: [0, -1], Tab: [e.shiftKey ? -1 : 1, 0] }[e.key], next = to && beside(td, ...to);
      if (next) { e.preventDefault(); open(next); }
    });
    box.addEventListener('blur', async () => {
      const typed = box.value.trim(), v = typed ? toNumber(typed) : null;
      if (left || typed === was) { td.innerHTML = mark(p, i); return; }
      if (v !== null && !(v <= (i.max ?? 1000))) { td.innerHTML = mark(p, i); td.firstElementChild.classList.add('shake'); toast(t('e_bad_score'), true); return; }
      // What was typed shows at once, and the next mark does not wait for it.
      td.innerHTML = `<button class="mark going" data-do="mark_cell" disabled><b dir="ltr">${v ?? '—'}</b></button>`;
      const r = await call('saveScores', { course: id, student: p.id, scores: { [i.id]: typed } });
      if (r) Object.assign(p, r.record);
      if (!td.isConnected) return;
      refresh(p);
      td.querySelector('.mark')?.classList.add(r ? 'pop' : 'shake');
      if (r?.back) toast(t('bonus_returned', { n: r.back }));
    }, { once: true });
    box.focus(); box.select();
  };
  // The mark beside another one: across the items of a student, or down the students who are shown.
  const beside = (td, across, down) => {
    if (across) { const at = items.findIndex(i => i.id === td.dataset.item) + across; return items[at] && td.parentElement.querySelector(`[data-item="${items[at].id}"]`); }
    const shown = $$('.book tbody tr').filter(tr => !tr.hidden), tr = shown[shown.indexOf(td.parentElement) + down];
    return tr?.querySelector(`[data-item="${td.dataset.item}"]`);
  };

  on.mark_cell = b => open(b.closest('td'));
  on.enter = box => { const next = box.name === 'mark' && beside(box.closest('td'), 0, 1); if (next) open(next); else box.blur(); };
  on.student = b => { const p = studentOf(b); detailsSheet(c, p, { changed: () => refresh(p) }); };
  on.item = b => editItem(c, items.find(i => i.id === b.dataset.id));
  on.best = () => bestSheet(c);
  on.new_item = () => editItem(c, {});
  on.find = sift;
  on.show_all = on.show_lacking = b => {
    only = b.dataset.do === 'show_lacking' ? id : '';
    for (const x of $$('.sift .chip-btn')) { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); }
    sift();
  };
  tell.item = b => itemFacts(c, items.find(i => i.id === b.dataset.id));
  tell.mark_cell = b => { const p = studentOf(b), i = items.find(x => x.id === b.closest('td').dataset.item), n = standing(p, c.best).mark(i.id); return { title: p.name, text: p.id, list: [[i.name, n === null ? t('not_marked') : `${n}${i.max ? ` / ${i.max}` : ''}`]] }; };
  tell.student = b => { const p = studentOf(b); return { title: p.name, text: p.id, copy: [[t('copy_id'), p.id], [t('copy_name'), p.name]] }; };
  on.after = () => {
    const book = $('.book');
    fit();
    book.scrollTo(slid); slid = { left: 0, top: 0 };
    book.addEventListener('scroll', () => { slid = { left: book.scrollLeft, top: book.scrollTop }; }, { passive: true });
    tally(); sift();
  };

  const filter = (what, label, n, isOn) => `<button class="chip-btn ${isOn ? 'on' : ''} ${what === 'show_lacking' ? 'lacking' : ''}" data-do="${what}" data-tip="${what === 'show_all' ? 'show_all' : 'show_lacking'}" aria-pressed="${isOn}"><b>${n}</b> ${h(label, { n })}</button>`;
  const head = i => `<th scope="col"><button data-do="item" data-id="${i.id}">${bdi(i.name)}${i.max ? `<small dir="ltr">/ ${i.max}</small>` : ''}</button></th>`;
  return `${title}
    <p class="ta-courses">${bdi(c.name)}</p>
    <a class="btn primary wide by-id" href="#/grade/${id}">${icon('card')}${h('grade_by_id')}</a>
    ${bestCard(c)}
    ${c.students.length > 8 ? searchBox() : ''}
    <div class="chips sift">${filter('show_all', 'everyone', c.students.length, only !== id)}${filter('show_lacking', 'lacking', lacking().length, only === id)}</div>
    <p class="hint center">${h('review_hint')}</p>
    <div class="book" tabindex="-1"><table><thead><tr><th scope="col">${h('students')}</th><th scope="col" class="all" data-tip="sum_total">${h('total')}</th>${items.map(head).join('')}${doctor ? `<th scope="col">${h('lectures')}</th>` : ''}<th scope="col">${h('sections')}</th><th scope="col">${h('bonus')}</th></tr></thead>
      <tbody>${c.students.map(line).join('')}</tbody></table><p class="nobody muted center" hidden></p></div>
    <div class="two under-book"><button class="soft" data-do="marks_file">${icon('upload')}${h('marks_file')}</button><button class="soft" data-do="new_item">${icon('plus')}${h('add_item')}</button></div>`;
}
