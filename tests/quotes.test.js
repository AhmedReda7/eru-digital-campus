import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pickLine, personOf, speaker, kindOf } from '../public/util.js';

const read = name => JSON.parse(readFileSync(new URL(`../public/${name}.json`, import.meta.url), 'utf8'));
const quotes = read('quotes'), moments = read('moments'), people = read('people');
const arabic = /[\u0600-\u06ff]/, latin = /[a-z]/i;

test('every quotation is complete, said once, and honest about who said it', () => {
  assert.ok(quotes.length > 150);
  const bare = s => s.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, '');
  for (const key of [q => q.id, q => bare(q.quote_en), q => bare(q.quote_ar)]) assert.equal(new Set(quotes.map(key)).size, quotes.length);
  for (const q of quotes) {
    assert.deepEqual(Object.keys(q), ['id', 'quote_en', 'quote_ar', 'author', 'category', 'source', 'attribution_status', 'is_active'], String(q.id));
    assert.ok(q.author && /[a-z]/i.test(q.quote_en) && !/[\u0600-\u06ff]/.test(q.quote_en) && /[\u0600-\u06ff]/.test(q.quote_ar), String(q.id));
    assert.ok(['verified', 'unverified', 'disputed', 'lesson'].includes(q.attribution_status), String(q.id));
    if (q.attribution_status === 'verified') assert.ok(q.source, `${q.id} is called verified without a source`);
    // A lesson is drawn from a story and is nobody's words.
    if (q.attribution_status === 'lesson') assert.ok(!q.source && !/[“”"«»]/.test(q.quote_en + q.quote_ar), String(q.id));
  }
});

test('every hard moment is complete, has a source, and does not give away whose it is', () => {
  assert.ok(moments.length > 60);
  for (const key of ['id', 'text_en', 'text_ar']) assert.equal(new Set(moments.map(m => m[key])).size, moments.length);
  for (const m of moments) {
    assert.doesNotMatch(m.text_ar, /علشان|(^|[^ا-ي])ما [\u0621-\u0652]+ش([^ا-ي]|$)/, m.id);   // told the way people in Egypt write (docs/10-arabic.md)
    assert.deepEqual(Object.keys(m), ['id', 'person', 'text_en', 'text_ar', 'source', 'is_active'], m.id);
    assert.ok(m.source && latin.test(m.text_en) && !arabic.test(m.text_en) && arabic.test(m.text_ar), m.id);
    const words = `${m.person} ${people[m.person].name_ar}`.split(/[\s.]+/).filter(w => w.length > 3);
    for (const word of words) assert.ok(!new RegExp(`(^|[^\\p{L}])${word}($|[^\\p{L}])`, 'iu').test(`${m.text_en} ${m.text_ar}`), `${m.id} says ${word}`);
  }
});

test('everyone quoted has a name in both languages and a page to read, or pictures', () => {
  const named = new Set([...quotes, ...moments].map(speaker));
  assert.deepEqual([...named].sort(), Object.keys(people).sort());
  for (const name of named) {
    const ar = personOf(name, people, 'ar'), en = personOf(name, people, 'en');
    assert.ok(arabic.test(ar.name) && !latin.test(ar.name), name);
    assert.equal(en.name, name);
    assert.equal(!!people[name].role_ar, !!people[name].role_en, name);
    assert.match(en.href, en.article ? /^https:\/\/en\.wikipedia\.org\/wiki\/[^/?#\s]+$/ : /^https:\/\/www\.google\.com\/search\?tbm=isch&q=\S+$/);
    assert.match(ar.href, ar.article ? /^https:\/\/(ar|en)\.wikipedia\.org\/wiki\/[^/?#\s]+$/ : /^https:\/\/www\.google\.com\/search\?tbm=isch&q=\S+$/);
  }
  assert.equal(personOf('Cristiano Ronaldo', people, 'en').href, 'https://en.wikipedia.org/wiki/Cristiano_Ronaldo');
  assert.equal(decodeURIComponent(personOf('Cristiano Ronaldo', people, 'ar').href), 'https://ar.wikipedia.org/wiki/كريستيانو_رونالدو');
  assert.equal(personOf('Nobody Here', people, 'ar').name, 'Nobody Here');   // a new name works before it is added to the list
});

test('a line does not come back before all have been seen, nor the same person twice running while there is a choice', () => {
  const by = (id, author, is_active = true) => ({ id, author, is_active });
  const few = [by(1, 'A'), by(2, 'A'), by(3, 'B'), by(4, 'C'), by(5, 'D', false)];
  for (let round = 0; round < 200; round++) {
    let seen = [];
    const got = [];
    for (let i = 0; i < 9; i++) { const next = pickLine(few, seen); seen = next.seen; got.push(next.line.id); }
    assert.deepEqual([...got.slice(0, 4)].sort(), [1, 2, 3, 4]);
    assert.deepEqual([...got.slice(4, 8)].sort(), [1, 2, 3, 4]);
    assert.ok(got.every((id, i) => id !== got[i - 1]));
  }
  assert.equal(pickLine([by(1, 'A')], [1]).line.id, 1); // only one to show
  assert.equal(pickLine(few, [3, 4, 2]).line.id, 1);
  assert.notEqual(pickLine(few, [3, 1]).line.author, 'A');
});

test('Ronaldo, founders, hard moments and the other quotations take turns', () => {
  const all = [...quotes, ...moments], first = {};
  let seen = [], last = null;
  for (let i = 0; i < all.length; i++) {
    const next = pickLine(all, seen), left = all.filter(x => !seen.includes(x.id));
    if (last && left.some(x => kindOf(x) !== kindOf(last) && speaker(x) !== speaker(last))) assert.notEqual(kindOf(next.line), kindOf(last));
    if (last && left.some(x => speaker(x) !== speaker(last))) assert.notEqual(speaker(next.line), speaker(last));
    if (i < 100) first[kindOf(next.line)] = (first[kindOf(next.line)] || 0) + 1;
    seen = next.seen; last = next.line;
  }
  assert.equal(new Set(seen).size, all.length);
  assert.equal(Object.keys(first).length, 4);
  assert.ok(Object.values(first).every(n => n >= 12), JSON.stringify(first));   // about 25 each
});
