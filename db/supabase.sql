-- Once for a Supabase project, after schema.sql: the role the site signs in with.
-- Its password is made here, goes into the vault, and is seen by nobody: the door (door.ts) takes it from there when the site asks.
do $$ declare word text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''); begin
  execute format('create role campus_site login noinherit connection limit 40 password %L', word);
  perform vault.create_secret(word, 'campus_site', 'The password of the role that the site signs in with. The edge function "door" hands it to the site.');
end $$;
alter role campus_site set statement_timeout = '15s';
grant usage on schema campus to campus_site;
grant execute on function campus.look(bigint, text[], text[], text[]), campus.shoot(bigint, bytea), campus.commit(bigint, json, json, text[], bytea[]), campus.picture(text), campus.history(text), campus.daily(bigint) to campus_site;
