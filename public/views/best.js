// Which quizzes count in the total: every one, the best one, or the best few. Whoever teaches the course says so, and the table, the file and each student's page follow.
import { S, t, h, bdi, esc, icon, sheet, call, celebrate } from '../ui.js';
import { itemGroup } from '../workbook.js';

const countOf = n => n === 0 ? h('best_all') : n === 1 ? h('best_1') : n === 2 ? h('best_2') : h('best_n', { n });
const able = c => c.items.filter(i => !['mid', 'final'].includes(itemGroup(i.name)));
// The way there, with what holds now. It is not there before there are two to choose from.
export const bestCard = c => able(c).length < 2 ? '' : `<div class="group best-card"><button class="sheet-card" data-do="best">${icon('chart')}<span class="grow"><strong>${h('best_title')}</strong><small>${c.best ? `${countOf(c.best.n)} ${h('best_from', { n: c.best.items.length })}` : countOf(0)}</small></span>${icon('edit')}</button></div>`;
export function bestSheet(c, done = S.render) {
  const items = able(c), quizzes = items.filter(i => itemGroup(i.name) === 'quiz'), on = new Set(c.best ? c.best.items : (quizzes.length > 1 ? quizzes : items).map(i => i.id));
  let n = c.best?.n || 0;
  const chip = (what, v, label, isOn) => `<button class="chip-btn ${isOn ? 'on' : ''}" data-do="${what}" data-v="${esc(v)}" aria-pressed="${isOn}">${isOn ? icon('check') : ''}${label}</button>`;
  const view = () => {
    n = Math.min(n, Math.max(0, on.size - 1));
    const mixed = n && new Set(items.filter(i => on.has(i.id)).map(i => i.max)).size > 1;
    return `<h2>${h('best_title')}</h2><p class="muted">${h('best_ask')}</p>
      <div class="chips center">${Array.from({ length: Math.max(2, on.size) }, (_, k) => chip('best_n', k, countOf(k), k === n)).join('')}</div>
      <p class="ask">${h('best_pick')}</p><div class="chips center">${items.map(i => chip('best_item', i.id, bdi(i.name), on.has(i.id))).join('')}</div>
      <p class="note center">${h(n ? 'best_how' : 'best_all_how')}</p>${mixed ? `<p class="note warn center">${h('best_mixed')}</p>` : ''}
      <button class="wide primary" data-do="best_save">${icon('check')}${h('save')}</button>`;
  };
  const s = sheet(view(), {
    best_n: b => { n = Number(b.dataset.v); s.set(view()); },
    best_item: b => { const { v } = b.dataset; if (!on.has(v)) on.add(v); else if (on.size > 2) on.delete(v); s.set(view()); },
    best_save: async b => { b.disabled = true; const r = await call('saveBest', { course: c.id, n, items: n ? [...on] : [] }); b.disabled = false; if (r) { s.close(); celebrate(); done(); } },
  });
}
