// The lines and stories someone kept, to read again whenever they like.
import { S, on, t, h, topbar, empty } from '../ui.js';
import { keptLines, keptCards, wireKept } from '../quote.js';

export async function kept() {
  const lines = S.me.kept.length ? await keptLines() : [];
  if (!lines) { S.lost = 'network'; return ''; }   // the library could not be read: the page says so, and opens when it can
  on.after = () => wireKept(lines);
  return `${topbar(h('kept'), { back: '#/account' })}${lines.length ? `<div class="kept">${keptCards(lines)}</div>` : empty('save', t('kept_none'))}`;
}
