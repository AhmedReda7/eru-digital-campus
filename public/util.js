export const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Cells starting with = + - @ are prefixed so spreadsheets do not run them as formulas.
export const csv = rows => '\ufeff' + rows.map(r => r.map(v => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; }).join(',')).join('\r\n');
// An iPad calls itself a Mac, but no Mac has a touch screen.
export const onApple = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (/macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
// Opened from its icon on the home screen, not in a browser tab.
export const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
// Four kinds of line: a hard moment in someone's life, a saying by Ronaldo, one by a founder, and every other quotation.
const OWN = ['Cristiano Ronaldo', 'Entrepreneurs'];
export const kindOf = x => x.person ? 'Moments' : OWN.includes(x.category) ? x.category : 'Quotations';
export const speaker = x => x.person || x.author;
// A line not seen yet, of another kind and about another person than the last one while there is a choice. Once all of `lines` have been seen they start over.
export function pickLine(lines, seen, random = Math.random) {
  const active = lines.filter(x => x.is_active), last = active.find(x => x.id === seen.at(-1));
  let left = active.filter(x => !seen.includes(x.id));
  if (!left.length) { seen = seen.filter(id => !active.some(x => x.id === id)); left = active.filter(x => x !== last || active.length === 1); }
  const prefer = keep => { const rest = left.filter(keep); if (rest.length) left = rest; };
  if (last) { prefer(x => speaker(x) !== speaker(last)); prefer(x => kindOf(x) !== kindOf(last)); }
  const any = list => list[Math.floor(random() * list.length)], kind = any([...new Set(left.map(kindOf))]), line = any(left.filter(x => kindOf(x) === kind));
  return { line, seen: [...seen, line.id] };
}
const article = (lang, title) => `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(title.replaceAll(' ', '_'))}`;
// Someone's name in the language of the screen, and where to read about them: Wikipedia in that language, else in English, else pictures of them.
export function personOf(name, people, lang) {
  const p = people[name] || {}, own = p['wiki_' + lang];
  return {
    name: lang === 'ar' && p.name_ar || name, role: p['role_' + lang] || '', article: !!(own || p.wiki_en),
    href: own ? article(lang, own) : p.wiki_en ? article('en', p.wiki_en) : `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(name)}`,
  };
}

// How a student reads an assistant's name. Whoever wrote a title of their own keeps it.
export const eng = name => /^(?:eng|dr|prof)\b/i.test(name) ? name : `Eng. ${name}`;
// The code inside a course's link, or inside the whole message that carries the link.
export const codeIn = text => text.match(/#\/join\/(\w+)/)?.[1];
