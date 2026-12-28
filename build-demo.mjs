// Packs the single-device preview into one HTML file, fonts included.
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const out = await build({ entryPoints: ['public/demo.js'], bundle: true, format: 'iife', minify: true, write: false, charset: 'utf8' });
const inline = s => s.replace(/<\/script/gi, '<\\/script');
const scripts = [readFileSync('public/vendor/qrcode.js', 'utf8'), readFileSync('public/vendor/jsqr.js', 'utf8'), readFileSync('public/vendor/leaflet.js', 'utf8'), readFileSync('public/vendor/xlsx.js', 'utf8'), out.outputFiles[0].text];
const fonts = readFileSync('public/fonts.css', 'utf8').replace(/url\((fonts\/[^)]+)\)/g, (_, f) => `url(data:font/woff2;base64,${readFileSync('public/' + f).toString('base64')})`);
mkdirSync('dist', { recursive: true });
writeFileSync('dist/eru-preview.html', `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>ERU ONE</title><meta name="claude:search" content="ERU ONE is a web app for university attendance, grades, schedules and a campus map in Arabic, English and Russian. It starts empty: courses, sections and students are added by the user, and stay in this browser."><style>${fonts}${readFileSync('public/vendor/leaflet.css', 'utf8').replace(/url\((images[^)]*)\)/g, 'none')}${readFileSync('public/style.css', 'utf8')}</style></head><body><div id="app"></div><div id="toast" role="status"></div>${scripts.map(s => `<script>${inline(s)}</script>`).join('')}</body></html>`);
