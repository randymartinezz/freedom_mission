\set A '00000000-0000-0000-0000-00000000000a'
\set B '00000000-0000-0000-0000-00000000000b'
insert into auth.users values (:'A'), (:'B');

create schema t; grant usage on schema t to public;
create function t.login(u text, aal text default 'aal2') returns void language sql as
  $$ select set_config('request.jwt.claims', json_build_object('sub', u, 'aal', aal)::text, false) $$;
create function t.fails(q text, why text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then return; end;
  raise exception 'SHOULD HAVE FAILED: %', why;
end $$;
create function t.is(got anyelement, want anyelement, why text) returns void language plpgsql as $$
begin if got is distinct from want then raise exception '%: got %, wanted %', why, got, want; end if; end $$;
create function t.touched(q text) returns int language plpgsql as $$
declare n int; begin execute q; get diagnostics n = row_count; return n; end $$;
create table t.file (p jsonb); grant select on t.file to public;
insert into t.file values ('{"format":"freedom-mission","board":{"balance":{},"position":[],"roadmap":[],"goals":[],"protect":[],
 "businesses":[{"name":"Alpha"},{"name":"Beta"}],"vision":[],"standard":[]},
 "challenge":{"start":"2026-10-09","end":"2026-12-31"},
 "days":{"2026-10-09":{"items":{"build":1,"work":2},"saved":true},"2026-10-10":{"build":1}}}');
grant execute on all functions in schema t to public;

set role authenticated;
select t.login(:'A', 'aal1');
select t.fails('select public.set_up(p) from t.file', 'set up without second factor');
select t.login(:'A');
select t.fails($$select public.set_up('{"format":"x"}')$$, 'wrong file');
select public.set_up(p) from t.file;
select t.fails('select public.set_up(p) from t.file', 'second set up');
select t.is((select count(*)::int from public.entities), 4, 'entities created');
select t.is((select count(*)::int from public.vision_items), 8, 'sections');
select t.is((select items from public.daily_logs where day='2026-10-10'), '{"build":1}'::jsonb, 'oldest day format');

-- importing again never replaces a filed day
select public.import_days(id, '{"2026-10-09":{"items":{"build":0},"saved":false},"2026-10-11":{"items":{"read":1},"saved":true}}')
  from public.entities where kind='personal';
select t.is((select items from public.daily_logs where day='2026-10-09'), '{"build":1,"work":2}'::jsonb, 'filed day kept');
select t.is((select count(*)::int from public.daily_logs), 3, 'new day added');

-- a password alone sees nothing
select t.login(:'A', 'aal1');
select t.is((select count(*)::int from public.entities), 0, 'aal1 entities');
select t.is((select count(*)::int from public.daily_logs), 0, 'aal1 logs');

-- a stranger with their own second factor sees and changes nothing
select t.login(:'B');
select t.is((select count(*)::int from public.entities) + (select count(*)::int from public.vision_items)
  + (select count(*)::int from public.audit_log) + (select count(*)::int from public.entity_members), 0, 'stranger reads');
select t.is(t.touched($$update public.daily_logs set saved=false$$), 0, 'stranger writes');
select t.fails('select public.set_up(p) from t.file', 'stranger claims workspace');
select t.fails($$select public.add_business('X')$$, 'stranger adds business');
reset role;

-- B may edit only Alpha
insert into public.entity_members select id, :'B', 'editor' from public.entities where name='Alpha';
select id as alpha from public.entities where name='Alpha' \gset
select id as beta from public.entities where name='Beta' \gset
set role authenticated;
select t.login(:'B');
select t.is((select string_agg(name, ',') from public.entities), 'Alpha', 'editor sees one entity');
insert into public.daily_logs (entity_id, day) values (:'alpha', '2026-12-01');
select t.fails(format('insert into public.daily_logs (entity_id, day) values (%L, ''2026-12-01'')', :'beta'), 'write into other entity');
select t.fails(format('insert into public.entity_members values (%L, %L, ''owner'')', :'beta', :'B'), 'self invite');
select t.fails('update public.entity_members set role=''owner''', 'self promotion');
select t.is(t.touched($$update public.entities set name='Mine'$$), 0, 'editor renames');
select t.is((select count(*)::int from public.audit_log), 0, 'editor reads audit');
reset role;

-- even someone in both entities cannot move a record across
insert into public.entity_members select :'beta', :'B', 'editor';
set role authenticated;
select t.fails(format('update public.daily_logs set entity_id=%L where entity_id=%L', :'beta', :'alpha'), 'move record');

select t.login(:'A');
select t.fails('delete from public.daily_logs', 'delete');
select t.fails('delete from public.audit_log', 'delete audit');
select t.fails($$insert into public.audit_log (entity_id,table_name,action) select id,'x','x' from public.entities$$, 'forge audit');
select t.fails($$select private.new_entity('business','X',9)$$, 'private function');
select public.add_business('Gamma');
select t.is((select count(*)::int from public.entities), 5, 'business added');
select t.is((select count(*) > 0 from public.audit_log where table_name='daily_logs' and actor=auth.uid()), true, 'audit written');
reset role;
begin; set local session_replication_role = replica;
delete from public.daily_logs; delete from public.challenges; delete from public.vision_items;
delete from public.entity_members; delete from public.entities;
set local session_replication_role = origin;
set local role authenticated;
select public.set_up(p || '{"companies":["One","Two","Three"]}') from t.file;
select t.is((select string_agg(name, ',' order by position) from public.entities), 'Personal,Family,One,Two,Three', 'company list');
rollback;
set role anon;
select t.fails('select * from public.entities', 'anon reads');
select t.fails('select public.set_up(p) from t.file', 'anon set up');
reset role;
select t.fails('update public.audit_log set action=''x''', 'admin rewrites audit');
