// The door: gives the site the key to its database, and nobody else. A Supabase Edge Function, deployed with verify_jwt off, because it checks the caller itself.
// The site has no key of its own. Vercel signs a token for every copy of the site, which says what project and what environment it belongs to.
// The real site gets the key to `campus`, a trial copy the one to `campus_check`.
import { createRemoteJWKSet, jwtVerify } from 'npm:jose@6.3.1';
import postgres from 'npm:postgres@3.4.7';

const TEAM = 'hando4', TEAM_ID = 'team_4eSMuBtaAEMLlG2CkqcrILXA', PROJECT_ID = 'prj_nr2kcS95D0q2WcbNid5MG3VtmcxA';
const ROLES: Record<string, string> = { production: 'campus_site', preview: 'campus_check_site' };
const issuer = `https://oidc.vercel.com/${TEAM}`, keys = createRemoteJWKSet(new URL(`${issuer}/.well-known/jwks`));

Deno.serve(async (req: Request) => {
  let role = '';
  try {
    const { payload } = await jwtVerify(req.headers.get('x-site-token') ?? '', keys, { issuer, audience: `https://vercel.com/${TEAM}`, algorithms: ['RS256'] });
    if (payload.owner_id === TEAM_ID && payload.project_id === PROJECT_ID) role = ROLES[String(payload.environment)] ?? '';
    if (!role) console.log('another project, or another environment');
  } catch (e) { console.log((e as Error).message); }
  if (!role) return new Response(null, { status: 401 });
  const sql = postgres(Deno.env.get('SUPABASE_DB_URL')!, { max: 1, prepare: false });
  try {
    const [{ key }] = await sql`select decrypted_secret as key from vault.decrypted_secrets where name = ${role}`;
    return Response.json({ key }, { headers: { 'cache-control': 'no-store' } });
  } finally { await sql.end({ timeout: 1 }); }
});
