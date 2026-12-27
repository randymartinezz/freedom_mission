-- Acquisitions exist only in Randy's private workspace. Membership already keeps
-- everyone else out; these rules make it impossible to place them anywhere else,
-- and close reading even if a membership were ever added by mistake.
alter table public.records drop constraint records_collection_check;
alter table public.records add constraint records_collection_check check (collection in ('meta', 'entities', 'accounts', 'txs', 'contacts', 'deals', 'tasks',
  'bills', 'recurring', 'rates', 'goals', 'reserves', 'decisions', 'challenges', 'days', 'log', 'plan_lines', 'plan_proofs', 'habits', 'marks', 'aims', 'closings', 'reminders', 'wishes'));

create function private.wealth(w uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.workspaces x join public.people p on p.user_id = x.owner where x.id = w and x.kind = 'personal' and p.slot = 'randy' and p.user_id = auth.uid())
$$;
revoke all on function private.wealth(uuid) from public;
grant execute on function private.wealth(uuid) to authenticated;

create policy only_owner_wishes on public.records as restrictive for select to authenticated using (collection <> 'wishes' or private.wealth(workspace_id));
create policy only_owner_wishes on public.audit   as restrictive for select to authenticated using (collection <> 'wishes' or private.wealth(workspace_id));

create function private.wishes_place() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.collection = 'wishes' and not exists (select 1 from public.workspaces x join public.people p on p.user_id = x.owner where x.id = new.workspace_id and x.kind = 'personal' and p.slot = 'randy') then
    raise exception 'Acquisitions belong to one private workspace';
  end if;
  return new;
end $$;
create trigger wishes_place before insert or update on public.records for each row execute function private.wishes_place();
