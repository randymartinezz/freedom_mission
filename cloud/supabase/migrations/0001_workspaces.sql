-- Freedom Mission: two accounts, three workspaces.
--   Randy's personal, Sol's personal, and the one they share.
-- Access depends only on membership. Being an administrator opens nothing.

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

-- ------------------------------------------------------------------ who

-- The only addresses that may have an account. Filled by hand at setup, so no
-- email lives in the code. This closes registration even if the setting is on.
create table private.invited (
  email text primary key check (email = lower(email)),
  slot  text not null unique check (slot in ('randy', 'sol')),
  name  text not null
);

create table public.people (
  user_id      uuid primary key references auth.users(id) on delete restrict,
  slot         text not null unique check (slot in ('randy', 'sol')),
  name         text not null check (length(trim(name)) between 1 and 60),
  role         text not null check (role in ('admin', 'standard')),
  timezone     text not null default 'America/Santo_Domingo',
  password_set boolean not null default false
);
create table public.workspaces (
  id    uuid primary key default gen_random_uuid(),
  kind  text not null check (kind in ('personal', 'shared')),
  owner uuid references auth.users(id) on delete restrict,
  check ((kind = 'personal') = (owner is not null))
);
create unique index one_personal_each on public.workspaces (owner) where kind = 'personal';
create unique index one_shared on public.workspaces (kind) where kind = 'shared';
create table public.members (
  workspace_id uuid not null references public.workspaces(id) on delete restrict,
  user_id      uuid not null references auth.users(id) on delete restrict,
  primary key (workspace_id, user_id)
);

-- ------------------------------------------------------------------ what

create table public.records (
  workspace_id uuid not null references public.workspaces(id) on delete restrict,
  collection   text not null check (collection in ('meta', 'entities', 'accounts', 'txs', 'contacts', 'deals', 'tasks',
                 'bills', 'recurring', 'rates', 'goals', 'reserves', 'decisions', 'challenges', 'days', 'log', 'plan_lines', 'plan_proofs')),
  id           text not null check (length(id) between 1 and 120),
  data         jsonb not null check (pg_column_size(data) < 400000),
  version      int not null default 1,
  deleted_at   timestamptz,
  updated_by   uuid not null,
  updated_at   timestamptz not null default now(),
  primary key (workspace_id, collection, id)
);
create table public.audit (
  id           bigint generated always as identity primary key,
  workspace_id uuid not null,
  collection   text not null,
  record_id    text not null,
  action       text not null check (action in ('create', 'change', 'remove')),
  before       jsonb,
  after        jsonb,
  actor        uuid not null,
  at           timestamptz not null default now()
);
create index audit_workspace on public.audit (workspace_id, id desc);

-- ------------------------------------------------------------------ access

-- Someone who turned on a second factor must have used it in this session.
create function private.signed_in() returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and (coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
    or not exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status::text = 'verified'))
$$;
create function private.member(w uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.signed_in() and exists (select 1 from public.members m where m.workspace_id = w and m.user_id = auth.uid())
$$;
revoke all on all functions in schema private from public;
grant execute on function private.signed_in(), private.member(uuid) to authenticated;

alter table public.people     enable row level security;
alter table public.workspaces enable row level security;
alter table public.members    enable row level security;
alter table public.records    enable row level security;
alter table public.audit      enable row level security;
alter table private.invited   enable row level security;

-- both people share one workspace, so they may know each other's name
create policy see_people     on public.people     for select to authenticated using (private.signed_in() and exists (select 1 from public.members m where m.user_id = auth.uid()));
create policy see_workspaces on public.workspaces for select to authenticated using (private.member(id));
create policy see_members    on public.members    for select to authenticated using (private.member(workspace_id));
create policy see_records    on public.records    for select to authenticated using (private.member(workspace_id));
create policy see_audit      on public.audit      for select to authenticated using (private.member(workspace_id));

-- Reading is all the API can do directly. Every write goes through a function.
revoke all on public.people, public.workspaces, public.members, public.records, public.audit from public, anon, authenticated;
grant select on public.people, public.workspaces, public.members, public.records, public.audit to authenticated;

-- ------------------------------------------------------------------ accounts

create function private.welcome() returns trigger
language plpgsql security definer set search_path = '' as $$
declare i private.invited; mine uuid; ours uuid;
begin
  select * into i from private.invited where email = lower(new.email);
  if i is null then raise exception 'Registration is closed'; end if;
  insert into public.people (user_id, slot, name, role) values (new.id, i.slot, i.name, case i.slot when 'randy' then 'admin' else 'standard' end);
  insert into public.workspaces (kind, owner) values ('personal', new.id) returning id into mine;
  insert into public.workspaces (kind) values ('shared') on conflict do nothing;
  select id into ours from public.workspaces where kind = 'shared';
  insert into public.members values (mine, new.id), (ours, new.id);
  return new;
end $$;
create trigger welcome after insert on auth.users for each row execute function private.welcome();

-- An invited address stays the address: changing it would dodge the list.
create function private.same_email() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if lower(new.email) is distinct from lower(old.email) and not exists (
    select 1 from private.invited i join public.people p on p.slot = i.slot where p.user_id = new.id and i.email = lower(new.email)) then
    raise exception 'That email is not on the list';
  end if;
  return new;
end $$;
create trigger same_email before update of email on auth.users for each row execute function private.same_email();

create function public.password_ready() returns void
language sql security definer set search_path = '' as $$ update public.people set password_set = true where user_id = auth.uid() $$;

-- ------------------------------------------------------------------ writing

create function private.audit_is_final() returns trigger
language plpgsql set search_path = '' as $$ begin raise exception 'The audit trail cannot be changed'; end $$;
create trigger final before update or delete on public.audit for each row execute function private.audit_is_final();

-- changes: [{c: collection, id, v: version last seen (0 when new), data: object, or null to remove}]
-- All of it lands or none does. A stale version means someone else wrote first.
create function public.save(w uuid, changes jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare x jsonb; r public.records; found_it boolean; out jsonb := '{}'; next int; bad text;
begin
  if not private.member(w) then raise exception 'not allowed' using errcode = '42501'; end if;
  if jsonb_typeof(changes) is distinct from 'array' then raise exception 'invalid changes'; end if;
  perform 1 from public.workspaces where id = w for update;   -- one writer at a time per workspace

  for x in select * from jsonb_array_elements(changes) loop
    select * into r from public.records where workspace_id = w and collection = x ->> 'c' and id = x ->> 'id';
    found_it := found;
    if (x ->> 'v')::int is distinct from (case when found_it then r.version else 0 end) then
      raise exception 'conflict' using errcode = 'P0409';
    end if;
    if x ->> 'c' = 'txs' then
      if x -> 'data' is null or jsonb_typeof(x -> 'data') = 'null' then raise exception 'A movement is voided, never deleted'; end if;
      if (select coalesce(sum((l ->> 'usd')::bigint), 1) from jsonb_array_elements(x #> '{data,item,lines}') l) <> 0 then
        raise exception 'A movement must balance';
      end if;
      if found_it and ((r.data -> 'item') - 'void') <> ((x #> '{data,item}') - 'void') then raise exception 'A recorded movement cannot be rewritten'; end if;
      if found_it and r.data #> '{item,void}' is not null and x #> '{data,item,void}' is distinct from r.data #> '{item,void}' then raise exception 'A void is final'; end if;
    end if;
    next := case when found_it then r.version + 1 else 1 end;
    if x -> 'data' is null or jsonb_typeof(x -> 'data') = 'null' then
      update public.records set deleted_at = now(), version = next, updated_by = auth.uid(), updated_at = now() where workspace_id = w and collection = x ->> 'c' and id = x ->> 'id';
    else
      insert into public.records (workspace_id, collection, id, data, version, updated_by) values (w, x ->> 'c', x ->> 'id', x -> 'data', next, auth.uid())
      on conflict (workspace_id, collection, id) do update set data = excluded.data, version = next, deleted_at = null, updated_by = auth.uid(), updated_at = now();
    end if;
    insert into public.audit (workspace_id, collection, record_id, action, before, after, actor)
      values (w, x ->> 'c', x ->> 'id', case when jsonb_typeof(x -> 'data') = 'null' or x -> 'data' is null then 'remove' when found_it and r.deleted_at is null then 'change' else 'create' end,
              case when found_it and r.deleted_at is null then r.data end, nullif(x -> 'data', 'null'), auth.uid());
    out := out || jsonb_build_object((x ->> 'c') || '/' || (x ->> 'id'), next);
  end loop;

  -- a movement may only touch accounts of its own entity, in this workspace
  select t.id into bad from public.records t, jsonb_array_elements(t.data #> '{item,lines}') l
    where t.workspace_id = w and t.collection = 'txs' and t.id in (select y ->> 'id' from jsonb_array_elements(changes) y where y ->> 'c' = 'txs')
      and not exists (select 1 from public.records a where a.workspace_id = w and a.collection = 'accounts' and a.deleted_at is null
        and a.id = l ->> 'a' and a.data #>> '{item,entity}' = t.data #>> '{item,entity}') limit 1;
  if bad is not null then raise exception 'A movement points to an account it cannot use'; end if;
  return out;
end $$;

revoke all on function public.save(uuid, jsonb), public.password_ready() from public, anon;
grant execute on function public.save(uuid, jsonb), public.password_ready() to authenticated;
