export const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Cells starting with = + - @ are prefixed so spreadsheets do not run them as formulas.
export const csv = rows => '\ufeff' + rows.map(r => r.map(v => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; }).join(',')).join('\r\n');
// An iPad calls itself a Mac, but no Mac has a touch screen.
export const onApple = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (/macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
// The winter it is now, called by the year that it brings in, or 0: it snows from 20 December to 15 January, by the clock of the phone (see snow.js).
export const winterOf = (now = new Date()) => { const day = (now.getMonth() + 1) * 100 + now.getDate(); return day >= 1220 ? now.getFullYear() + 1 : day <= 115 ? now.getFullYear() : 0; };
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

const GREAT = .85;   // the part of all marks that counts as very good
// What is praised: every item with its full mark, by name, or marks that are very good taken together.
export function praise(items) {
  const marked = items.filter(x => x.max && x.score !== null), full = marked.filter(x => x.score >= x.max), sum = key => marked.reduce((n, x) => n + x[key], 0);
  return { full, great: marked.length > 1 && sum('score') >= GREAT * sum('max') };
}
export const CLOSEST = 4;   // how far into a picture one may go
// What the frame shows of a picture: a square of it, from the whole of its short side down to a quarter of that, and never past an edge.
export function framing(w, tall) {
  const short = Math.min(w, tall), view = { zoom: 1, x: w / 2, y: tall / 2 };
  const side = () => short / view.zoom, within = (v, all) => Math.max(side() / 2, Math.min(all - side() / 2, v));
  const settle = () => { view.x = within(view.x, w); view.y = within(view.y, tall); };
  return {
    view,
    square: () => ({ x: view.x - side() / 2, y: view.y - side() / 2, side: side() }),
    zoom(to) { view.zoom = Math.max(1, Math.min(CLOSEST, to)); settle(); },
    // Moves the picture by a part of the frame.
    move(across, down) { view.x -= across * side(); view.y -= down * side(); settle(); },
  };
}

// The first letters of a name: of a person's first two words, and of every word of a course but the little ones, the way courses are shortened (OOP, DSA). "(trial)" is not a name.
const LITTLE = /^(?:an?|and|at|by|for|in|of|on|or|the|to|with)$/i;
// A doctor is the same person, with the same letters and the same colour, wherever the title stands in front of the name.
export const untitled = name => String(name || '?').trim().replace(/^(?:Prof\. )?Dr\. (?=\S)/, '');
export function initials(name, most = 2) {
  const words = untitled(name).split(/[\s/&_-]+/).filter(w => /^[\p{L}\p{N}]/u.test(w)), big = most > 2 ? words.filter(w => !LITTLE.test(w)) : words;
  return ((big.length ? big : words).slice(0, most).map(w => [...w][0]).join('') || [...String(name || '?').trim()][0]).toUpperCase();
}

// How a student reads an assistant's name. Whoever wrote a title of their own keeps it.
export const eng = name => /^(?:eng|dr|prof)\b/i.test(name) ? name : `Eng. ${name}`;
// The code inside a course's link, or inside the whole message that carries the link.
export const codeIn = text => text.match(/#\/join\/(\w+)/)?.[1];
