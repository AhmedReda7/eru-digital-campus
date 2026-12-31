export const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Cells starting with = + - @ are prefixed so spreadsheets do not run them as formulas.
export const csv = rows => '\ufeff' + rows.map(r => r.map(v => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; }).join(',')).join('\r\n');
// An iPad calls itself a Mac, but no Mac has a touch screen.
export const onApple = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (/macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
// Opened from its icon on the home screen, not in a browser tab.
export const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
// A quotation not seen yet, by someone other than the last one quoted while there is a choice. Once all have been seen it starts over.
export function pickQuote(quotes, seen, random = Math.random) {
  const active = quotes.filter(q => q.is_active), last = active.find(q => q.id === seen.at(-1));
  let left = active.filter(q => !seen.includes(q.id));
  if (!left.length) { seen = []; left = active.filter(q => q !== last || active.length === 1); }
  const others = left.filter(q => q.author !== last?.author), pool = others.length ? others : left;
  const quote = pool[Math.floor(random() * pool.length)];
  return { quote, seen: [...seen, quote.id] };
}
