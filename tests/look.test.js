// The look the owner asked for: one family of icons, flat colours, and no blue or violet anywhere.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { icon } from '../public/icons.js';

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
      names.forEach(n => asked.add(n));
      if (/, true$/.test(args.trim())) names.forEach(n => solid.add(n));
    }
    for (const [, name] of code.matchAll(/\bic(?:on)?: '(\w+)'/g)) asked.add(name);
  }
  // The ones that are looked up in a table: kinds of period, tabs, looks.
  for (const [, table] of read('views/schedule.js').matchAll(/const ICONS = \{([^}]*)\}/g)) for (const [, name] of table.matchAll(/'(\w+)'/g)) { asked.add(name); solid.add(name); }
  for (const [, name] of read('app.js').matchAll(/\['[a-z]+', '\w+', '([a-z]+)'\]/g)) { asked.add(name); if (name !== 'user') solid.add(name); }   // your own picture stands for `user`
  for (const [, name] of read('views/account.js').matchAll(/\['\w*', '(\w+)', '\w+'\]/g)) asked.add(name);
  assert.ok(asked.size > 35, `only ${asked.size} icons found: has the way they are written changed?`);
  assert.deepEqual([...asked].filter(n => !drawn(n)), []);
  assert.deepEqual([...solid].filter(n => icon(n, true) === icon(n)), []);
});

test('colours are flat, and none is blue or violet', () => {
  const css = read('style.css');
  const gradients = css.split('\n').filter(line => /gradient\(/.test(line));
  assert.ok(gradients.every(line => line.startsWith('.wheel ')), 'only the time wheel fades, at its two ends');
  for (const file of ['style.css', 'offline.html', ...scripts.filter(f => f !== 'workbook.js' && f !== 'xlsx.js')]) {   // the sheet keeps the department's own colours
    for (const [hex] of read(file).matchAll(/#(?:[0-9a-f]{6}|[0-9a-f]{3})\b/gi)) {
      const wide = hex.length === 4 ? [...hex.slice(1)].map(c => c + c).join('') : hex.slice(1), [r, g, b] = [0, 2, 4].map(i => parseInt(wide.slice(i, i + 2), 16));
      const top = Math.max(r, g, b), low = Math.min(r, g, b);
      if (top - low < 24) continue;   // black, white and the greys between them
      const hue = (60 * (top === r ? (g - b) / (top - low) : top === g ? 2 + (b - r) / (top - low) : 4 + (r - g) / (top - low)) + 360) % 360;
      assert.ok(hue < 190 || hue > 320, `${file} uses ${hex}, which is blue or violet`);
    }
  }
});
