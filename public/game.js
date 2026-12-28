// A 20-second break: catch the A+, dodge the F.
import { S, on, t, h, store, card, title, $, $$ } from './ui.js';

export function gameCard() {
  return card(`${title(h('game'), 'spark')}<div class="game-top"><span>⏱ <b id="g-time">20</b></span><span>★ <b id="g-score">0</b></span><span>🏆 <b id="g-best">${Number(store.get('best')) || 0}</b></span></div>
    <div class="game" id="game" dir="ltr">${Array.from({ length: 9 }, (_, i) => `<button type="button" data-do="hit" data-i="${i}" aria-label="${i + 1}"></button>`).join('')}</div>
    <button type="button" class="primary wide" data-do="play">${h('play')}</button><p class="muted center-text" id="g-msg">${h('game_rule')}</p>`, 'gamecard');
}

let score = 0;
const set = (id, v) => { const el = $(id); if (el) el.textContent = v; };
const clearCells = () => $$('#game button').forEach(b => { b.className = ''; b.textContent = ''; });
on.play = b => {
  let left = 20000; score = 0; b.disabled = true; set('#g-score', 0); set('#g-msg', '');
  const tick = setInterval(() => {
    if (!b.isConnected) return clearInterval(tick);
    left -= 700; clearCells();
    set('#g-time', Math.max(0, Math.ceil(left / 1000)));
    if (left > 0) {
      const cell = $$('#game button')[Math.floor(Math.random() * 9)], good = Math.random() > .25;
      cell.className = good ? 'up good-cell' : 'up bad-cell'; cell.textContent = good ? 'A+' : 'F';
      return;
    }
    clearInterval(tick); b.disabled = false;
    const best = Math.max(score, Number(store.get('best')) || 0); store.set('best', best); set('#g-best', best);
    set('#g-msg', t('your_score', { n: score }));
    if (score > 0) confetti(b.closest('.card'));
  }, 700);
  S.timers.push(tick);
};
on.hit = b => {
  if (!b.classList.contains('up')) return;
  score += b.classList.contains('good-cell') ? 1 : -2; set('#g-score', score);
  b.classList.replace('up', 'hit');
};
function confetti(box) {
  for (let i = 0; i < 28; i++) {
    const p = document.createElement('i'); p.className = 'confetti';
    p.style.cssText = `--x:${(Math.random() - .5) * 260}px;--y:${-60 - Math.random() * 200}px;--c:${['#2f7bf6', '#c8202f', '#f6b93b', '#1d8a4e'][i % 4]}`;
    box.append(p); setTimeout(() => p.remove(), 1400);
  }
}
