// Vercel entry point. Needs DATABASE_URL. SHEETS_URL and SHEETS_KEY connect Google (see google/README.md).
import pg from 'pg';
import { createHandler, pgStore, fromEnv } from '../server.js';

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 3 });
export default createHandler({ store: pgStore(() => pool.connect()), ...fromEnv(process.env) });
