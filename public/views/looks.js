// How the site looks: three small phones that each wear one look, and the one that is tapped, larger, in light and in dark, before it is chosen.
// The look belongs to the account; light or dark belongs to the device.
import { S, on, $$, h, icon, sheet, still, look, mode, redress, call } from '../ui.js';
import { LOOKS } from '../core.js';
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

const pressed = (buttons, v) => { for (const b of buttons) { const mine = b.dataset.v === v; b.classList.toggle('on', mine); b.setAttribute('aria-pressed', mine); } };
const MODES = [['light', 'sun', 'light'], ['dark', 'moon', 'dark'], ['', 'device', 'system']];
export const modes = () => `<div class="modes">${MODES.map(([v, ic, key]) => `<button data-do="mode" data-tip="look_${v || 'system'}" data-v="${v}" class="${mode() === v ? 'on' : ''}" aria-pressed="${mode() === v}">${icon(ic)}<span>${h(key)}</span></button>`).join('')}</div>`;
// Light or dark from now on, with the pictures of the looks inside `box`.
export const setMode = (b, box) => redress('mode', b.dataset.v, b, () => { pressed(b.parentElement.children, b.dataset.v); paintPhones(box); });
// The maker's own favourite says so, beside its name.
const called = name => `${h('look_' + name)}${name === 'badr' ? ` <small>${h('favourite')}</small>` : ''}`;
const choices = (what, tipOf) => `<div class="looks">${LOOKS.map(name => `<button data-do="${what}" data-tip="${tipOf(name)}" data-v="${name}" class="${look() === name ? 'on' : ''}" aria-pressed="${look() === name}">${phone(name)}<b>${called(name)}</b></button>`).join('')}</div>`;
const keep = name => { S.me.look = name; return call('setPrefs', { look: name }); };

// Once, when someone comes in for the first time: a tap dresses the whole site behind the question, and leaving it keeps what is on.
export const firstLook = () => new Promise(done => {
  const says = () => h(`look_${look()}_text`);
  const s = sheet(`<h2>${h('look_first')}</h2><p class="muted">${h('look_first_text')}</p>${choices('look_pick', () => 'look_pick')}<p class="hint center" data-says>${says()}</p>${modes()}
    <button class="wide primary" data-do="look_start">${h('start')}</button>`, {
    look_pick: b => { if (b.dataset.v !== look()) redress('look', b.dataset.v, b, () => { pressed(s.$$('.looks button'), look()); s.$('[data-says]').innerHTML = says(); }); },
    mode: b => setMode(b, s.el),
    look_start: () => s.close(),
  }, { onClose: () => { keep(look()); done(); } });
  paintPhones(s.el);
});

export function looksSection() {
  const mark = () => pressed($$('.looks button'), look());
  on.look = b => {
    const name = b.dataset.v, mine = name === look();
    const s = sheet(`<h2>${called(name)}</h2><p class="muted">${h(`look_${name}_text`)}</p>
      <div class="phones">${[['light', 'sun'], ['dark', 'moon']].map(([m, ic]) => `<div>${phone(name, m)}<p>${icon(ic)}${h(m)}</p></div>`).join('')}</div>
      ${mine ? `<p class="note center">${h('look_mine')}</p>` : `<button class="wide primary" data-do="use" data-tip="look_use">${h('look_use')}</button>`}`, {
      // The sheet goes down first, then the new look opens out of its own picture.
      use: () => { s.close(); keep(name); setTimeout(() => redress('look', name, b, mark), still() ? 0 : 230); },
    });
    paintPhones(s.el);
  };
  return `<h3 class="section">${h('site_look')}</h3>
    ${choices('look', name => `look_${name}`)}`;
}
