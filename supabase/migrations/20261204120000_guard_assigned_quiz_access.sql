create or replace function private.can_read_live_quiz_participant(
  p_room_id uuid,
  p_user_id uuid,
  p_participant_user_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_user_id is not null
    and p_user_id = (select auth.uid())
    and exists (
      select 1
      from public.quiz_rooms r
      where r.id = p_room_id
        and (
          (
            coalesce(r.session_mode, 'live') <> 'assigned'
            and private.is_live_quiz_member(p_room_id, p_user_id)
          )
          or (
            r.session_mode = 'assigned'
            and (r.host_id = p_user_id or p_participant_user_id = p_user_id)
          )
        )
    );
$$;

revoke all on function private.can_read_live_quiz_participant(uuid, uuid, uuid)
  from public, anon;
grant execute on function private.can_read_live_quiz_participant(uuid, uuid, uuid)
  to authenticated, service_role;

drop policy if exists "Live quiz members can read room participants"
  on public.quiz_participants;

create policy "Live quiz members can read room participants"
on public.quiz_participants for select to authenticated
using (
  private.can_read_live_quiz_participant(
    room_id,
    (select auth.uid()),
    user_id
  )
);
