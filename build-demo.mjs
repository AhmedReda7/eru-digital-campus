// Packs the single-device preview into one HTML file, fonts included.
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const out = await build({ entryPoints: ['preview/demo.js'], bundle: true, format: 'iife', minify: true, write: false, charset: 'utf8' });
const inline = s => s.replace(/<\/script/gi, '<\\/script');
const scripts = [readFileSync('public/vendor/qrcode.js', 'utf8'), readFileSync('public/vendor/jsqr.js', 'utf8'), out.outputFiles[0].text];
const data = (file, type) => `data:${type};base64,${readFileSync('public/' + file).toString('base64')}`;
const fonts = readFileSync('public/fonts.css', 'utf8').replace(/url\((fonts\/[^)]+)\)/g, (_, f) => `url(${data(f, 'font/woff2')})`);
const style = readFileSync('public/style.css', 'utf8').replace('url(campus.jpg)', `url(${data('campus.jpg', 'image/jpeg')})`);
mkdirSync('dist', { recursive: true });
const page = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><title>Egyptian Russian University</title><script>${inline(readFileSync('public/theme.js', 'utf8'))}</script><meta name="claude:search" content="Egyptian Russian University: a mobile-style web app where teaching assistants keep their timetable, record attendance by ID or QR and enter scores, and students see their timetable, their QR code and their own grades, in Arabic, English and Russian. This preview holds made-up trial data in the browser and is not an official university system."><style>${fonts}${style}</style></head><body><div id="app"></div><div id="toast" role="status"></div>${scripts.map(s => `<script>${inline(s)}</script>`).join('')}</body></html>`;
writeFileSync('dist/eru-preview.html', page);
writeFileSync('dist/index.html', page);
console.log('dist/index.html', Math.round(page.length / 1024), 'KB');
