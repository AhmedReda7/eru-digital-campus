// The ways to reach an assistant. On a form each is a button that opens its box; for a student each opens a chat.
import { tell, t, h, esc, icon, bdi, line, sheet, copyText } from './ui.js';
import { CONTACTS } from './core.js';
import { eng } from './util.js';

const put = encodeURIComponent, mail = 'dir="ltr" inputmode="email"';
const asked = pairs => { const given = pairs.filter(([, v]) => v).map(([k, v]) => `${k}=${put(v)}`); return given.length ? `?${given.join('&')}` : ''; };
// What stands for each of them, and the link that opens it, with words already in it where it takes any. Discord has no link to a person.
// The pictures are this site's own icons and not the companies' logos.
const WAYS = {
  whatsapp: { ic: 'chat', box: 'maxlength="60" dir="ltr"', link: (to, say) => `https://wa.me/${to}${asked([['text', say]])}` },
  telegram: { ic: 'send', box: 'maxlength="60" dir="ltr"', link: (to, say) => `https://t.me/${to}${asked([['text', say]])}` },
  teams: { ic: 'people', box: `maxlength="120" ${mail}`, link: (to, say) => `https://teams.microsoft.com/l/chat/0/0${asked([['users', to], ['message', say]])}` },
  discord: { ic: 'game', box: 'maxlength="40" dir="ltr"' },
  mail: { ic: 'mail', box: `maxlength="120" ${mail}`, link: (to, say) => `mailto:${to.split('@').map(put).join('@')}${asked([['body', say]])}` },
};

/* ---------- on a form ---------- */
// Five buttons, and a box for each one that is on. `open` are the ones that are on; whatever is filled in, unless the page knows better.
export const contactPicker = (given = {}, open = Object.keys(given)) => `<div class="kinds ways" role="group" aria-label="${h('reach')}">${CONTACTS.map(k => `<button type="button" class="kind ${open.includes(k) ? 'on' : ''}" data-do="way" data-tip="way_${k}" data-v="${k}" aria-pressed="${open.includes(k)}"><i>${icon(WAYS[k].ic, true)}</i>${h('way_' + k)}</button>`).join('')}</div>
  ${CONTACTS.map(k => `<div data-way="${k}" ${open.includes(k) ? '' : 'hidden'}>${line(k, t('box_' + k), WAYS[k].box, given[k])}${k === 'discord' ? `<p class="hint">${h('discord_mine')}</p>` : ''}</div>`).join('')}`;
export const waysOpen = form => [...form.querySelectorAll('[data-way]:not([hidden])')].map(x => x.dataset.way);
export function toggleWay(b) {
  const box = b.closest('form').querySelector(`[data-way=${b.dataset.v}]`), now = box.hidden;
  box.hidden = !now; b.classList.toggle('on', now); b.setAttribute('aria-pressed', now);
  if (now) box.querySelector('textarea').focus();
}
// What is written in the boxes that are open. One that was closed again counts as left out.
export const waysIn = form => { const open = waysOpen(form); return Object.fromEntries(CONTACTS.map(k => [k, open.includes(k) ? form.elements[k].value : ''])); };
export const waysNamed = given => Object.keys(given).map(k => t('way_' + k)).join(', ');

/* ---------- to someone ---------- */
// One way to one person. `say` is what the message starts with; `name` is whom it goes to.
export function wayTo(k, to, name, { say, big = '', first } = {}) {
  const inside = big ? `${icon(WAYS[k].ic)}<span>${h(big, { way: t('way_' + k) })}</span>` : `<i>${icon(WAYS[k].ic, true)}</i>${h('way_' + k)}`, look = big ? `wa wide ${first ? 'next-step' : ''}` : 'kind', label = big ? '' : `aria-label="${h('way_' + k)}: ${esc(name)}"`;
  return WAYS[k].link ? `<a class="${look}" data-copy="${esc(to)}" href="${esc(WAYS[k].link(to, say))}" target="_blank" rel="noopener" ${label}>${inside}</a>`
    : `<button type="button" class="${look}" data-do="discord" data-to="${esc(to)}" data-name="${esc(name)}" ${label}>${inside}</button>`;
}
// For a student: every assistant who gave a way, with all of theirs.
export const reachable = tas => tas.filter(x => Object.keys(x.contacts).length).map(x => `<div class="reach"><h3>${bdi(eng(x.name))}</h3><div class="kinds ways">${Object.entries(x.contacts).map(([k, to]) => wayTo(k, to, eng(x.name))).join('')}</div></div>`).join('');
tell.discord = b => ({ text: b.dataset.to, copy: [[t('copy'), b.dataset.to]] });
// A username is all there is on Discord: it is copied, pasted there as a friend request, and the chat opens once that is accepted.
export function discordSheet({ dataset: { to, name } }) {
  sheet(`<h2>${h('discord_to', { name })}</h2>
    <button class="code-chip name-chip" data-do="copy_name" dir="ltr">${esc(to)}${icon('copy')}</button>
    <ol class="steps">${[['copy', 1], ['user_add', 2], ['send', 3]].map(([ic, n]) => `<li><i>${icon(ic)}</i><span><strong>${h('discord_' + n)}</strong></span></li>`).join('')}</ol>
    <a class="wide primary btn" href="https://discord.com/channels/@me" target="_blank" rel="noopener">${h('discord_open')}</a>`, { copy_name: () => copyText(to) });
}
