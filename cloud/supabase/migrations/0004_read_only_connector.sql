-- A read-only door for an outside assistant (ChatGPT).
-- Its tokens carry a client_id. With one of those, every table reads empty and
-- every function refuses, except private connector reads, which are allowed,
-- counted and written down here.

create or replace function private.signed_in() returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and auth.jwt() ->> 'client_id' is null and (coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
    or not exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status::text = 'verified'))
$$;
create or replace function public.password_ready() returns void
language sql security definer set search_path = '' as $$ update public.people set password_set = true where user_id = auth.uid() and private.signed_in() $$;

create table private.connector (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  allowed    boolean not null default false,
  changed_at timestamptz not null default now()
);
create table public.connector_access (
  id      bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  client  text not null,
  tool    text not null,
  at      timestamptz not null default now()
);
create index connector_access_recent on public.connector_access (user_id, at desc);
alter table private.connector enable row level security;
alter table public.connector_access enable row level security;
create policy own_access on public.connector_access for select to authenticated using (private.signed_in() and user_id = auth.uid());
revoke all on public.connector_access from public, anon, authenticated;
grant select on public.connector_access to authenticated;

-- Turned on when its owner approves the connection, off the moment they revoke it.
create function public.connector_allow(allow boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.signed_in() then raise exception 'not allowed' using errcode = '42501'; end if;
  insert into private.connector (user_id, allowed) values (auth.uid(), allow) on conflict (user_id) do update set allowed = excluded.allowed, changed_at = now();
end $$;
create function public.connector_allowed() returns boolean
language sql stable security definer set search_path = '' as $$
  select private.signed_in() and coalesce((select c.allowed from private.connector c where c.user_id = auth.uid()), false)
$$;

-- Everything the connector may ever see: the caller's own spaces, without pictures or history.
create function public.connector_read(tool text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare who public.people; j jsonb := auth.jwt(); out jsonb;
begin
  if auth.uid() is null or j ->> 'client_id' is null then raise exception 'not allowed' using errcode = '42501'; end if;
  if not exists (select 1 from auth.sessions s where s.id::text = j ->> 'session_id' and s.user_id = auth.uid()) then raise exception 'not allowed' using errcode = '42501'; end if;
  if coalesce(j ->> 'aal', '') <> 'aal2' and exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status::text = 'verified') then raise exception 'not allowed' using errcode = '42501'; end if;
  select * into who from public.people where user_id = auth.uid();
  if who is null or not coalesce((select c.allowed from private.connector c where c.user_id = auth.uid()), false) then raise exception 'not allowed' using errcode = '42501'; end if;
  if tool is null or tool !~ '^[a-z_]{1,40}$' then raise exception 'unknown tool'; end if;
  perform pg_advisory_xact_lock(hashtext('connector' || auth.uid()::text));
  if (select count(*) from public.connector_access where user_id = auth.uid() and at > now() - interval '10 minutes') >= 120 then raise exception 'too many requests' using errcode = 'P0429'; end if;
  insert into public.connector_access (user_id, client, tool) values (auth.uid(), left(j ->> 'client_id', 200), tool);
  if tool = 'hello' then return jsonb_build_object('ok', true); end if;
  select coalesce(jsonb_object_agg(w.kind, (
    select jsonb_build_object('last_update', max(r.updated_at), 'records', coalesce(jsonb_agg(jsonb_build_object('c', r.collection, 'id', r.id, 'data', r.data #- '{item,image}' #- '{item,notes}')), '[]'))
    from public.records r where r.workspace_id = w.id and r.deleted_at is null and r.collection not in ('log', 'reminders'))), '{}')
    into out from public.workspaces w join public.members m on m.workspace_id = w.id and m.user_id = auth.uid()
    where w.kind = 'shared' or w.owner = auth.uid();
  return jsonb_build_object('slot', who.slot, 'timezone', who.timezone, 'spaces', out);
end $$;
revoke all on function public.connector_allow(boolean), public.connector_allowed(), public.connector_read(text) from public, anon;
grant execute on function public.connector_allow(boolean), public.connector_allowed(), public.connector_read(text) to authenticated;
