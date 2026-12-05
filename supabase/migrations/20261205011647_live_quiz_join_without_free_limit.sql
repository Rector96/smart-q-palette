
CREATE OR REPLACE FUNCTION public.live_quiz_join_room_internal(
  p_user_id uuid,
  p_room_code text,
  p_display_name text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_room public.quiz_rooms%rowtype;
  v_existing boolean;
  v_count integer;
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;

  SELECT *
  INTO v_room
  FROM public.quiz_rooms
  WHERE room_code = upper(trim(p_room_code))
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ROOM_NOT_FOUND';
  END IF;

  IF v_room.status = 'ended' OR v_room.expires_at <= now() THEN
    RAISE EXCEPTION 'ROOM_UNAVAILABLE';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.quiz_participants p
    WHERE p.room_id = v_room.id
      AND p.user_id = p_user_id
  )
  INTO v_existing;

  IF v_existing THEN
    RETURN jsonb_build_object(
      'id', v_room.id,
      'room_code', v_room.room_code,
      'already_joined', true
    );
  END IF;

  SELECT count(*)
  INTO v_count
  FROM public.quiz_participants p
  WHERE p.room_id = v_room.id;

  IF v_room.game_mode = 'duel' AND v_count >= 2 THEN
    RAISE EXCEPTION 'ROOM_FULL';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE user_id = p_user_id
  ) THEN
    RAISE EXCEPTION 'PROFILE_NOT_FOUND';
  END IF;

  INSERT INTO public.quiz_participants (
    room_id,
    user_id,
    display_name
  )
  VALUES (
    v_room.id,
    p_user_id,
    coalesce(nullif(trim(p_display_name), ''), 'Player')
  );

  RETURN jsonb_build_object(
    'id', v_room.id,
    'room_code', v_room.room_code,
    'already_joined', false
  );
END;
$function$;
