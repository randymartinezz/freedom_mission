-- Freedom Mission, phase 2: private access, isolated entities, Vision Board.
-- The ledger arrives in phase 3 and will hang off `entities`.

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

create type public.entity_kind as enum ('personal', 'family', 'business');
create type public.member_role as enum ('viewer', 'editor', 'owner');

-- ---------------------------------------------------------------- tables

create table public.entities (
  id          uuid primary key default gen_random_uuid(),
  kind        public.entity_kind not null,
  name        text not null check (length(trim(name)) between 1 and 80),
  position    int  not null default 0,
  archived_at timestamptz,
  created_at  timestamptz not null default now()
);

create table public.entity_members (
  entity_id  uuid not null references public.entities(id) on delete restrict,
  user_id    uuid not null references auth.users(id) on delete restrict,
  role       public.member_role not null,
  created_at timestamptz not null default now(),
  primary key (entity_id, user_id)
);
create index entity_members_user on public.entity_members (user_id);

create table public.vision_items (
  entity_id  uuid not null references public.entities(id) on delete restrict,
  section    text not null check (section in
    ('balance','position','roadmap','goals','protect','businesses','vision','standard')),
  data       jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (entity_id, section)
);

create table public.challenges (
  id        uuid primary key default gen_random_uuid(),
  entity_id uuid not null references public.entities(id) on delete restrict,
  starts_on date not null,
  ends_on   date not null check (ends_on >= starts_on),
  unique (entity_id, starts_on)
);

create table public.daily_logs (
  entity_id  uuid not null references public.entities(id) on delete restrict,
  day        date not null,
  items      jsonb not null default '{}' check (jsonb_typeof(items) = 'object'),
  saved      boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (entity_id, day)
);

create table public.audit_log (
  id         bigint generated always as identity primary key,
  entity_id  uuid not null,
  table_name text not null,
  action     text not null,
  old_row    jsonb,
  new_row    jsonb,
  actor      uuid,
  at         timestamptz not null default now()
);
create index audit_log_entity on public.audit_log (entity_id, at desc);

-- ---------------------------------------------------------------- access

-- Second factor is part of the rule: a password alone reads nothing.
create function private.has_mfa() returns boolean
language sql stable set search_path = '' as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
$$;

-- security definer so the membership lookup does not recurse through RLS.
create function private.can(e uuid, needed public.member_role) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.has_mfa() and exists (
    select 1 from public.entity_members m
    where m.entity_id = e and m.user_id = auth.uid() and m.role >= needed)
$$;

revoke all on all functions in schema private from public;
grant execute on function private.has_mfa(), private.can(uuid, public.member_role) to authenticated;

alter table public.entities       enable row level security;
alter table public.entity_members enable row level security;
alter table public.vision_items   enable row level security;
alter table public.challenges     enable row level security;
alter table public.daily_logs     enable row level security;
alter table public.audit_log      enable row level security;

create policy read_entity   on public.entities for select to authenticated using (private.can(id, 'viewer'));
create policy change_entity on public.entities for update to authenticated
  using (private.can(id, 'owner')) with check (private.can(id, 'owner'));

create policy read_members on public.entity_members for select to authenticated
  using (private.can(entity_id, 'viewer'));

do $$
declare t text;
begin
  foreach t in array array['vision_items','challenges','daily_logs'] loop
    execute format('create policy read_rows on public.%I for select to authenticated using (private.can(entity_id, ''viewer''))', t);
    execute format('create policy add_rows on public.%I for insert to authenticated with check (private.can(entity_id, ''editor''))', t);
    execute format('create policy change_rows on public.%I for update to authenticated using (private.can(entity_id, ''editor'')) with check (private.can(entity_id, ''editor''))', t);
  end loop;
end $$;

create policy read_audit on public.audit_log for select to authenticated using (private.can(entity_id, 'owner'));

-- Hosted projects grant broad defaults; start from nothing. No table can be
-- deleted from through the API.
revoke all on public.entities, public.entity_members, public.vision_items,
  public.challenges, public.daily_logs, public.audit_log from anon, authenticated;
grant select on public.entities, public.entity_members, public.audit_log to authenticated;
grant update (name, position, archived_at) on public.entities to authenticated;
grant select, insert, update on public.vision_items, public.challenges, public.daily_logs to authenticated;

-- ---------------------------------------------------------------- triggers

create function private.stay_in_entity() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.entity_id <> old.entity_id then
    raise exception 'A record cannot move to another entity';
  end if;
  return new;
end $$;

create function private.touch() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;

create function private.audit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  o jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  n jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  r jsonb := coalesce(n, o);
begin
  insert into public.audit_log (entity_id, table_name, action, old_row, new_row, actor)
  values (coalesce(r ->> 'entity_id', r ->> 'id')::uuid, tg_table_name, tg_op, o, n, auth.uid());
  return null;
end $$;

create function private.audit_is_final() returns trigger
language plpgsql set search_path = '' as $$
begin raise exception 'The audit trail cannot be changed'; end $$;

create trigger final before update or delete on public.audit_log
  for each row execute function private.audit_is_final();

do $$
declare t text;
begin
  foreach t in array array['entities','entity_members','vision_items','challenges','daily_logs'] loop
    execute format('create trigger audit after insert or update or delete on public.%I for each row execute function private.audit()', t);
  end loop;
  foreach t in array array['entity_members','vision_items','challenges','daily_logs'] loop
    execute format('create trigger stay before update on public.%I for each row execute function private.stay_in_entity()', t);
  end loop;
  foreach t in array array['vision_items','daily_logs'] loop
    execute format('create trigger touch before update on public.%I for each row execute function private.touch()', t);
  end loop;
end $$;

-- ---------------------------------------------------------------- setup and import

create function private.new_entity(k public.entity_kind, n text, p int) returns uuid
language plpgsql security definer set search_path = '' as $$
declare e uuid;
begin
  insert into public.entities (kind, name, position) values (k, n, p) returning id into e;
  insert into public.entity_members (entity_id, user_id, role) values (e, auth.uid(), 'owner');
  return e;
end $$;
revoke all on function private.new_entity(public.entity_kind, text, int) from public;

-- Runs once, for the first person in. Everything lands or nothing does.
create function public.set_up(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid; b jsonb; i int := 2; s text;
begin
  if auth.uid() is null or not private.has_mfa() then
    raise exception 'Sign in with your second factor first';
  end if;
  perform pg_advisory_xact_lock(7291);
  if exists (select 1 from public.entities) then
    raise exception 'This workspace is already set up';
  end if;
  if p ->> 'format' is distinct from 'freedom-mission' or jsonb_typeof(p -> 'board') is distinct from 'object' then
    raise exception 'This is not a Freedom Mission file';
  end if;
  foreach s in array array['balance','position','roadmap','goals','protect','businesses','vision','standard'] loop
    if p -> 'board' -> s is null then raise exception 'The file is missing: %', s; end if;
  end loop;

  me := private.new_entity('personal', 'Personal', 0);
  perform private.new_entity('family', 'Family', 1);
  -- `companies` lists every business; without it, the ones on the board.
  for b in select * from jsonb_array_elements(coalesce(p -> 'companies',
      (select jsonb_agg(x -> 'name') from jsonb_array_elements(p -> 'board' -> 'businesses') x), '[]')) loop
    perform private.new_entity('business', b #>> '{}', i);
    i := i + 1;
  end loop;

  insert into public.vision_items (entity_id, section, data)
    select me, key, value from jsonb_each(p -> 'board');
  insert into public.challenges (entity_id, starts_on, ends_on)
    values (me, (p -> 'challenge' ->> 'start')::date, (p -> 'challenge' ->> 'end')::date);
  perform public.import_days(me, coalesce(p -> 'days', '{}'));
  return me;
end $$;

create function public.add_business(n text) returns uuid
language plpgsql security definer set search_path = '' as $$
begin
  if not private.has_mfa() or not exists (
    select 1 from public.entity_members m join public.entities e on e.id = m.entity_id
    where m.user_id = auth.uid() and m.role = 'owner' and e.kind = 'personal') then
    raise exception 'Not allowed';
  end if;
  return private.new_entity('business', trim(n),
    (select coalesce(max(position), 0) + 1 from public.entities));
end $$;

-- Invoker rights: row security decides. A day already filed is never replaced.
create function public.import_days(e uuid, days jsonb) returns int
language plpgsql set search_path = '' as $$
declare n int;
begin
  insert into public.daily_logs (entity_id, day, items, saved)
  select e, d.key::date,
         coalesce(d.value -> 'items',
           (select jsonb_object_agg(k, v) from jsonb_each(d.value) x(k, v) where jsonb_typeof(v) = 'number'), '{}'),
         coalesce((d.value ->> 'saved')::boolean, false)
  from jsonb_each(days) d
  on conflict (entity_id, day) do update
    set items = excluded.items, saved = excluded.saved
    where not public.daily_logs.saved and public.daily_logs.items = '{}';
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on function public.set_up(jsonb), public.add_business(text), public.import_days(uuid, jsonb) from public, anon;
grant execute on function public.set_up(jsonb), public.add_business(text), public.import_days(uuid, jsonb) to authenticated;
