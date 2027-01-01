// The site on Vercel, shared by the page's calls (index.js) and the clock (clock.js). A file that starts with _ is not a function of its own.
// There is nothing to set up in Vercel, and no key or password is written anywhere. Vercel signs a token that says which project is asking;
// the door beside the database (db/door.ts) checks it and hands over the key to the database, which stays in memory here.
import pg from 'pg';
import { readFileSync } from 'node:fs';
import { send } from '@vercel/queue';
import { getVercelOidcToken } from '@vercel/oidc';
import { createHandler } from '../server.js';
import { pgStore } from '../store.js';
import { AppError } from '../public/core.js';

const PROJECT = 'fkaeewcvjnrqeqwuxjkp';   // the Supabase project: its name on the internet, not a secret
// The real site, and trial copies of it, which have a place of their own in the database and cannot reach the real one.
const schema = { production: 'campus', preview: 'campus_check' }[process.env.VERCEL_ENV];

async function key() {
  const r = await fetch(`https://${PROJECT}.supabase.co/functions/v1/door`, { method: 'POST', headers: { 'x-site-token': await getVercelOidcToken() }, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`door ${r.status}`);
  return (await r.json()).key;
}
const pool = schema ? new pg.Pool({
  host: 'aws-0-eu-central-1.pooler.supabase.com', port: 6543, database: 'postgres', user: `${schema}_site.${PROJECT}`,
  password: () => key().catch(key),   // once more if it fails
  ssl: { ca: readFileSync(new URL('../db/supabase-ca.crt', import.meta.url), 'utf8') },
  max: 2, idleTimeoutMillis: 30_000, connectionTimeoutMillis: 20_000,
}) : null;
pool?.on('error', e => console.error('database', e.message));   // a line that was cut while nobody used it
// A line may also have been cut while this copy of the site slept. Looking again, on another one, does no harm; a change is never sent twice.
const LOOKS = /\.(look|picture|history)\(/;
async function query(text, values) {
  if (!pool) throw new AppError('setup');   // on a computer of one's own, or before the database is there
  if (!LOOKS.test(text)) return pool.query({ text, values, query_timeout: 20_000 });
  try { return await pool.query({ text, values, query_timeout: 5000 }); }
  catch (e) { if (e.severity) throw e; console.error('once more', e.message); return pool.query({ text, values, query_timeout: 15_000 }); }
}

// Reminders ring through Vercel's own message queue: a message that is delivered at the minute it is needed, part of the free plan, with nothing else to set up.
// A message goes back to the copy of the site that sent it, so each copy has its own name.
const HOUR = 3600, clock = {
  id: process.env.VERCEL_DEPLOYMENT_ID || 'vercel',
  ring: at => { const wait = Math.max(0, Math.ceil((at - Date.now()) / 1000)); return send('clock', { at }, { delaySeconds: wait, retentionSeconds: wait + HOUR }); },
};
export const trial = pgStore(query, { schema });
export const site = createHandler({ store: trial, clock });
