-- Immediately deny requests from anonymized accounts, including requests carrying
-- an access token that has not reached its JWT expiry time.
-- Also revoke all Auth sessions when anonymization is committed.

create or replace function private.is_active_auth_session()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select auth.uid()) is not null
    and exists (
      select 1
        from public.profiles as p
       where p.user_id = (select auth.uid())
         and p.anonymized_at is null
    )
    and exists (
      select 1
        from auth.sessions as s
       where s.id = nullif(auth.jwt() ->> 'session_id', '')::uuid
         and s.user_id = (select auth.uid())
    ),
    false
  );
$$;

revoke all on function private.is_active_auth_session() from public, anon;
grant usage on schema private to authenticated;
grant execute on function private.is_active_auth_session() to authenticated;

create or replace function private.revoke_anonymized_student_sessions()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.anonymized_at is null and new.anonymized_at is not null then
    delete from auth.sessions
     where user_id = new.user_id;
  end if;
  return new;
end;
$$;

revoke all on function private.revoke_anonymized_student_sessions() from public, anon, authenticated;

drop trigger if exists profiles_revoke_anonymized_student_sessions on public.profiles;
create trigger profiles_revoke_anonymized_student_sessions
after update of anonymized_at on public.profiles
for each row
execute function private.revoke_anonymized_student_sessions();

-- A restrictive policy is ANDed with existing permissive policies. This preserves
-- each table's current ownership/admin/public rules while adding a global account
-- and session validity requirement for authenticated API requests.
do $$
declare
  target_table record;
begin
  for target_table in
    select c.relname
      from pg_class as c
      join pg_namespace as n on n.oid = c.relnamespace
     where n.nspname = 'public'
       and c.relkind = 'r'
       and c.relrowsecurity
     order by c.relname
  loop
    if not exists (
      select 1
        from pg_policy as p
       where p.polrelid = format('public.%I', target_table.relname)::regclass
         and p.polname = 'active_auth_session_required'
    ) then
      execute format(
        'create policy active_auth_session_required on public.%I as restrictive for all to authenticated using ((select private.is_active_auth_session())) with check ((select private.is_active_auth_session()))',
        target_table.relname
      );
    end if;
  end loop;
end;
$$;
