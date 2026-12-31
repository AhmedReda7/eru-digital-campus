// Account: reminders, language, sign out.
import { S, on, t, h, esc, icon, bdi, call, pick, confirmSheet, restart, topbar, row, avatar, store } from '../ui.js';
import { setNotify } from '../notify.js';

const LANGS = [['ar', 'العربية'], ['en', 'English'], ['ru', 'Русский']];
export async function account() {
  const me = S.me;
  on.notify = async b => { if (await setNotify(!S.me.notify)) S.render(); else b.blur(); };
  on.language = async () => {
    const lang = await pick(t('language'), LANGS, S.lang);
    if (!lang || lang === S.lang) return;
    S.lang = lang; store.set('lang', lang); await call('setPrefs', { lang }); S.render();
  };
  on.logout = async () => {
    if (!await confirmSheet(t('logout_ask'), t('logout'), true)) return;
    await S.api.logout(); S.me = null; document.getElementById('toast').className = ''; restart();
  };
  on.wipe = async () => { if (await confirmSheet(t('wipe_ask'), t('wipe'), true)) { S.api.wipe(); S.me = null; restart(); } };
  const apple = /iphone|ipad|ipod/i.test(navigator.userAgent) && !matchMedia('(display-mode: standalone)').matches;
  return `${topbar(h('account'))}
    <section class="hero">${avatar(me.name, 'xl')}<h2>${bdi(me.name)}</h2><p><bdi dir="ltr">${esc(me.email)}</bdi></p>${me.studentId ? `<p class="id"><bdi dir="ltr">${esc(me.studentId)}</bdi></p>` : ''}</section>
    <div class="list">
      ${row({ lead: `<i class="bubble b1">${icon('bell')}</i>`, title: h('notifications'), sub: h('notify_hint'), end: `<span class="switch ${me.notify ? 'on' : ''}"><i></i></span>`, attrs: `data-do="notify" role="switch" aria-checked="${me.notify}"`, i: 0 })}
      ${row({ lead: `<i class="bubble b2">${icon('globe')}</i>`, title: h('language'), end: `<em>${esc(LANGS.find(l => l[0] === S.lang)[1])}</em>${icon('next')}`, attrs: 'data-do="language"', i: 1 })}
    </div>
    ${apple && !S.api.preview ? `<p class="note">${h('ios_hint')}</p>` : ''}
    <button class="wide soft red" data-do="logout">${icon('exit')}${h('logout')}</button>
    ${S.api.preview ? `<p class="fine">${h('preview_note')}</p><button class="link" data-do="wipe">${h('wipe')}</button>` : ''}
    <p class="fine">${h('unofficial')}</p>`;
}
