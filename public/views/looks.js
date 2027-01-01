// How the site looks: three small phones that each wear one look, and the one that is tapped, larger, in light and in dark, before it is chosen.
import { on, $$, h, icon, sheet, still, look, redress, LOOKS } from '../ui.js';
import { samplePage } from './schedule.js';

// The page's own rules, for a picture that wears another look than the page around it. It is a phone on any screen, so it takes the rules for a narrow one.
let rules = '';
const readRules = list => [...list].flatMap(r => r instanceof CSSStyleRule ? [r.cssText] : r instanceof CSSMediaRule && r.conditionText.includes('max-width: 959px') ? readRules(r.cssRules) : []);
const styles = () => rules ||= [...document.styleSheets].flatMap(s => { try { return readRules(s.cssRules); } catch { return []; } }).join('\n');

// Light or dark by itself, or like the page around it.
const phone = (name, scheme = '') => `<span class="phone" data-phone="${name}" data-scheme="${scheme}"></span>`;
// A picture is the real page under the real rules, drawn small in a corner of its own that the page's rules do not reach.
export function paintPhones(box) {
  const { lang, dir, classList } = document.documentElement, page = samplePage();
  for (const el of box.querySelectorAll('[data-phone]')) {
    const dark = el.dataset.scheme ? el.dataset.scheme === 'dark' : classList.contains('dark');
    if (!el.shadowRoot) { el.attachShadow({ mode: 'open' }); new ResizeObserver(([e]) => el.style.setProperty('--scale', e.contentRect.width / 390)).observe(el); }
    el.shadowRoot.innerHTML = `<style>${styles()}</style><div class="mini ${dark ? 'dark' : ''}" data-look="${el.dataset.phone}" lang="${lang}" dir="${dir}" inert aria-hidden="true">${page}</div>`;
  }
}

export function looksSection() {
  const mark = () => { for (const b of $$('.looks button')) { const mine = b.dataset.v === look(); b.classList.toggle('on', mine); b.setAttribute('aria-pressed', mine); } };
  on.look = b => {
    const name = b.dataset.v, mine = name === look();
    const s = sheet(`<h2>${h('look_' + name)}</h2><p class="muted">${h(`look_${name}_text`)}</p>
      <div class="phones">${[['light', 'sun'], ['dark', 'moon']].map(([m, ic]) => `<div>${phone(name, m)}<p>${icon(ic)}${h(m)}</p></div>`).join('')}</div>
      ${mine ? `<p class="note center">${h('look_mine')}</p>` : `<button class="wide primary" data-do="use" data-tip="look_use">${h('look_use')}</button>`}`, {
      // The sheet goes down first, then the new look opens out of its own picture.
      use: () => { s.close(); setTimeout(() => redress('look', name, b, mark), still() ? 0 : 230); },
    });
    paintPhones(s.el);
  };
  return `<h3 class="section">${h('site_look')}</h3>
    <div class="looks">${LOOKS.map(name => `<button data-do="look" data-tip="look_${name}" data-v="${name}" class="${look() === name ? 'on' : ''}" aria-pressed="${look() === name}">${phone(name)}<b>${h('look_' + name)}</b></button>`).join('')}</div>
    <p class="hint center">${h('look_hint')}</p>`;
}
