-- Securely attach a referral code after a first-time Google OAuth signup.
-- OAuth provider metadata is controlled by Google/Supabase, so referral attribution
-- is applied only after Supabase has established the authenticated user session.
create or replace function public.apply_google_signup_referral(
  p_referral_code text,
  p_source text default 'typed'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_code text := upper(trim(coalesce(p_referral_code, '')));
  v_referrer_id uuid;
  v_created_at timestamptz;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  if coalesce(auth.jwt() -> 'app_metadata' ->> 'provider', '') <> 'google' then
    raise exception 'Google authentication required';
  end if;

  if v_code !~ '^[A-HJ-NP-Z2-9]{5} then
    return jsonb_build_object('applied', false, 'reason', 'invalid_code');
  end if;

  if coalesce(p_source, 'typed') not in ('link', 'typed') then
    p_source := 'typed';
  else
    p_source := coalesce(p_source, 'typed');
  end if;

  select created_at into v_created_at
  from auth.users
  where id = v_user_id;

  if v_created_at is null or v_created_at < now() - interval '10 minutes' then
    return jsonb_build_object('applied', false, 'reason', 'not_new_google_signup');
  end if;

  if exists (
    select 1 from public.referral_attributions
    where referred_user_id = v_user_id
  ) then
    return jsonb_build_object('applied', false, 'reason', 'already_attributed');
  end if;

  select user_id into v_referrer_id
  from public.referral_profiles
  where referral_code = v_code
  limit 1;

  if v_referrer_id is null or v_referrer_id = v_user_id then
    return jsonb_build_object('applied', false, 'reason', 'invalid_referrer');
  end if;

  insert into public.referral_attributions(referred_user_id, referrer_user_id, referral_code)
  values (v_user_id, v_referrer_id, v_code)
  on conflict (referred_user_id) do nothing;

  if not found then
    return jsonb_build_object('applied', false, 'reason', 'already_attributed');
  end if;

  insert into public.share_analytics_events(user_id, event_name, referral_code, source)
  values (v_user_id, 'signup_with_referral', v_code, p_source);

  return jsonb_build_object('applied', true);
end;
$$;

revoke all on function public.apply_google_signup_referral(text, text) from public, anon;
grant execute on function public.apply_google_signup_referral(text, text) to authenticated;
 then
    return jsonb_build_object('applied', false, 'reason', 'invalid_code');
  end if;

  if coalesce(p_source, 'typed') not in ('link', 'typed') then
    p_source := 'typed';
  else
    p_source := coalesce(p_source, 'typed');
  end if;

  select created_at into v_created_at
  from auth.users
  where id = v_user_id;

  if v_created_at is null or v_created_at < now() - interval '10 minutes' then
    return jsonb_build_object('applied', false, 'reason', 'not_new_google_signup');
  end if;

  if exists (
    select 1 from public.referral_attributions
    where referred_user_id = v_user_id
  ) then
    return jsonb_build_object('applied', false, 'reason', 'already_attributed');
  end if;

  select user_id into v_referrer_id
  from public.referral_profiles
  where referral_code = v_code
  limit 1;

  if v_referrer_id is null or v_referrer_id = v_user_id then
    return jsonb_build_object('applied', false, 'reason', 'invalid_referrer');
  end if;

  insert into public.referral_attributions(referred_user_id, referrer_user_id, referral_code)
  values (v_user_id, v_referrer_id, v_code)
  on conflict (referred_user_id) do nothing;

  if not found then
    return jsonb_build_object('applied', false, 'reason', 'already_attributed');
  end if;

  insert into public.share_analytics_events(user_id, event_name, referral_code, source)
  values (v_user_id, 'signup_with_referral', v_code, p_source);

  return jsonb_build_object('applied', true);
end;
$$;

revoke all on function public.apply_google_signup_referral(text, text) from public, anon;
grant execute on function public.apply_google_signup_referral(text, text) to authenticated;
