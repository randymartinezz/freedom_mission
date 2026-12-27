-- Habits, goals and monthly closings, plus the rule that each person marks
-- only their own completion.
alter table public.records drop constraint records_collection_check;
alter table public.records add constraint records_collection_check check (collection in ('meta', 'entities', 'accounts', 'txs', 'contacts', 'deals', 'tasks',
  'bills', 'recurring', 'rates', 'goals', 'reserves', 'decisions', 'challenges', 'days', 'log', 'plan_lines', 'plan_proofs', 'habits', 'marks', 'aims', 'closings', 'reminders'));

-- A mark is named habit|date|person. Runs on every write, whoever calls.
create function private.own_mark() returns trigger
language plpgsql security definer set search_path = '' as $$
declare p public.people;
begin
  if new.collection = 'marks' then
    select * into p from public.people where user_id = auth.uid();
    if split_part(new.id, '|', 3) is distinct from p.slot then raise exception 'Each person marks only their own habits'; end if;
    if split_part(new.id, '|', 2)::date > (now() at time zone p.timezone)::date then raise exception 'That day has not come yet'; end if;
  end if;
  return new;
end $$;
create trigger own_mark before insert or update on public.records for each row execute function private.own_mark();

-- A closing keeps every version: a correction adds one, it never rewrites one.
create function private.closing_history() returns trigger
language plpgsql set search_path = '' as $$
declare a jsonb := old.data #> '{item,versions}'; b jsonb := new.data #> '{item,versions}'; i int;
begin
  if old.collection <> 'closings' then return new; end if;
  if new.deleted_at is not null then raise exception 'A closing cannot be deleted'; end if;
  if jsonb_array_length(b) < jsonb_array_length(a) then raise exception 'A closing keeps its history'; end if;
  for i in 0 .. jsonb_array_length(a) - 1 loop
    if a -> i <> b -> i then raise exception 'A closing keeps its history'; end if;
  end loop;
  return new;
end $$;
create trigger closing_history before update on public.records for each row execute function private.closing_history();
