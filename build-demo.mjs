// Packs the single-device preview into one HTML file, fonts included.
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const out = await build({ entryPoints: ['preview/demo.js'], bundle: true, format: 'iife', minify: true, write: false, charset: 'utf8' });
const inline = s => s.replace(/<\/script/gi, '<\\/script');
const scripts = [readFileSync('public/vendor/qrcode.js', 'utf8'), readFileSync('public/vendor/jsqr.js', 'utf8'), out.outputFiles[0].text];
const fonts = readFileSync('public/fonts.css', 'utf8').replace(/url\((fonts\/[^)]+)\)/g, (_, f) => `url(data:font/woff2;base64,${readFileSync('public/' + f).toString('base64')})`);
mkdirSync('dist', { recursive: true });
const page = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><title>ERU ONE</title><meta name="claude:search" content="ERU ONE is a mobile-style web app where teaching assistants keep their timetable, record attendance by ID or QR and enter scores, and students see their timetable, their QR code and their own grades, in Arabic, English and Russian. This preview holds made-up trial data in the browser."><style>${fonts}${readFileSync('public/style.css', 'utf8')}</style></head><body><div id="app"></div><div id="toast" role="status"></div>${scripts.map(s => `<script>${inline(s)}</script>`).join('')}</body></html>`;
writeFileSync('dist/eru-preview.html', page);
writeFileSync('dist/index.html', page);
console.log('dist/index.html', Math.round(page.length / 1024), 'KB');
