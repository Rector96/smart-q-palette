-- Consolidate equivalent authenticated RLS access paths without changing
-- which rows users can read or update. This removes repeated permissive-policy
-- evaluation while preserving admin, moderator, owner, host, and quiz-member access.

begin;

-- blog_categories: fold authenticated public reads into one SELECT policy,
-- while retaining admin-only write access as separate command policies.
drop policy if exists blog_categories_public_read_authenticated on public.blog_categories;
drop policy if exists blog_categories_admin_manage on public.blog_categories;

create policy blog_categories_authenticated_read
on public.blog_categories for select to authenticated
using (is_active or (select is_current_user_admin()));

create policy blog_categories_admin_insert
on public.blog_categories for insert to authenticated
with check ((select is_current_user_admin()));

create policy blog_categories_admin_update
on public.blog_categories for update to authenticated
using ((select is_current_user_admin()))
with check ((select is_current_user_admin()));

create policy blog_categories_admin_delete
on public.blog_categories for delete to authenticated
using ((select is_current_user_admin()));

-- exam_sessions: preserve own-row and admin visibility.
drop policy if exists exam_sessions_select_admin on public.exam_sessions;
drop policy if exists exam_sessions_select_own on public.exam_sessions;
create policy exam_sessions_select_authorized
on public.exam_sessions for select to authenticated
using (
  (select private.has_role((select auth.uid()), 'admin'::app_role))
  or (user_id = (select auth.uid()))
);

-- payments: preserve own-row and admin/moderator visibility.
drop policy if exists payments_select_admin on public.payments;
drop policy if exists payments_select_own on public.payments;
create policy payments_select_authorized
on public.payments for select to authenticated
using (
  (select private.has_role((select auth.uid()), 'admin'::app_role))
  or (select private.has_role((select auth.uid()), 'moderator'::app_role))
  or (user_id = (select auth.uid()))
);

-- profiles: preserve own-row and admin/moderator reads; own/admin updates.
drop policy if exists profiles_select_admin on public.profiles;
drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_authorized
on public.profiles for select to authenticated
using (
  (select private.has_role((select auth.uid()), 'admin'::app_role))
  or (select private.has_role((select auth.uid()), 'moderator'::app_role))
  or (user_id = (select auth.uid()))
);

drop policy if exists profiles_update_admin on public.profiles;
drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_authorized
on public.profiles for update to authenticated
using (
  (select private.has_role((select auth.uid()), 'admin'::app_role))
  or (user_id = (select auth.uid()))
)
with check (
  (select private.has_role((select auth.uid()), 'admin'::app_role))
  or (user_id = (select auth.uid()))
);

-- questions: preserve admin visibility and completed-exam question access.
drop policy if exists questions_admin_select on public.questions;
drop policy if exists questions_select_completed_exam on public.questions;
create policy questions_select_authorized
on public.questions for select to authenticated
using (
  (select private.has_role((select auth.uid()), 'admin'::app_role))
  or (select private.can_read_completed_exam_question(id))
);

-- quiz_participants: preserve host and authorized-member visibility.
drop policy if exists "Live quiz hosts can read room participants" on public.quiz_participants;
drop policy if exists "Live quiz members can read room participants" on public.quiz_participants;
create policy "Live quiz authorized users can read room participants"
on public.quiz_participants for select to authenticated
using (
  exists (
    select 1 from public.quiz_rooms room
    where room.id = quiz_participants.room_id
      and room.host_id = (select auth.uid())
  )
  or (select private.can_read_live_quiz_participant(
    room_id, (select auth.uid()), user_id
  ))
);

-- quiz_rooms: preserve host and authorized-member visibility.
drop policy if exists "Live quiz hosts can read their room" on public.quiz_rooms;
drop policy if exists "Live quiz members can read their room" on public.quiz_rooms;
create policy "Live quiz authorized users can read their room"
on public.quiz_rooms for select to authenticated
using (
  host_id = (select auth.uid())
  or (select private.is_live_quiz_member(id, (select auth.uid())))
);

-- user_roles: preserve admin visibility and own-role visibility.
drop policy if exists user_roles_select_admin on public.user_roles;
drop policy if exists user_roles_select_own on public.user_roles;
create policy user_roles_select_authorized
on public.user_roles for select to authenticated
using (
  (select private.has_role((select auth.uid()), 'admin'::app_role))
  or (user_id = (select auth.uid()))
);

commit;
