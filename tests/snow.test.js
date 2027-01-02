// The snow of New Year: when it falls, for whom, and that what is wiped off is what was there.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pile, add, take, level, weight, depth, sizeOf } from '../public/snow.js';
import { winterOf } from '../public/util.js';
import { STRINGS, translate, speak, solemn } from '../public/i18n.js';
import { TIPS } from '../public/tips.js';

test('it snows from 20 December to 15 January, and comes back by itself', () => {
  const on = (y, m, d) => winterOf(new Date(y, m - 1, d));
  assert.deepEqual([on(2026, 12, 19), on(2026, 12, 20), on(2027, 1, 1), on(2027, 1, 15), on(2027, 1, 16), on(2027, 7, 1), on(2027, 12, 31)], [0, 2027, 2027, 2027, 0, 0, 2028]);
});

test('snow that lies is neither made nor lost by moving it', () => {
  const p = pile(400, 26);
  add(p, 200, 500, 30, true); assert.ok(Math.abs(weight(p) - 500) < 1);
  const high = depth(p, 200); for (let i = 0; i < 400; i++) level(p);
  assert.ok(Math.abs(weight(p) - 500) < 1 && depth(p, 200) < high);
  const part = take(p, 0, 200), rest = take(p, 200, 400);
  assert.ok(part > 0 && rest > 0 && Math.abs(part + rest - 500) < 1); assert.equal(weight(p), 0);
  // It gets no deeper by itself than it may, and least of all on a round corner.
  const box = pile(300, 10, 20); for (let i = 0; i < 3000; i++) add(box, i % 300, 40);
  assert.ok(Math.max(...box.h) <= 10 && box.h[0] === 0);
  assert.ok(sizeOf(100) < sizeOf(900) && sizeOf(1e9) === 48);
});

test('an office holder reads no jokes, and has no snow', () => {
  const vars = { n: 3, name: 'DS', what: 'x', list: 'x', names: 'x', id: '1', code: '1', link: 'x', course: 'x', title: 'x', line: 'x', time: 'x', max: 1, score: 1 };
  for (const title of ['vice', 'dean']) for (const woman of [false, true]) {
    const to = { name: 'سعيد', woman, doctor: true, title }; assert.ok(solemn(to));
    for (const lang of ['ar', 'en']) {
      for (const key of Object.keys(STRINGS[lang])) if (!/^(?:qr_warn|cheer_\d+)$/.test(key)) /* those are for students */ assert.doesNotMatch(translate(lang, key, vars, to), /\p{Extended_Pictographic}|معلش بقى/u, `${lang} ${key}`);
      for (const [key, v] of Object.entries(TIPS[lang])) assert.doesNotMatch(speak(lang, v, vars, to), /\p{Extended_Pictographic}/u, `${lang} tip ${key}`);
    }
  }
  assert.ok(!solemn({ name: 'x', doctor: true, title: 'prof' }) && !solemn({ name: 'x' }));
  assert.match(readFileSync(new URL('../public/app.js', import.meta.url), 'utf8'), /snows = \(\) => [^;,]*!serious\(\)/);
});
