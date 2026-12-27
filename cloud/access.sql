insert into private.invited values ('randy@test.dev', 'randy', 'Randy'), ('sol@test.dev', 'sol', 'Sol');
create schema t; grant usage on schema t to public;
create function t.login(e text, aal text default 'aal1') returns void language sql security definer as
  $$ select set_config('request.jwt.claims', json_build_object('sub', (select id from auth.users where email = e), 'aal', aal)::text, false) $$;
create function t.fails(q text, why text) returns void language plpgsql as $$
begin begin execute q; exception when others then return; end; raise exception 'SHOULD HAVE FAILED: %', why; end $$;
create function t.is(got anyelement, want anyelement, why text) returns void language plpgsql as $$
begin if got is distinct from want then raise exception '%: got %, wanted %', why, got, want; end if; end $$;
create function t.ws(e text) returns uuid language sql security definer as $$ select w.id from public.workspaces w join auth.users u on u.id = w.owner where u.email = e $$;
create function t.ours() returns uuid language sql security definer as $$ select id from public.workspaces where kind = 'shared' $$;
create function t.put(w uuid, c text, i text, v int, d text) returns jsonb language sql as
  $$ select public.save(w, jsonb_build_array(jsonb_build_object('c', c, 'id', i, 'v', v, 'data', d::jsonb))) $$;
grant execute on all functions in schema t to public;

select t.fails($$insert into auth.users (email) values ('stranger@test.dev')$$, 'open registration');
insert into auth.users (email) values ('Randy@test.dev'); update auth.users set email = 'randy@test.dev';
insert into auth.users (email) values ('sol@test.dev');
select t.fails($$update auth.users set email = 'other@test.dev' where email = 'sol@test.dev'$$, 'email swap');
select t.is((select count(*)::int from public.workspaces), 3, 'three workspaces');
select t.is((select role from public.people where slot = 'sol'), 'standard', 'Sol role');

set role authenticated;
select t.login('randy@test.dev');
select t.put(t.ws('randy@test.dev'), 'accounts', 'a1', 0, '{"item":{"entity":"e"}}'), t.put(t.ws('randy@test.dev'), 'accounts', 'a2', 0, '{"item":{"entity":"e"}}'), t.put(t.ws('randy@test.dev'), 'accounts', 'a3', 0, '{"item":{"entity":"other"}}');
select t.put(t.ws('randy@test.dev'), 'txs', 't1', 0, '{"item":{"entity":"e","lines":[{"a":"a1","usd":5},{"a":"a2","usd":-5}]}}');
select t.put(t.ours(), 'goals', 'g', 0, '{"item":{"name":"Trip"}}');
select t.fails($$select t.put(t.ws('randy@test.dev'), 'txs', 't2', 0, '{"item":{"entity":"e","lines":[{"a":"a1","usd":5},{"a":"a2","usd":-4}]}}')$$, 'unbalanced');
select t.fails($$select t.put(t.ws('randy@test.dev'), 'txs', 't2', 0, '{"item":{"entity":"e","lines":[]}}')$$, 'no lines');
select t.fails($$select t.put(t.ws('randy@test.dev'), 'txs', 't2', 0, '{"item":{"entity":"e","lines":[{"a":"a1","usd":5},{"a":"a3","usd":-5}]}}')$$, 'crossed entity');
select t.fails($$select t.put(t.ours(), 'txs', 't2', 0, '{"item":{"entity":"e","lines":[{"a":"a1","usd":5},{"a":"a2","usd":-5}]}}')$$, 'private account from shared');
select t.fails($$select t.put(t.ws('randy@test.dev'), 'txs', 't1', 1, '{"item":{"entity":"e","lines":[{"a":"a1","usd":9},{"a":"a2","usd":-9}]}}')$$, 'rewrite');
select t.fails($$select t.put(t.ws('randy@test.dev'), 'txs', 't1', 1, 'null')$$, 'delete movement');
select t.put(t.ws('randy@test.dev'), 'txs', 't1', 1, '{"item":{"entity":"e","void":{"at":"x"},"lines":[{"a":"a1","usd":5},{"a":"a2","usd":-5}]}}');
select t.fails($$select t.put(t.ws('randy@test.dev'), 'txs', 't1', 2, '{"item":{"entity":"e","lines":[{"a":"a1","usd":5},{"a":"a2","usd":-5}]}}')$$, 'unvoid');

-- Sol: her own space is empty, Randy's does not exist for her
select t.login('sol@test.dev');
select t.is((select count(*)::int from public.records where workspace_id = t.ws('sol@test.dev')), 0, 'Sol starts empty');
select t.is((select count(*)::int from public.records), 1, 'Sol sees only the shared goal');
select t.is((select count(*)::int from public.workspaces), 2, 'Sol sees two workspaces');
select t.is((select count(*)::int from public.audit where workspace_id = t.ws('randy@test.dev')), 0, 'Randy audit hidden');
select t.fails($$select t.put(t.ws('randy@test.dev'), 'goals', 'x', 0, '{}')$$, 'Sol writes to Randy');
select t.put(t.ws('sol@test.dev'), 'goals', 'secret', 0, '{"item":{}}');
select t.put(t.ours(), 'goals', 'g', 1, '{"item":{"name":"Trip to Rome"}}');

-- Randy is administrator and still sees nothing of hers
select t.login('randy@test.dev');
select t.is((select count(*)::int from public.records where workspace_id = t.ws('sol@test.dev')), 0, 'admin reads Sol');
select t.is((select count(*)::int from public.audit where workspace_id = t.ws('sol@test.dev')), 0, 'admin reads Sol audit');
select t.fails($$select t.put(t.ws('sol@test.dev'), 'goals', 'secret', 1, '{}')$$, 'admin writes to Sol');
select t.is((select data #>> '{item,name}' from public.records where collection = 'goals'), 'Trip to Rome', 'shared edit by Sol');
select t.is((select count(*)::int from public.audit a join public.people p on p.user_id = a.actor where a.record_id = 'g' and p.slot = 'sol' and a.action = 'change'), 1, 'shared audit names Sol');
select t.fails($$select t.put(t.ours(), 'goals', 'g', 1, '{"item":{}}')$$, 'stale write');

-- no way around the functions
select t.fails($$insert into public.members values (t.ws('sol@test.dev'), auth.uid())$$, 'self invite');
select t.fails($$update public.people set role = 'admin'$$, 'role change');
select t.fails($$update public.records set data = '{}'$$, 'direct update');
select t.fails($$delete from public.records$$, 'direct delete');
select t.fails($$delete from public.audit$$, 'audit delete');
select t.fails($$select * from private.invited$$, 'read emails');
set role anon; select t.fails('select * from public.records', 'anon read'); select t.fails($$select public.save(t.ours(), '[]')$$, 'anon save'); reset role;

-- once a second factor is on, a password alone opens nothing
insert into auth.mfa_factors (user_id, status) select id, 'verified' from auth.users where email = 'sol@test.dev';
set role authenticated; select t.login('sol@test.dev'); select t.is((select count(*)::int from public.records), 0, 'password only');
select t.login('sol@test.dev', 'aal2'); select t.is((select count(*)::int from public.records), 2, 'with second factor');
reset role; select t.fails($$update public.audit set action = 'create'$$, 'admin rewrites audit');

-- each person marks only their own habits, never ahead of time, and closings keep their history
set role authenticated; select t.login('randy@test.dev');
select t.put(t.ours(), 'marks', 'h|2026-01-05|randy', 0, '{"item":{}}');
select t.fails($$select t.put(t.ours(), 'marks', 'h|2026-01-05|sol', 0, '{"item":{}}')$$, 'Randy marks for Sol');
select t.fails($$select t.put(t.ours(), 'marks', 'h|2999-01-05|randy', 0, '{"item":{}}')$$, 'future mark');
select t.login('sol@test.dev', 'aal2');
select t.fails($$select t.put(t.ours(), 'marks', 'h|2026-01-05|randy', 1, 'null')$$, 'Sol removes Randy mark');
select t.is((select count(*)::int from public.records where collection = 'marks'), 1, 'Sol sees the shared mark');
select t.put(t.ours(), 'closings', '2026-01', 0, '{"item":{"versions":[{"n":1}]}}');
select t.fails($$select t.put(t.ours(), 'closings', '2026-01', 1, '{"item":{"versions":[{"n":2}]}}')$$, 'closing rewritten');
select t.fails($$select t.put(t.ours(), 'closings', '2026-01', 1, 'null')$$, 'closing deleted');
select t.put(t.ours(), 'closings', '2026-01', 1, '{"item":{"versions":[{"n":1},{"n":2}]}}');
reset role;

-- acquisitions: only Randy, only in his private workspace, even with a membership added by mistake
set role authenticated; select t.login('randy@test.dev');
select t.put(t.ws('randy@test.dev'), 'wishes', 'w1', 0, '{"item":{"name":"x"}}');
select t.is((select count(*)::int from public.records where collection = 'wishes'), 1, 'Randy sees his acquisitions');
select t.fails($$select t.put(t.ours(), 'wishes', 'w2', 0, '{"item":{}}')$$, 'acquisition in the shared space');
select t.login('sol@test.dev', 'aal2');
select t.fails($$select t.put(t.ws('sol@test.dev'), 'wishes', 'w2', 0, '{"item":{}}')$$, 'acquisition in Sol space');
select t.is((select count(*)::int from public.records where collection = 'wishes') + (select count(*)::int from public.audit where collection = 'wishes'), 0, 'Sol sees no acquisition');
reset role; insert into public.members select t.ws('randy@test.dev'), id from auth.users where email = 'sol@test.dev';
set role authenticated; select t.login('sol@test.dev', 'aal2');
select t.is((select count(*)::int from public.records where collection = 'wishes') + (select count(*)::int from public.audit where collection = 'wishes'), 0, 'not even with a wrong membership');
reset role; delete from public.members m using auth.users u where u.id = m.user_id and u.email = 'sol@test.dev' and m.workspace_id = t.ws('randy@test.dev');

-- the read-only connector
create function t.agent(e text, sid uuid, aal text default 'aal1') returns void language sql security definer as
  $$ select set_config('request.jwt.claims', json_build_object('sub', (select id from auth.users where email = e), 'aal', aal, 'client_id', 'chatgpt', 'session_id', sid)::text, false) $$;
insert into auth.sessions select ('00000000-0000-0000-0000-00000000000' || (case email when 'randy@test.dev' then '1' else '2' end))::uuid, id from auth.users where email in ('randy@test.dev', 'sol@test.dev');
grant execute on all functions in schema t to authenticated;
set role authenticated;
select t.agent('randy@test.dev', '00000000-0000-0000-0000-000000000001');
select t.fails($$select public.connector_read('hello')$$, 'connector before permission');
select t.fails($$select public.connector_allow(true)$$, 'connector allows itself');
select t.login('randy@test.dev'); select t.fails($$select public.connector_read('hello')$$, 'app session on the connector'); select public.connector_allow(true);
select t.agent('randy@test.dev', '00000000-0000-0000-0000-000000000001');
select t.is((select count(*)::int from public.records) + (select count(*)::int from public.audit) + (select count(*)::int from public.people) + (select count(*)::int from public.workspaces), 0, 'connector reads no table');
select t.fails($$select t.put(t.ours(), 'goals', 'z', 0, '{}')$$, 'connector writes');
select t.fails($$insert into public.connector_access (user_id, client, tool) values (auth.uid(), 'x', 'x')$$, 'connector forges the log');
select t.is((public.connector_read('get_financial_goals') #>> '{slot}'), 'randy', 'connector knows who');
select t.is(public.connector_read('get_financial_goals')::text like '%secret%', false, 'connector sees Sol');
select t.is(public.connector_read('get_financial_goals')::text like '%"wishes"%', true, 'connector sees acquisitions');
select t.agent('randy@test.dev', '00000000-0000-0000-0000-000000000009'); select t.fails($$select public.connector_read('hello')$$, 'ended session');
select t.agent('sol@test.dev', '00000000-0000-0000-0000-000000000002', 'aal2'); select t.fails($$select public.connector_read('hello')$$, 'permission is per person');
select t.login('sol@test.dev', 'aal2'); select public.connector_allow(true); select t.is((select count(*)::int from public.connector_access), 0, 'Sol sees Randy log');
select t.agent('sol@test.dev', '00000000-0000-0000-0000-000000000002'); select t.fails($$select public.connector_read('hello')$$, 'second factor skipped');
select t.agent('sol@test.dev', '00000000-0000-0000-0000-000000000002', 'aal2');
select t.is(public.connector_read('get_financial_goals')::text like '%"wishes"%', false, 'Sol connector sees acquisitions');
select t.is(public.connector_read('get_financial_goals')::text like '%secret%', true, 'Sol connector sees her own');
select t.agent('randy@test.dev', '00000000-0000-0000-0000-000000000001');
select count(public.connector_read('hello')) from generate_series(1, 117); select t.fails($$select public.connector_read('hello')$$, 'rate limit');
select t.login('randy@test.dev'); select t.is((select count(*)::int from public.connector_access), 120, 'every read is written down'); select public.connector_allow(false);
reset role; delete from public.connector_access; set role authenticated;
select t.agent('randy@test.dev', '00000000-0000-0000-0000-000000000001'); select t.fails($$select public.connector_read('hello')$$, 'revoked');
reset role;
