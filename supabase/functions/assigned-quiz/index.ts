import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function respond(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function statusFor(message: string): number {
  if (message.includes("ROOM_NOT_FOUND") || message.includes("ATTEMPT_NOT_FOUND")) return 404;
  if (message.includes("NOT_ASSIGNED") || message.includes("NOT_AN_ASSIGNED_QUIZ")) return 403;
  if (message.includes("DEADLINE") || message.includes("CLOSED") ||
      message.includes("EXPIRED") || message.includes("NOT_ACTIVE")) return 409;
  if (message.includes("FULL") || message.includes("TOO_LATE")) return 409;
  if (message.includes("INVALID") || message.includes("ANSWER_KEY_NOT_FOUND")) return 400;
  return 500;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return respond({ error: "Method not allowed." }, 405);

  try {
    const authorization = req.headers.get("Authorization") ?? "";
    const token = authorization.replace(/^Bearer\\s+/i, "");
    if (!token || token === authorization) return respond({ error: "Sign in to access this assignment." }, 401);

    const url = Deno.env.get("SUPABASE_URL");
    const secretKeysRaw = Deno.env.get("SUPABASE_SECRET_KEYS");
    if (!url || !secretKeysRaw) return respond({ error: "Server configuration is incomplete." }, 500);
    const secretKey = JSON.parse(secretKeysRaw).default;
    if (!secretKey) return respond({ error: "Server secret key is unavailable." }, 500);

    const admin = createClient(url, secretKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data: authData, error: authError } = await admin.auth.getUser(token);
    if (authError || !authData.user) return respond({ error: "Your session is invalid. Please sign in again." }, 401);
    const user = authData.user;

    const rawBody: unknown = await req.json();
    if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
      return respond({ error: "Invalid request body." }, 400);
    }
    const body = rawBody as Record<string, unknown>;
    const action = typeof body.action === "string" ? body.action : "";

    const { data: profile, error: profileError } = await admin.from("profiles")
      .select("full_name").eq("user_id", user.id).maybeSingle();
    if (profileError) throw profileError;
    const displayName = String(profile?.full_name ?? "").trim().split(/\\s+/)[0] || "Student";

    if (action === "start" || action === "get") {
      const roomId = typeof body.room_id === "string" ? body.room_id : "";
      const roomCode = typeof body.room_code === "string" ? body.room_code.trim().toUpperCase() : "";
      if (!roomId && !roomCode) return respond({ error: "An assignment ID or link code is required." }, 400);

      let roomQuery = admin.from("quiz_rooms")
        .select("id,host_id,title,subject,room_code,status,questions,num_questions,session_mode,answer_reveal_mode,duration_seconds,assignment_deadline,max_participants,allow_late_join,is_locked,class_id,expires_at");
      roomQuery = roomId ? roomQuery.eq("id", roomId) : roomQuery.eq("room_code", roomCode);
      const { data: room, error: roomError } = await roomQuery.maybeSingle();
      if (roomError) throw roomError;
      if (!room) return respond({ error: "Assignment not found." }, 404);
      if (room.session_mode !== "assigned") return respond({ error: "This link is not an assigned quiz." }, 400);

      const isHost = room.host_id === user.id;
      let isEligible = isHost || Boolean(room.allow_late_join);
      if (room.class_id) {
        const [{ data: ownedClass, error: ownerError }, { data: membership, error: memberError }] = await Promise.all([
          admin.from("quiz_classes").select("id").eq("id", room.class_id).eq("owner_id", user.id).maybeSingle(),
          admin.from("quiz_class_members").select("id").eq("class_id", room.class_id).eq("student_id", user.id).maybeSingle(),
        ]);
        if (ownerError) throw ownerError;
        if (memberError) throw memberError;
        isEligible = isHost || Boolean(ownedClass || membership);
      }
      if (!isEligible) return respond({ error: "You are not enrolled in this assignment's class." }, 403);

      if (action === "start") {
        const { data: attempt, error } = await admin.rpc("quiz_assigned_start_attempt_internal", {
          p_user_id: user.id,
          p_room_id: room.id,
          p_display_name: displayName,
        });
        if (error) throw error;
        return respond({ room, attempt });
      }

      const { data: attempt, error: attemptError } = await admin.from("quiz_attempts")
        .select("id,status,current_question_index,duration_seconds,started_at,deadline_at,submitted_at,score,total_questions")
        .eq("room_id", room.id).eq("user_id", user.id).maybeSingle();
      if (attemptError) throw attemptError;
      if (!isHost && !attempt) return respond({ error: "Start this assignment to open its questions." }, 403);

      let answers: Array<{ question_index: number; selected_option: string | null; is_flagged: boolean }> = [];
      if (attempt) {
        const { data, error } = await admin.from("quiz_attempt_answers")
          .select("question_index,selected_option,is_flagged")
          .eq("attempt_id", attempt.id)
          .eq("user_id", user.id)
          .order("question_index", { ascending: true });
        if (error) throw error;
        answers = data ?? [];
      }
      return respond({ room, attempt, answers, is_host: isHost });
    }

    if (action === "save") {
      const attemptId = typeof body.attempt_id === "string" ? body.attempt_id : "";
      const questionIndex = Number(body.question_index);
      const selectedOption = body.selected_option == null ? null : String(body.selected_option).toUpperCase();
      if (!attemptId || !Number.isInteger(questionIndex) ||
          (selectedOption !== null && !["A", "B", "C", "D", "E"].includes(selectedOption)) ||
          (body.is_flagged !== undefined && typeof body.is_flagged !== "boolean")) {
        return respond({ error: "Invalid answer details." }, 400);
      }
      const { data, error } = await admin.rpc("quiz_assigned_submit_answer_internal", {
        p_user_id: user.id,
        p_attempt_id: attemptId,
        p_question_index: questionIndex,
        p_selected_option: selectedOption,
        p_is_flagged: body.is_flagged === true,
      });
      if (error) throw error;
      if (data?.status === "expired") return respond({ result: data, error: "The assignment deadline has passed." }, 409);
      return respond({ result: data });
    }

    if (action === "finalize") {
      const attemptId = typeof body.attempt_id === "string" ? body.attempt_id : "";
      if (!attemptId) return respond({ error: "Attempt ID is required." }, 400);
      const { data, error } = await admin.rpc("quiz_assigned_finalize_attempt_internal", {
        p_user_id: user.id,
        p_attempt_id: attemptId,
      });
      if (error) throw error;
      return respond({ result: data });
    }

    return respond({ error: "Unknown Assigned Quiz action." }, 400);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected server error";
    console.error("assigned-quiz failed:", error);
    return respond({
      error: message.includes("NOT_ASSIGNED_TO_CLASS") ? "You are not enrolled in this assignment's class."
        : message.includes("ASSIGNMENT_DEADLINE_PASSED") || message.includes("ATTEMPT_DEADLINE_PASSED") ? "The assignment deadline has passed."
        : message.includes("ASSIGNMENT_FULL") ? "This assignment has reached its participant limit."
        : message.includes("ASSIGNMENT_CLOSED") ? "This assignment is closed."
        : message.includes("ATTEMPT_NOT_ACTIVE") ? "This attempt is no longer active."
        : message.includes("ATTEMPT_NOT_FOUND") ? "Your attempt could not be found."
        : message.includes("ROOM_NOT_FOUND") ? "Assignment not found."
        : "The assignment request could not be completed. Please try again.",
      code: message.slice(0, 160),
    }, statusFor(message));
  }
});
