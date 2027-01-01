-- Where the site keeps what it knows: a schema of its own, for store.js. It needs nothing but PostgreSQL 13 or later.
-- The site signs in as a role that may call look, shoot, commit, picture, history and daily, and nothing else: it cannot reach a table by itself.

create schema campus;

-- One number for the whole site. Every change adds one to it, so a copy of the site can ask for what it has not seen yet.
-- `floor`: a copy that has not looked since then may have missed something that went, and gets everything again.
create table campus.head (one boolean primary key default true check (one), ver bigint not null default 0, floor bigint not null default 0);
insert into campus.head default values;

-- Everything the site knows, in small parts: an account, a course, what one student has in one course...
-- A part that goes stays for three days with nothing in it, so that every copy of the site hears of it.
create table campus.parts (
  kind text not null, id text collate "C" not null, ver bigint not null, doc json, at timestamptz not null default now(),
  primary key (kind, id)
);
create index parts_ver on campus.parts (ver);
insert into campus.parts (kind, id, ver, doc) values ('meta', 'v', 0, '6'), ('meta', 'seq', 0, '0'), ('meta', 'secret', 0, to_json(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')));

-- All the parts but the marks as they were at one moment, packed tight by the site, so that a copy that wakes up reads this and what came after it.
create table campus.shot (one boolean primary key default true check (one), ver bigint not null, bytes bytea not null);

-- Who is signed in, and how often something was tried. Both are asked for by name, and only by whoever needs them.
create table campus.logins (hash text primary key, owner text not null, round int not null, until bigint not null);
create index logins_owner on campus.logins (owner);
create table campus.limits (key text collate "C" primary key, n int not null, at bigint not null);

-- The two histories of a course, for its Excel file: a line for every mark and every attendance.
create table campus.lines (n bigint generated always as identity primary key, course text not null, student text not null, kind text not null, line json not null);
create index lines_course on campus.lines (course, kind, n);

create table campus.audit (n bigint generated always as identity primary key, doc json not null, at timestamptz not null default now());
create table campus.pictures (id text primary key, bytes bytea not null, at timestamptz not null default now());
create table campus.backups (day date primary key, parts json not null);

do $$ declare t text; begin
  foreach t in array array['head', 'parts', 'shot', 'logins', 'limits', 'lines', 'audit', 'pictures', 'backups'] loop execute format('alter table campus.%I enable row level security', t); end loop;
end $$;

/* ---------- what the site may call ---------- */
-- What has changed since `seen`, with the sessions, the counters and the marks of the courses that are asked for, all as of one moment.
create function campus.look(seen bigint, sids text[], keys text[], wanted text[])
returns table (kind text, id text, doc json, bytes bytea) language plpgsql stable security definer set search_path = '' as $$
declare h campus.head; packed campus.shot;
begin
  select * into h from campus.head;
  return query select 'head', case when seen < h.floor then 'all' else '' end, to_json(h.ver), null::bytea;
  if seen < h.floor then
    select * into packed from campus.shot where ver >= h.floor;
    if packed.ver is not null then
      return query select 'shot', '', null::json, packed.bytes;
      return query select p.kind, p.id::text, p.doc, null::bytea from campus.parts p where p.ver > packed.ver and p.kind <> 'marks';
    else
      return query select p.kind, p.id::text, p.doc, null::bytea from campus.parts p where p.kind <> 'marks' and p.doc is not null;
    end if;
  elsif seen < h.ver then
    return query select p.kind, p.id::text, p.doc, null::bytea from campus.parts p where p.ver > seen order by p.ver;
  end if;
  return query select p.kind, p.id::text, p.doc, null::bytea from unnest(wanted) w join campus.parts p on p.kind = 'marks' and p.id > (w || '|') collate "C" and p.id < (w || '}') collate "C" where p.doc is not null;
  return query select 'login', l.hash, json_build_object('user', l.owner, 'round', l.round, 'until', l.until), null::bytea from campus.logins l where l.hash = any (sids);
  return query select 'limit', t.key::text, json_build_object('n', t.n, 'at', t.at), null::bytea from campus.limits t where t.key = any (keys);
  -- and the counters that belong to whoever those sessions are of
  return query select 'limit', t.key::text, json_build_object('n', t.n, 'at', t.at), null::bytea from campus.logins l join campus.limits t on t.key > (l.owner || '|') collate "C" and t.key < (l.owner || '}') collate "C" where l.hash = any (sids);
end $$;

create function campus.shoot(at_ver bigint, packed bytea) returns void language sql security definer set search_path = '' as $$
  insert into campus.shot as s (ver, bytes) values (at_ver, packed) on conflict (one) do update set ver = excluded.ver, bytes = excluded.bytes where s.ver < excluded.ver
$$;

-- Writes a change that was decided on state number `seen`, all of it or nothing, and returns the number it makes. When the state has moved on since, nothing is written and the answer is -1.
-- puts: [kind, id, what is in it now, or null]. more: logins [hash, owner, round, until], out (hashes), gone (owners), hits [key, when] (counted for a quarter of an hour),
-- clear (keys), lines [course, student, kind, line], wiped [course, student], dropped (courses that are not coming back), audit, unseen (pictures).
create function campus.commit(seen bigint, puts json, more json, pics text[], bytes bytea[])
returns bigint language plpgsql security definer set search_path = '' as $$
declare v bigint;
begin
  select ver into v from campus.head for update;
  if v <> seen then return -1; end if;
  if json_array_length(puts) > 0 then
    v := v + 1;
    update campus.head set ver = v;
    insert into campus.parts as p (kind, id, ver, doc)
      select x ->> 0, x ->> 1, v, case when json_typeof(x -> 2) = 'null' then null else x -> 2 end from json_array_elements(puts) x
      on conflict (kind, id) do update set ver = excluded.ver, doc = excluded.doc, at = now();
  end if;
  insert into campus.logins select x ->> 0, x ->> 1, (x ->> 2)::int, (x ->> 3)::bigint from json_array_elements(more -> 'logins') x;
  delete from campus.logins where hash in (select json_array_elements_text(more -> 'out'));
  delete from campus.logins where owner in (select json_array_elements_text(more -> 'gone'));
  insert into campus.limits as t (key, n, at) select x ->> 0, 1, (x ->> 1)::bigint from json_array_elements(more -> 'hits') x
    on conflict (key) do update set n = case when excluded.at - t.at < 900000 then t.n + 1 else 1 end, at = case when excluded.at - t.at < 900000 then t.at else excluded.at end;
  delete from campus.limits where key in (select json_array_elements_text(more -> 'clear'));
  update campus.parts p set doc = null, ver = v, at = now() from json_array_elements_text(more -> 'dropped') c
    where p.kind = 'marks' and p.id > (c || '|') collate "C" and p.id < (c || '}') collate "C" and p.doc is not null;
  delete from campus.lines where course in (select json_array_elements_text(more -> 'dropped'));
  delete from campus.lines l using json_array_elements(more -> 'wiped') x where l.course = x ->> 0 and l.student = x ->> 1;
  insert into campus.lines (course, student, kind, line) select x ->> 0, x ->> 1, x ->> 2, x -> 3 from json_array_elements(more -> 'lines') with ordinality as t(x, i) order by i;
  insert into campus.audit (doc) select x from json_array_elements(more -> 'audit') with ordinality as t(x, i) order by i;
  insert into campus.pictures (id, bytes) select * from unnest(pics, bytes) on conflict do nothing;
  delete from campus.pictures where id in (select json_array_elements_text(more -> 'unseen'));
  return v;
end $$;

create function campus.picture(name text) returns bytea language sql stable security definer set search_path = '' as $$ select bytes from campus.pictures where id = name $$;

create function campus.history(of_course text) returns table (kind text, line json) language sql stable security definer set search_path = '' as $$ select kind, line from campus.lines where course = of_course order by n $$;

-- Once a day, with the first change of the day: throws out what is over, and keeps a copy of everything for a week. `moment`: now, in milliseconds.
create function campus.daily(moment bigint) returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from campus.logins where until < moment;
  delete from campus.limits where at < moment - 3600000;
  with gone as (delete from campus.parts where doc is null and at < now() - interval '3 days' returning ver)
    update campus.head set floor = greatest(floor, (select max(ver) from gone));
  delete from campus.lines where n in (select x.n from (select l.n, row_number() over (partition by course, kind order by l.n desc) as r from campus.lines l) x where r > 12000);
  delete from campus.audit where at < now() - interval '1 year';
  delete from campus.pictures where at < now() - interval '1 day' and id not in (
    select photo from (select coalesce(doc ->> 'photo', doc -> 'course' ->> 'photo') as photo from campus.parts where kind in ('user', 'course', 'bin') and doc is not null) x where photo is not null);
  insert into campus.backups select current_date, json_agg(json_build_array(kind, id, doc)) from campus.parts where doc is not null
    on conflict (day) do update set parts = excluded.parts;
  delete from campus.backups where day < current_date - 7;
end $$;

/* ---------- what only the owner of the database calls ---------- */
-- A link that makes whoever opens it the admin, with an email and a password of their own. It works once, for a week.
-- It is also the way back in for an admin who forgot the password: select campus.admin_link();
create function campus.admin_link(site text default 'https://eru-campus.vercel.app') returns text language plpgsql security definer set search_path = '' as $$
declare token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''); v bigint;
begin
  update campus.head set ver = ver + 1 returning ver into v;
  insert into campus.parts (kind, id, ver, doc)
    values ('meta', 'claim', v, json_build_object('hash', encode(sha256(convert_to(token, 'UTF8')), 'hex'), 'until', (extract(epoch from now()) * 1000)::bigint + 604800000))
    on conflict (kind, id) do update set ver = excluded.ver, doc = excluded.doc, at = now();
  return site || '/#/owner/' || token;
end $$;

-- Puts accounts, courses and marks back as they were in the copy of that day. What came after it goes, and everyone signs in again.
create function campus.restore(from_day date) returns bigint language plpgsql security definer set search_path = '' as $$
declare v bigint; kept json; last_id bigint;
begin
  select parts into strict kept from campus.backups where day = from_day;
  select (doc #>> '{}')::bigint into last_id from campus.parts where kind = 'meta' and id = 'seq';
  update campus.head set ver = ver + 1 returning ver into v;
  update campus.parts set doc = null, ver = v, at = now() where doc is not null;
  insert into campus.parts (kind, id, ver, doc) select x ->> 0, x ->> 1, v, x -> 2 from json_array_elements(kept) x where x ->> 1 <> 'claim'   -- a link that was used stays used
    on conflict (kind, id) do update set ver = excluded.ver, doc = excluded.doc, at = now();
  update campus.parts set doc = to_json(last_id) where kind = 'meta' and id = 'seq';   -- a number that was given out is never given again
  delete from campus.logins;
  delete from campus.shot;
  return v;
end $$;

revoke all on all functions in schema campus from public;
