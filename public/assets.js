// The large files that are fetched only when they are needed. On the built site this file is another one, with the packed files by their names (see build-site.mjs).
const json = name => fetch(name).then(r => r.json());
export const library = async () => { const [quotes, moments, people] = await Promise.all(['quotes.json', 'moments.json', 'people.json'].map(json)); return { quotes, moments, people }; };
export const READER = 'vendor/jsqr.js';
// Parts of the site that most visits do without: what reads a PDF, and the snow.
export const pdfReader = () => import('./readpdf.js');
export const snow = () => import('./snow.js');
