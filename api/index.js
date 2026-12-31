// Vercel entry point. Needs DATABASE_URL, and ADMIN_EMAIL and ADMIN_PASSWORD for whoever approves accounts. SHEETS_URL and SHEETS_KEY connect Google (see google/README.md).
import pg from 'pg';
import { createHandler, pgStore, fromEnv } from '../server.js';
import { AppError } from '../public/core.js';

const pool = process.env.DATABASE_URL ? new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 3 }) : null;
// Until the database is connected, people are told the site is not ready, not that their internet is down.
const connect = async () => { if (!pool) throw new AppError('setup'); return pool.connect(); };
export default createHandler({ store: pgStore(connect), ...fromEnv(process.env) });
