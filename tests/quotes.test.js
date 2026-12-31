import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pickQuote } from '../public/util.js';

const quotes = JSON.parse(readFileSync(new URL('../public/quotes.json', import.meta.url), 'utf8'));

test('every quotation is complete, said once, and honest about who said it', () => {
  assert.ok(quotes.length > 150);
  const bare = s => s.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, '');
  for (const key of [q => q.id, q => bare(q.quote_en), q => bare(q.quote_ar)]) assert.equal(new Set(quotes.map(key)).size, quotes.length);
  for (const q of quotes) {
    assert.deepEqual(Object.keys(q), ['id', 'quote_en', 'quote_ar', 'author', 'category', 'source', 'attribution_status', 'is_active'], String(q.id));
    assert.ok(q.author && /[a-z]/i.test(q.quote_en) && !/[\u0600-\u06ff]/.test(q.quote_en) && /[\u0600-\u06ff]/.test(q.quote_ar), String(q.id));
    assert.ok(['verified', 'unverified', 'disputed'].includes(q.attribution_status), String(q.id));
    if (q.attribution_status === 'verified') assert.ok(q.source, `${q.id} is called verified without a source`);
  }
});

test('a quotation does not come back before all have been seen, nor the same person twice running while there is a choice', () => {
  const by = (id, author, is_active = true) => ({ id, author, is_active });
  const few = [by(1, 'A'), by(2, 'A'), by(3, 'B'), by(4, 'C'), by(5, 'D', false)];
  for (let round = 0; round < 200; round++) {
    let seen = [];
    const got = [];
    for (let i = 0; i < 9; i++) { const next = pickQuote(few, seen); seen = next.seen; got.push(next.quote.id); }
    assert.deepEqual([...got.slice(0, 4)].sort(), [1, 2, 3, 4]);
    assert.deepEqual([...got.slice(4, 8)].sort(), [1, 2, 3, 4]);
    assert.ok(got.every((id, i) => id !== got[i - 1]));
  }
  assert.equal(pickQuote([by(1, 'A')], [1]).quote.id, 1); // only one to show
  assert.equal(pickQuote(few, [3, 4, 2]).quote.id, 1);
  assert.notEqual(pickQuote(few, [3, 1]).quote.author, 'A');
});
