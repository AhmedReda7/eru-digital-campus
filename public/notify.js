// Turning reminders on and off, and trying one.
import { S, t, h, icon, call, toast, banner, sheet } from './ui.js';
import { reminder, spokenTo } from './i18n.js';
import { DAYS, NAME } from './core.js';

// The next filled box of the timetable, to show what a reminder will look like.
export function nextSlot(me, now = new Date()) {
  const minutes = now.getHours() * 60 + now.getMinutes();
  for (let ahead = 0; ahead < 8; ahead++) {
    const day = (now.getDay() + ahead) % 7;
    if (!DAYS.includes(day) || me.days?.[day]) continue;
    for (const p of me.periods) {
      const slot = me.schedule[`${day}:${p.id}`];
      if (slot && slot.kind !== 'free' && (ahead || Number(p.from.slice(0, 2)) * 60 + Number(p.from.slice(3)) > minutes)) return { slot, from: p.from, left: 10 };
    }
  }
  return null;
}
// The preview has no real notifications, so it draws one.
function sample() {
  const next = nextSlot(S.me), note = next ? reminder(S.lang, next, spokenTo(S.me, S.lang)) : { title: NAME, body: t('notify_sample') };
  banner(note.title, note.body, t('notify_preview'));
}

// Whether this phone rings: the account's choice, and this phone's own permission.
export const ringing = () => S.me.notify && (S.api.push?.here() ?? true);

// An iPhone lets a site ring only when it is opened from its own icon on the home screen.
export function installSteps() {
  const steps = [[icon('share'), 1], [icon('add_box'), 2], ['<img src="icon-192.png" alt="">', 3], [icon('bell'), 4]];
  const s = sheet(`<h2>${h('ios_title')}</h2><p class="muted">${h('ios_why')}</p>
    <ol class="steps">${steps.map(([picture, n]) => `<li><i>${picture}</i><span><strong>${h('ios_' + n)}</strong><small>${h('ios_' + n + '_hint')}</small></span></li>`).join('')}</ol>
    <button class="wide primary" data-do="ok">${h('got_it')}</button>`, { ok: () => s.close() });
}
const explain = e => e.code === 'push_install' ? installSteps() : toast(t('e_' + (e.code || 'push_failed')), true);

export async function setNotify(want) {
  if (want) {
    try { await S.api.push?.enable(); }
    catch (e) { explain(e); return false; }
  } else await S.api.push?.disable().catch(() => {});
  if (!await call('setPrefs', { notify: want })) return false;
  S.me = await call('me') || S.me;
  if (want && S.api.preview) sample();
  else toast(t(want ? 'notify_on' : 'notify_off'));
  return true;
}

// A real notification to this phone, late enough to lock the screen first.
export async function tryOne() {
  if (S.api.preview) return sample();
  try {
    await S.api.push.enable();
    toast(t('try_wait'));
    await S.api.push.test();
    toast(t('try_sent'));
  } catch (e) { explain(e); }
}
