// Putting a student's bonus on their marks: which mark, how much of it, and in plain numbers why something does not fit.
import { h, icon, bdi, isolate, sheet, call } from '../ui.js';
import { standing, itemGroup, round } from '../workbook.js';

const num = v => `<bdi dir="ltr">${v}</bdi>`;
// The question at the very foot of a student's card, for bonus that is on no mark yet: what does it go on? A tap on a mark goes straight to how much.
// The ones that cannot take any are paler, and a tap on them says why. Below is the way to move what is on a mark already.
export const bonusAsk = (course, student) => {
  const { left, mark } = standing(student), given = Object.keys(student.gifts).length;
  if (!course.items.length || (left <= 0 && !given)) return '';
  const takes = x => mark(x.id) !== null && (x.max === null || x.max > mark(x.id));
  const choice = x => `<button type="button" class="chip-btn ${takes(x) ? '' : 'pale'}" data-do="bonus_put" data-tip="${takes(x) ? 'bonus_on' : 'bonus_off'}" data-id="${takes(x) ? x.id : ''}">${bdi(x.name)}<small dir="ltr">${mark(x.id) ?? '—'}${x.max === null ? '' : `/${x.max}`}</small></button>`;
  return `<section class="bonus-ask">${left > 0 ? `<h3>${icon('gift')}<span>${h('bonus_where')}</span><b>${num(left)}</b></h3>
    <div class="chips center">${course.items.map(choice).join('')}</div>${course.items.some(takes) ? '' : `<p class="hint">${h('bonus_nowhere')}</p>`}` : ''}
    ${given ? `<button type="button" class="link" data-do="bonus_put" data-tip="bonus_move">${h('bonus_move')}</button>` : ''}</section>`;
};

// `item` opens it at that mark. `changed` runs after every change, with the student already up to date.
export function bonusSheet(course, student, changed, item) {
  let chosen = null, amount = 0, latest = '';
  const left = () => standing(student).left, mark = x => standing(student).mark(x.id), given = x => student.gifts[x.id] || 0;
  const room = x => x.max === null ? Infinity : round(x.max - mark(x));
  const most = x => Math.max(0, Math.min(left(), room(x)));
  const outOf = x => x.max === null ? '' : ` / ${x.max}`;

  const list = () => `<h2>${h('bonus_where')}</h2>
    <p class="bonus-sum"><b>${num(left())}</b><span>${h('bonus_left')}</span></p>
    <div class="marks">${course.items.map(x => {
    const has = mark(x), open = has !== null && most(x) > 0;
    const says = has === null ? h('not_marked') : room(x) <= 0 ? h('bonus_full') : x.max === null ? '' : h('bonus_room', { n: room(x) });
    const rare = open && itemGroup(x.name) === 'mid' ? `<small class="rare">${h('bonus_rare')}</small>` : '';
    return `<div class="mark-line ${latest === x.id ? 'pop' : ''}"><button class="mark-pick" data-do="bonus_item" data-id="${x.id}" ${open ? '' : 'disabled'}><span class="grow"><strong>${bdi(x.name)}</strong>${says ? `<small>${says}</small>` : ''}${rare}</span><b dir="ltr">${has ?? '—'}<small>${outOf(x)}</small></b></button>
      ${given(x) ? `<button class="chip green" data-do="bonus_take" data-id="${x.id}" aria-label="${h('bonus_take', { name: x.name })}">${num('+' + given(x))}${icon('x')}</button>` : ''}</div>`;
  }).join('')}</div>
    <p class="hint center">${h(left() > 0 ? 'bonus_keep' : 'bonus_none_left')}</p>`;

  const step = () => {
    const x = chosen, has = mark(x), sum = round(has + amount), over = amount > room(x), lacking = !over && amount > left();
    const says = over ? h('bonus_over', { sum: isolate(`${has} + ${amount} = ${sum}`), name: x.name, max: x.max, most: most(x) }) : lacking ? h('bonus_lack', { n: left() }) : num(`${has} + ${amount} = ${sum}${outOf(x)}`);
    return `<h2>${h('bonus_much', { name: x.name })}</h2>
      ${itemGroup(x.name) === 'mid' ? `<p class="center rare">${h('bonus_rare')}</p>` : ''}
      <div class="stepper" dir="ltr"><button data-do="bonus_less" ${amount <= 0 || most(x) <= 0 ? 'disabled' : ''} aria-label="${h('less')}">${icon('minus')}</button><b class="${over || lacking ? 'bad' : ''}" aria-live="polite">${amount}</b><button data-do="bonus_more" aria-label="${h('more')}">${icon('plus')}</button></div>
      <p class="bonus-says ${over || lacking ? 'bad' : ''}" role="status">${says}</p>
      <button class="wide primary" data-do="bonus_give" ${over || lacking || amount <= 0 ? 'disabled' : ''}>${h('bonus_add_n', { n: amount })}</button>
      <button class="wide soft" data-do="bonus_back">${h('back')}</button>`;
  };

  // By whole marks, stopping on the way at whatever fits exactly when that is not a whole one.
  const next = (from, up) => {
    const to = up ? Math.floor(from) + 1 : Math.ceil(from) - 1, fits = most(chosen);
    return up ? (from < fits && fits < to ? fits : to) : Math.max(0, to < fits && fits < from ? fits : to);
  };
  const give = async (x, n) => {
    const r = await call('give', { course: course.id, student: student.id, item: x.id, amount: n });
    if (!r) return;
    Object.assign(student, r.record);
    navigator.vibrate?.(30);
    chosen = null; latest = x.id; s.set(list()); latest = '';
    changed?.();
  };
  const choose = x => { chosen = x; amount = most(x); s.set(step()); };
  const s = sheet('', {
    bonus_item: b => choose(course.items.find(x => x.id === b.dataset.id)),
    bonus_take: b => { const x = course.items.find(y => y.id === b.dataset.id); return give(x, -given(x)); },
    bonus_less: () => { amount = next(amount, false); s.set(step()); },
    bonus_more: () => { amount = next(amount, true); s.set(step()); },
    bonus_give: () => give(chosen, amount),
    bonus_back: () => { chosen = null; s.set(list()); },
  });
  const first = course.items.find(x => x.id === item);
  if (first && mark(first) !== null && most(first) > 0) choose(first); else s.set(list());
  return s;
}
