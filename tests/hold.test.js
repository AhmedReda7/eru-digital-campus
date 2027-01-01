import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { TIPS } from '../public/tips.js';

const root = new URL('../public/', import.meta.url);
const read = file => readFileSync(new URL(file, root), 'utf8');
const views = readdirSync(new URL('views/', root)).map(f => `views/${f}`), source = [...views, 'ui.js', 'contact.js', 'photo.js', 'quote.js', 'app.js', 'intro.js', 'codes.js', 'notify.js', 'getapp.js'].map(f => [f, read(f)]);
const known = new Set(source.flatMap(([, s]) => [...s.matchAll(/\btell\.(\w+) = /g)].map(m => m[1])));
// The words a key can turn into: either itself, or the choices inside its template.
const keys = value => value.includes('${') ? [...value.matchAll(/[?:] '(\w+)'/g)].map(m => m[1]) : [value];

test('both languages say something about the same things', () => {
  assert.deepEqual(Object.keys(TIPS.ar).sort(), Object.keys(TIPS.en).sort());
  for (const [key, text] of Object.entries(TIPS.ar)) assert.ok(/[\u0600-\u06ff]/.test(text) && /^[^\u0600-\u06ff]+$/.test(TIPS.en[key]), key);
});

test('every control on every screen has something to say when it is held', () => {
  let seen = 0;
  for (const [file, s] of source) for (const [, before, action, after] of s.matchAll(/<([^<>]*?)data-do="([^"]+)"((?:[^<>]|=>)*)/g)) {
    const own = (before + after).match(/data-tip="((?:\$\{[^}]*\}|[^"])+)"/)?.[1] ?? action;
    if (own.startsWith('daytype_') || own.startsWith('look_')) continue;   // checked below, by value
    for (const key of keys(own)) { seen++; assert.ok(TIPS.ar[key] || known.has(key) || known.has(action), `${file}: data-do="${action}" (${key})`); }
  }
  assert.ok(seen > 50, `only ${seen} controls were found`);
  for (const key of ['daytype_work', 'daytype_off', 'daytype_research', 'look_light', 'look_dark', 'look_system']) assert.ok(TIPS.ar[key], key);
});

test('every page, signed in or not, ends with the line that tells of it', () => {
  for (const file of ['app.js', 'views/auth.js']) assert.equal(read(file).split('${foot()}').length, 2, file);
  assert.match(read('ui.js'), /foot = \(\) => `<div class="foot">\$\{holdHint\(\)\}/);
});

test('every page, signed in or not, has the way to the app, and the app can be found on a device that has it', () => {
  for (const file of ['app.js', 'views/auth.js']) assert.equal(read(file).split('${appLink()}').length, 2, file);
  const { id, start_url, related_applications: [own] } = JSON.parse(read('manifest.webmanifest')), home = read('index.html').match(/property="og:url" content="([^"]+)"/)[1];
  assert.deepEqual([own.platform, new URL(own.id).href, new URL(own.url, home).href, new URL(start_url, home).href], ['webapp', new URL(id, home).href, `${home}manifest.webmanifest`, home]);
});

test('a doctor comes first where somebody says who they are', () => {
  const order = [...read('views/auth.js').match(/who_are_you[^\n]*/)[0].matchAll(/\$\{(?:STUDENTS \? )?role\('(\w+)'/g)].map(m => m[1]);
  assert.deepEqual(order, ['dr', 'ta', 'student']);
});

test('so does every link inside the site, and every page', () => {
  const pages = [...read('app.js').matchAll(/(\w+): \{ view: /g)].map(m => m[1]);
  assert.ok(pages.length > 7);
  for (const page of pages) assert.ok(TIPS.ar[`page_${page}`], page);
  const links = new Set(source.flatMap(([, s]) => [...s.matchAll(/href="#\/(\w+)/g)].map(m => m[1])));
  for (const page of links) assert.ok(TIPS.ar[`go_${page}`] || page === 'courses', page);
  for (const key of ['go_home', 'go_courses_ta', 'go_courses_student', 'go_new_ta', 'go_new_student', 'back']) assert.ok(TIPS.ar[key], key);
});
