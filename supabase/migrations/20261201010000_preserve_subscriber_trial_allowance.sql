-- Do not consume free trials for users with an active subscription.
-- Keep the free-trial check and increment atomic under the profile row lock.
begin;

create or replace function public.consume_cbt_trial(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_profile public.profiles%rowtype;
begin
  if p_user_id is null then
    raise exception 'User is required' using errcode = '22023';
  end if;

  select *
  into v_profile
  from public.profiles
  where user_id = p_user_id
  for update;

  if not found then
    raise exception 'Student profile not found' using errcode = 'P0002';
  end if;

  if v_profile.is_subscribed is true then
    return jsonb_build_object(
      'allowed', true,
      'trial_count', coalesce(v_profile.trial_count, 0),
      'is_subscribed', true
    );
  end if;

  if coalesce(v_profile.trial_count, 0) >= 3 then
    return jsonb_build_object(
      'allowed', false,
      'trial_count', coalesce(v_profile.trial_count, 0),
      'is_subscribed', false
    );
  end if;

  update public.profiles
  set trial_count = coalesce(trial_count, 0) + 1
  where user_id = p_user_id
  returning * into v_profile;

  return jsonb_build_object(
    'allowed', true,
    'trial_count', v_profile.trial_count,
    'is_subscribed', false
  );
end;
$function$;

revoke all on function public.consume_cbt_trial(uuid) from public, anon, authenticated;
grant execute on function public.consume_cbt_trial(uuid) to service_role;

commit;
