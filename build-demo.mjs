// Packs the offline demo into one HTML file.
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const out = await build({ entryPoints: ['public/demo.js'], bundle: true, format: 'iife', minify: true, write: false, charset: 'utf8' });
const inline = s => s.replace(/<\/script/gi, '<\\/script');
const scripts = [readFileSync('public/vendor/qrcode.js', 'utf8'), readFileSync('public/vendor/jsqr.js', 'utf8'), out.outputFiles[0].text];
mkdirSync('dist', { recursive: true });
writeFileSync('dist/eru-demo.html', `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>ERU Digital Campus — demo</title><meta name="claude:search" content="A demo web app for university attendance and grades in Arabic, English and Russian. Teaching assistants record attendance and scores; students see their own results. All data is fictional."><style>${readFileSync('public/style.css', 'utf8')}</style></head><body><div id="app"></div><div id="toast" role="status"></div>${scripts.map(s => `<script>${inline(s)}</script>`).join('')}</body></html>`);
