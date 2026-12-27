// Vercel entry point. Needs DATABASE_URL (PostgreSQL) and SETUP_KEY.
import pg from 'pg';
import { createHandler, pgStore } from '../server.js';

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 3 });
export default createHandler({ store: pgStore(() => pool.connect()), setupKey: process.env.SETUP_KEY });
