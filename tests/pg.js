// PostgreSQL inside the tests, with db/schema.sql as the real site has it. One database, and a schema of its own for each test.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { pgStore } from '../store.js';

const SCHEMA = readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8');
let db = null, made = 0;
export async function database() {
  db ||= new PGlite();
  const schema = `campus${++made}`;
  await db.exec(SCHEMA.replaceAll('campus', schema));
  return { schema, query: (text, values) => db.query(text, values), exec: text => db.exec(text.replaceAll('campus', schema)), copy: options => pgStore((text, values) => db.query(text, values), { schema, strict: true, ...options }) };
}
export const pglite = async () => (await database()).copy();
