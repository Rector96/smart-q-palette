create or replace function public.admin_broadcast_verified_recipients()
returns table(email text)
language sql
security definer
set search_path = ''
as $$
  select distinct lower(btrim(u.email))::text
  from auth.users as u
  where u.email is not null
    and btrim(u.email) <> ''
    and u.email_confirmed_at is not null;
$$;

revoke all on function public.admin_broadcast_verified_recipients()
from public, anon, authenticated;

grant execute on function public.admin_broadcast_verified_recipients()
to service_role;