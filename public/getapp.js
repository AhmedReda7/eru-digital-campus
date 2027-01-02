// The site as an app: a link to it on every page, until it is on the phone or the computer. It is the site itself, opened from an icon of its own.
import { S, store, t, h, icon, sheet, toast } from './ui.js';
import { onApple, installed } from './util.js';

const HAS = 'eru-app', MONTH = 30 * 864e5;   // on the device: when the app was put on it
const has = () => Number(store.get(HAS)) || 0, shown = () => !installed() && !has();
let ask = null, waiting = null;   // the browser's own question, once it is ready to put it, and whoever waits for that

const onAndroid = () => /android/i.test(navigator.userAgent), onPhone = () => onAndroid() || onApple();
// Pages that other apps show inside themselves, where nothing can be installed. On an iPhone every browser says Safari, and those pages do not.
const inside = () => /; wv\)|FBA[NV]|Instagram|Line\//.test(navigator.userAgent) || (onApple() && !/Safari\//.test(navigator.userAgent));

// The preview is no site of its own, so there is nothing to install from it.
export const appLink = () => S.api.preview ? '' : `<button class="get-app" data-do="get_app" ${shown() ? '' : 'hidden'}><img src="icon-192.png" alt=""><span>${h('get_app')}</span>${icon('download')}</button>`;
const draw = () => { for (const el of document.querySelectorAll('.get-app')) el.hidden = !shown(); };
function done() { store.set(HAS, String(Date.now())); draw(); }

export async function getApp() {
  if (!ask) return steps();
  const question = ask; ask = null;   // it can be put once; the browser makes another if the answer is no
  question.prompt();
  if ((await question.userChoice).outcome === 'accepted') { done(); toast(t('app_coming')); }
}

// Where the browser does not ask by itself, its own menu does the same. Chrome asks only after someone has looked around for half a minute, so the button may still come up here.
function steps() {
  const apple = onApple(), { protocol, host } = location;
  const list = apple ? [...(inside() ? [['globe', 'ios_0', 'ios_0_hint']] : []), ['share', 'ios_1', 'ios_1_hint'], ['add_box', 'ios_2', 'ios_2_find'], ['check', 'ios_add', 'ios_add_hint'], ['', 'ios_3', 'ios_3_hint']]
    : onAndroid() ? [['more', 'app_menu', 'app_menu_hint'], ['download', 'app_add', 'app_add_hint'], ['', 'ios_3', '']] : [['download', 'app_bar', 'app_bar_hint'], ['', 'ios_3', '']];
  // An iPhone never asks by itself, and whoever has one is told so first, in the owner's words.
  const first = () => apple ? `<p class="say-big">${h(/ipad|macintosh/i.test(navigator.userAgent) ? 'app_ipad' : 'app_iphone')}</p>` : `<p class="muted">${h('app_why')}</p>`;
  const view = () => `<h2>${h(onPhone() ? 'app_phone' : 'app_computer')}</h2>${first()}
    ${ask ? `<button class="wide primary" data-do="get_now" data-tip="get_app">${icon('download')}${h('get_app')}</button>`
    : inside() && onAndroid() ? `<p class="note center">${h('app_inside')}</p><a class="btn primary wide" data-tip="app_chrome" href="intent://${host}/#Intent;scheme=${protocol.slice(0, -1)};package=com.android.chrome;end">${icon('out')}${h('app_chrome')}</a>`
    : `<ol class="steps">${list.map(([name, title, hint]) => `<li><i>${name ? icon(name) : '<img src="icon-192.png" alt="">'}</i><span><strong>${h(title)}</strong>${hint ? `<small>${h(hint)}</small>` : ''}</span></li>`).join('')}</ol>
      <button class="wide soft" data-do="have_app">${icon('check')}${h('app_have')}</button>`}`;
  const s = sheet(view(), { get_now: () => { s.close(); getApp(); }, have_app: () => { s.close(); done(); } }, { onClose: () => { waiting = null; } });
  waiting = () => s.set(view());
}

export function watchApp() {
  if (S.api.preview) return;
  if (installed()) store.set(HAS, String(Date.now()));   // an app and its browser share what is kept here, so the browser knows too
  addEventListener('beforeinstallprompt', e => {
    e.preventDefault(); ask = e;
    if (Date.now() - has() > MONTH) { store.set(HAS, ''); draw(); }   // it was there, and somebody has taken it off since
    waiting?.();
  });
  addEventListener('appinstalled', done);
  navigator.getInstalledRelatedApps?.().then(list => list.length && done()).catch(() => {});
}
