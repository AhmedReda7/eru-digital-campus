// Turning reminders on and off.
import { S, t, call, toast, banner } from './ui.js';
import { reminder } from './i18n.js';
import { DAYS, NAME } from './core.js';

// The next filled box of the timetable, to show what a reminder will look like.
export function nextSlot(me, now = new Date()) {
  const minutes = now.getHours() * 60 + now.getMinutes();
  for (let ahead = 0; ahead < 8; ahead++) {
    const day = (now.getDay() + ahead) % 7;
    if (!DAYS.includes(day) || me.days?.[day]) continue;
    for (const p of me.periods) {
      const slot = me.schedule[`${day}:${p.id}`];
      if (slot && (ahead || Number(p.from.slice(0, 2)) * 60 + Number(p.from.slice(3)) > minutes)) return { slot, from: p.from, left: 10 };
    }
  }
  return null;
}

export async function setNotify(want) {
  if (want) {
    try { await S.api.push?.enable(); }
    catch (e) { toast(t('e_' + (e.code || 'push_denied')), true); return false; }
  } else await S.api.push?.disable().catch(() => {});
  if (!await call('setPrefs', { notify: want })) return false;
  S.me = await call('me') || S.me;
  if (want && S.api.preview) {
    const next = nextSlot(S.me);
    const note = next ? reminder(S.lang, next) : { title: NAME, body: t('notify_sample') };
    banner(note.title, note.body, t('notify_preview'));
  } else toast(t(want ? 'notify_on' : 'notify_off'));
  return true;
}
