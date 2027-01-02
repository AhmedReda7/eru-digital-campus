// Packs the site for its visitors into site/: one script, one style sheet and the lines, under names that change with what is in them.
// A phone keeps those for good and asks only for the page itself, so opening the site again costs next to nothing.
import { build, transform } from 'esbuild';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync, rmSync, cpSync } from 'node:fs';

const OUT = 'site', TARGET = ['chrome95', 'safari15.4', 'firefox100'];
rmSync(OUT, { recursive: true, force: true }); mkdirSync(`${OUT}/assets`, { recursive: true });
const read = file => readFileSync('public/' + file, 'utf8');
const keep = (name, ext, text) => { const file = `assets/${name}-${createHash('sha256').update(text).digest('hex').slice(0, 10)}.${ext}`; writeFileSync(`${OUT}/${file}`, text); return file; };
const small = async (text, loader = 'js') => (await transform(text, { loader, minify: true, target: TARGET, charset: 'utf8' })).code;

// What is fetched only when it is needed.
const library = keep('library', 'json', JSON.stringify({ quotes: JSON.parse(read('quotes.json')), moments: JSON.parse(read('moments.json')), people: JSON.parse(read('people.json')) }));
const reader = keep('reader', 'js', await small(read('vendor/jsqr.js')));
const apart = async name => keep(name, 'js', (await build({ entryPoints: [`public/${name}.js`], bundle: true, format: 'esm', minify: true, write: false, charset: 'utf8', target: TARGET })).outputFiles[0].text);
const pdf = await apart('readpdf'), snow = await apart('snow');
// A part that did not arrive is asked for under a new address the next time, since a browser may remember that the old one failed.
const packed = { name: 'packed', setup: b => b.onLoad({ filter: /public[\\/]assets\.js$/ }, () => ({ contents: `export const library = () => fetch('${library}').then(r => r.json()); export const READER = '${reader}';
  let tries = 0; const part = name => { const from = './' + name + (tries ? '?' + tries : ''); return import(from).catch(e => { tries++; throw e; }); };
  export const pdfReader = () => part('${pdf.slice(7)}'), snow = () => part('${snow.slice(7)}');` })) };

const code = (await build({ entryPoints: ['public/remote.js'], bundle: true, format: 'iife', minify: true, write: false, charset: 'utf8', target: TARGET, plugins: [packed] })).outputFiles[0].text;
const app = keep('app', 'js', await small(read('vendor/qrcode.js')) + code), theme = keep('theme', 'js', await small(read('theme.js')));
const style = keep('style', 'css', await small(['fonts.css', 'style.css', 'looks.css', 'wide.css'].map(read).join('\n'), 'css'));
cpSync('public/fonts', `${OUT}/assets/fonts`, { recursive: true });
for (const file of ['sw.js', 'manifest.webmanifest', 'offline.html', 'icon-192.png', 'icon-512.png', 'badge.png', 'licenses']) cpSync('public/' + file, `${OUT}/${file}`, { recursive: true });

// The page names the packed files in place of the ones it was written with.
const swaps = [[/<script src="theme\.js"><\/script>/, `<script src="${theme}"></script>`], [/<link rel="stylesheet" href="fonts\.css">\n/, ''], [/<link rel="stylesheet" href="looks\.css">\n/, ''], [/<link rel="stylesheet" href="wide\.css">\n/, ''],
  [/href="style\.css"/, `href="${style}"`], [/<script src="vendor\/qrcode\.js"><\/script>\n/, ''], [/<script type="module" src="remote\.js"><\/script>/, `<script defer src="${app}"></script>`]];
const page = swaps.reduce((html, [from, to]) => { if (!from.test(html)) throw new Error(`not in index.html: ${from}`); return html.replace(from, () => to); }, read('index.html'));
writeFileSync(`${OUT}/index.html`, page);
console.log([app, style, theme, library, reader, pdf, snow].map(f => `${f} ${Math.round(readFileSync(`${OUT}/${f}`).length / 1024)} KB`).join('\n'));
