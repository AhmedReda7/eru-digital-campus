// The site on Vercel, shared by the page's calls (index.js) and the clock (clock.js). A file that starts with _ is not a function of its own.
// Needs DATABASE_URL, and ADMIN_EMAIL and ADMIN_PASSWORD for whoever approves accounts.
import pg from 'pg';
import { send } from '@vercel/queue';
import { createHandler, pgStore, fromEnv } from '../server.js';
import { AppError } from '../public/core.js';

const pool = process.env.DATABASE_URL ? new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 3 }) : null;
// Until the database is connected, people are told the site is not ready, not that their internet is down.
const connect = async () => { if (!pool) throw new AppError('setup'); return pool.connect(); };

// Reminders ring through Vercel's own message queue: a message that is delivered at the minute it is needed, part of the free plan, with nothing else to set up.
// A message goes back to the copy of the site that sent it, so each copy has its own name.
const HOUR = 3600, clock = {
  id: process.env.VERCEL_DEPLOYMENT_ID || 'vercel',
  ring: at => { const wait = Math.max(0, Math.ceil((at - Date.now()) / 1000)); return send('clock', { at }, { delaySeconds: wait, retentionSeconds: wait + HOUR }); },
};
export const site = createHandler({ store: pgStore(connect), clock, ...fromEnv(process.env) });
