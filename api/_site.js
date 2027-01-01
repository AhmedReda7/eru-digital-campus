// The site on Vercel, shared by the page's calls (index.js) and the clock (clock.js). A file that starts with _ is not a function of its own.
// There is nothing to set up in Vercel: no key and no password is written anywhere. Vercel signs a token that says which project is asking;
// the door beside the database (db/door.ts) checks it and hands over the key to the database, which stays in memory here.
import pg from 'pg';
import { readFileSync } from 'node:fs';
import { send } from '@vercel/queue';
import { attachDatabasePool } from '@vercel/functions';
import { getVercelOidcToken } from '@vercel/oidc';
import { createHandler } from '../server.js';
import { pgStore } from '../store.js';
import { AppError } from '../public/core.js';

const PROJECT = 'fkaeewcvjnrqeqwuxjkp', hosted = process.env.VERCEL_ENV === 'production' || process.env.VERCEL_ENV === 'preview';
const live = process.env.VERCEL_ENV === 'production', schema = live ? 'campus' : 'campus_check';   // a trial copy of the site has a place of its own
async function key() {
  const r = await fetch(`https://${PROJECT}.supabase.co/functions/v1/door`, { method: 'POST', headers: { 'x-site-token': await getVercelOidcToken() }, signal: AbortSignal.timeout(10_000) });
  if (!r.ok) throw new Error(`door ${r.status}`);
  return (await r.json()).key;
}
const pool = hosted ? new pg.Pool({
  host: 'aws-0-eu-central-1.pooler.supabase.com', port: 6543, database: 'postgres', user: `${schema}_site.${PROJECT}`, password: key,
  ssl: { ca: readFileSync(new URL('../db/supabase-ca.crt', import.meta.url), 'utf8') },
  max: 3, idleTimeoutMillis: 20_000, connectionTimeoutMillis: 15_000, query_timeout: 15_000,
}) : null;
pool?.on('error', e => console.error('database', e.message));   // an idle line that was cut; the next question opens another
if (pool) attachDatabasePool(pool);
// Until the database is connected, people are told the site is not ready, not that their internet is down.
const query = async (text, values) => { if (!pool) throw new AppError('setup'); return pool.query(text, values); };

// Reminders ring through Vercel's own message queue: a message that is delivered at the minute it is needed, part of the free plan, with nothing else to set up.
// A message goes back to the copy of the site that sent it, so each copy has its own name.
const HOUR = 3600, clock = {
  id: process.env.VERCEL_DEPLOYMENT_ID || 'vercel',
  ring: at => { const wait = Math.max(0, Math.ceil((at - Date.now()) / 1000)); return send('clock', { at }, { delaySeconds: wait, retentionSeconds: wait + HOUR }); },
};
export const site = createHandler({ store: pgStore(query, { schema }), clock });
