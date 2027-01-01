// What the owner asked of the looks: one family of icons, flat colours, blue in the university's own colours alone, and words that can be read in each of them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { icon } from '../public/icons.js';
import { LOOKS as OFFERED } from '../public/core.js';

const folder = path => new URL(`../public/${path}`, import.meta.url);
const read = file => readFileSync(folder(file), 'utf8');
const scripts = [...readdirSync(folder('')).filter(f => f.endsWith('.js')), ...readdirSync(folder('views')).map(f => `views/${f}`)];
const drawn = (name, solid) => !icon(name, solid).includes('undefined');

test('every icon a screen asks for is drawn, and what is chosen has a solid one', () => {
  const asked = new Set(), solid = new Set();
  for (const file of scripts) {
    const code = read(file);
    for (const [, args] of code.matchAll(/\b(?:icon|ring|empty)\(([^()]*)/g)) {
      const names = [...args.replace(/=== '\w+'/g, '').matchAll(/'(\w+)'/g)].map(m => m[1]);
      names.forEach(n => (/, true$/.test(args.trim()) ? solid : asked).add(n));
    }
    for (const [, name] of code.matchAll(/\bic(?:on)?: '(\w+)'/g)) asked.add(name);
    for (const [, name] of code.matchAll(/\bcard\('\w+', '(\w+)'/g)) asked.add(name);
    for (const [, name] of code.matchAll(/\[\['(\w+)', '(?:ios|app)_\w+'/g)) asked.add(name);
  }
  // The ones that are looked up in a table: kinds of period, tabs, looks.
  for (const [, table] of read('views/schedule.js').matchAll(/const ICONS = \{([^}]*)\}/g)) for (const [, name] of table.matchAll(/'(\w+)'/g)) { asked.add(name); solid.add(name); }
  for (const [, name] of read('ui.js').match(/const TABS = \{[^]*?\n\};/)[0].matchAll(/\['[a-z]+', '\w+', '([a-z]+)'\]/g)) { asked.add(name); if (name !== 'user') solid.add(name); }   // your own picture stands for `user`
  for (const [, name] of read('views/looks.js').matchAll(/\['\w*', '(\w+)', '\w+'\]/g)) asked.add(name);
  for (const [, name] of read('contact.js').matchAll(/\{ ic: '(\w+)', box:/g)) solid.add(name);
  assert.ok(asked.size > 35, `only ${asked.size} icons found: has the way they are written changed?`);
  assert.deepEqual([...asked].filter(n => !drawn(n)), []);
  assert.deepEqual([...solid].filter(n => !drawn(n, true) || icon(n, true) === icon(n)), []);
});

const wide = hex => hex.length < 6 ? [...hex.slice(1, 4)].map(c => c + c).join('') : hex.slice(1, 7);
const rgb = hex => [0, 2, 4].map(i => parseInt(wide(hex).slice(i, i + 2), 16));
const hueOf = hex => {
  const [r, g, b] = rgb(hex), top = Math.max(r, g, b), low = Math.min(r, g, b);
  return top - low < 24 ? null : (60 * (top === r ? (g - b) / (top - low) : top === g ? 2 + (b - r) / (top - low) : 4 + (r - g) / (top - low)) + 360) % 360;   // null: black, white and the greys between them
};
const colours = text => [...text.matchAll(/#(?:[0-9a-f]{6}(?:[0-9a-f]{2})?|[0-9a-f]{3,4})\b/gi)].map(m => m[0]);
const style = read('style.css'), looks = read('looks.css'), room = read('wide.css'), [moscow, badr] = looks.split(/(?=\/\* =+ Badr)/);

test('blue belongs to the flag alone, and violet is nowhere', () => {
  // The department's own colours are in the sheet, and the flag's are in the look called Moscow, on the picture of a student's code and on the timetables that are saved.
  const plain = { 'style.css': style, 'looks.css, Badr': badr, 'wide.css': room, ...Object.fromEntries(['offline.html', ...scripts.filter(f => !['workbook.js', 'xlsx.js', 'codes.js', 'timetable.js'].includes(f))].map(f => [f, read(f)])) };
  for (const [file, text] of Object.entries(plain)) for (const hex of colours(text)) { const hue = hueOf(hex); assert.ok(hue === null || hue < 190 || hue > 320, `${file} uses ${hex}, which is blue or violet`); }
  for (const hex of colours(moscow + read('codes.js') + read('timetable.js'))) { const hue = hueOf(hex); assert.ok(hue === null || hue < 232 || hue > 320, `${hex} is violet`); }
});

test('colours are flat: where a gradient is used, its parts meet at a hard edge', () => {
  // Only the time wheel fades, at its two ends. The days off are hatched in every look, and the flag and the rings are in the other two.
  for (const line of [...style.split('\n').filter(l => !l.startsWith('.wheel ')), ...looks.split('\n'), ...room.split('\n')].filter(l => /gradient\(/.test(l))) {
    const left = line.replace(/(?:-webkit-)?mask: [^;]+;/g, '').replace(/linear-gradient\(var\(--bg\), var\(--bg\)\)/g, '');
    for (const [, again, inside] of left.matchAll(/(repeating-)?(?:linear|conic|radial)-gradient\(((?:[^()]|\([^()]*\))*)\)/g)) {
      const stops = inside.split(/,(?![^(]*\))/).slice(1).map(x => x.trim());
      // Each part starts at 0, which is where the one before it ended, and only the last may leave its end out. One that repeats says where it starts over.
      assert.ok(stops.length > 1 && stops.every((x, i) => (i === stops.length - 1 && !again ? / 0$/ : / 0 [\d.]+(?:%|deg|px)$/).test(x)), line);
    }
  }
});

// Each look with its names filled in, as the page would have them.
const names = (css, rule) => { const at = css.indexOf(`${rule} {`); assert.ok(at >= 0, rule); return Object.fromEntries([...css.slice(at, css.indexOf('\n}', at)).matchAll(/--([\w-]+): ([^;]+);/g)].map(m => [m[1], m[2]])); };
const base = names(style, ':root, [data-look=cairo]'), night = names(style, '.dark');
const LOOKS = { cairo: [base, { ...base, ...night }] };
for (const look of ['moscow', 'badr']) { const day = names(looks, `[data-look=${look}]`), dark = names(looks, `.dark[data-look=${look}]`); LOOKS[look] = [{ ...base, ...day }, { ...base, ...day, ...dark }]; }

test('every look is whole by itself, so a small picture of it owes nothing to the page around it', () => {
  const needed = Object.keys(night).filter(k => !['on-pick'].includes(k));
  for (const look of ['moscow', 'badr']) {
    const day = names(looks, `[data-look=${look}]`), dark = names(looks, `.dark[data-look=${look}]`);
    assert.deepEqual(needed.filter(k => !day[k]), [], `${look}, light`);
    assert.deepEqual(needed.filter(k => !dark[k] && !['on-accent', 'on-hot'].includes(k)), [], `${look}, dark`);
  }
  assert.deepEqual([...OFFERED].sort(), Object.keys(LOOKS).sort());
  // What the phone paints around the page goes on from the page's own colour.
  for (const [, look, day, dark] of read('theme.js').matchAll(/(\w+): \['(#\w+)', '(#\w+)'\]/g)) assert.deepEqual([day, dark].map(wide), LOOKS[look].map(t => wide(t.bg)), look);
});

test('words can be read in every look, by day and by night', () => {
  const light = c => { const [r, g, b] = rgb(c).map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
  const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
  const pairs = [...['bg', 'fill', 'up', 'up-fill'].flatMap(on => ['ink', 'muted', 'hot-ink', 'red', 'green', 'amber'].map(ink => [ink, on])), ['on-accent', 'accent'], ['on-pick', 'pick'], ['on-hot', 'hot'], ['#fff', 'bad'], ['#fff', 'ok'], ['ink', 'warn'], ['amber', 'warn'], ['bg', 'ink']];
  const own = { cairo: [], moscow: [['blue', 'bg'], ['on-tint', 'tint'], ['#fff', 'accent']], badr: [['#fff', 'night'], ['#10241d', 'moon'], ['accent', 'bg']] };
  for (const [look, both] of Object.entries(LOOKS)) both.forEach((t, k) => {
    for (const [ink, on] of [...pairs, ...own[look]]) { const c = contrast(ink[0] === '#' ? ink : t[ink], t[on]); assert.ok(c >= 4.5, `${look}, ${k ? 'dark' : 'light'}: ${ink} on ${on} is ${c.toFixed(2)}`); }
  });
  for (const [, hex] of style.matchAll(/\.c\d \{ --c: (#\w+);/g)) assert.ok(contrast('#fff', hex) >= 4.5, hex);
});

test('what a tablet and a computer do differently never reaches a phone', () => {
  // Every rule of wide.css stands inside one for the width, and the script that lays out the week draws the line at the same place.
  const bare = room.replace(/\/\*[^]*?\*\//g, '').split(/\n(?=@)/).map(x => x.trim()).filter(Boolean);
  for (const part of bare) assert.match(part, /^@(?:media \(min-width: (?:720|960|1240)px\)|keyframes dialog)/, part.slice(0, 80));
  assert.match(read('ui.js'), /roomy = matchMedia\('\(min-width: 720px\)'\)/);
  assert.ok(!/\(min-width/.test(style + looks));
  for (const page of ['../public/index.html', '../build-demo.mjs']) assert.match(readFileSync(new URL(page, import.meta.url), 'utf8'), /style\.css[^]*looks\.css[^]*wide\.css/);
});
