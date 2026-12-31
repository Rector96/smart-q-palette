import { createClient } from "npm:@supabase/supabase-js@2";
import {
  getLegacyRoomLookup,
  shouldBlockAssignedRoomInLegacyLiveQuiz,
} from "./legacy-room-guard.ts";
import { sanitizeLiveQuizRosterParticipant } from "../_shared/live-quiz-roster.ts";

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

function shuffle<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function statusFor(message: string): number {
  const code = message.toUpperCase();

  if (code.includes("ROOM_REQUEST_RATE_LIMITED")) return 429;
  if (code.includes("ROOM_UNAVAILABLE")) return 410;

  if (
    code.includes("LIVE_QUIZ_LIMIT_REACHED") ||
    code.includes("LIVE_QUIZ_PARTICIPANT_LIMIT_REACHED") ||
    code.includes("HOST_ONLY") ||
    code.includes("NOT_A_PARTICIPANT") ||
    code.includes("HOST_CANNOT_LEAVE")
  ) return 403;

  if (
    code.includes("ROOM_NOT_FOUND") ||
    code.includes("PROFILE_NOT_FOUND")
  ) return 404;

  if (
    code.includes("ROOM_FULL") ||
    code.includes("HOST_PARTICIPATION_DISABLED") ||
    code.includes("ROOM_LOCKED") ||
    code.includes("LATE_JOIN_DISABLED") ||
    code.includes("ALREADY") ||
    code.includes("QUIZ_EXPIRED") ||
    code.includes("QUIZ_ENDED") ||
    code.includes("QUIZ_NOT_SUBMITTED") ||
    code.includes("PARTICIPANT_LEFT")
  ) return 409;

  if (
    code.includes("INVALID") ||
    code.includes("REQUIRED") ||
    code.includes("OUTSIDE")
  ) return 400;

  return 500;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return respond({ error: "Method not allowed" }, 405);

  try {
    const authorization = req.headers.get("Authorization") ?? "";
    const token = authorization.replace(/^Bearer\s+/i, "");
    if (!token || token === authorization) return respond({ error: "Sign in to use Live Quiz." }, 401);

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

    const requestBody: unknown = await req.json();
    if (!requestBody || typeof requestBody !== "object" || Array.isArray(requestBody)) {
      return respond({ error: "Invalid request body." }, 400);
    }
    const body = requestBody as Record<string, unknown>;
    const action = typeof body.action === "string" ? body.action : "";

    if (action === "join" || action === "get") {
      const { data: rateLimit, error: rateLimitError } = await admin.rpc(
        "live_quiz_check_join_rate_limit_internal",
        {
          p_user_id: user.id,
          p_action: action,
        },
      );

      if (rateLimitError) throw rateLimitError;

      if (rateLimit?.allowed === false) {
        return respond({
          error: "Too many room requests. Please try again shortly.",
          code: "ROOM_REQUEST_RATE_LIMITED",
        }, 429);
      }
    }

    const roomLookup = getLegacyRoomLookup(action, body);
    if (roomLookup?.column === "room_code") {
      const { data: room, error } = await admin.from("quiz_rooms")
        .select("session_mode")
        .eq("room_code", roomLookup.value)
        .maybeSingle();
      if (error) throw error;
      if (shouldBlockAssignedRoomInLegacyLiveQuiz(action, body, room?.session_mode)) {
        return respond({ error: "Assigned quizzes must be accessed through the assigned quiz flow." }, 403);
      }
    } else if (roomLookup) {
      const { data: room, error } = await admin.from("quiz_rooms")
        .select("session_mode")
        .eq("id", roomLookup.value)
        .maybeSingle();
      if (error) throw error;
      if (shouldBlockAssignedRoomInLegacyLiveQuiz(action, body, room?.session_mode)) {
        return respond({ error: "Assigned quizzes must be accessed through the assigned quiz flow." }, 403);
      }
    }

    const { data: profile, error: profileError } = await admin.from("profiles")
      .select("full_name").eq("user_id", user.id).maybeSingle();
    if (profileError) throw profileError;
    const displayName = String(profile?.full_name ?? "").trim().split(/\s+/)[0] || "Player";

    if (action === "subjects") {
      const quizType = body.quiz_type === "examination" ? "examination" : "general";
      const examination = typeof body.examination === "string"
        ? body.examination.trim().toUpperCase()
        : "";
      const examYear = Number(body.exam_year);

      let query = admin.from("questions")
        .select("subject")
        .eq("is_published", true);

      if (quizType === "examination") {
        if (!["JAMB", "WAEC", "NECO"].includes(examination) ||
            !Number.isInteger(examYear) ||
            examYear < 2000 ||
            examYear > new Date().getFullYear()) {
          return respond({ error: "Select a valid examination board and year." }, 400);
        }

        query = query
          .eq("examination", examination)
          .eq("year", examYear);
      }

      const { data, error } = await query;
      if (error) throw error;

      const subjects = [...new Set(
        (data ?? [])
          .map((row) => String(row.subject ?? "").trim())
          .filter(Boolean)
      )].sort((a, b) => a.localeCompare(b));

      return respond({ subjects });
    }

    if (action === "generate") {
      const subject = typeof body.subject === "string" ? body.subject.trim() : "";
      const topic = typeof body.topic === "string" ? body.topic.trim().slice(0, 300) : "";
      const count = Number(body.num_questions);
      const difficulty = typeof body.difficulty === "string" &&
        ["easy", "medium", "hard", "mixed"].includes(body.difficulty)
        ? body.difficulty
        : "mixed";
      if (!subject || !topic || !Number.isInteger(count) || count < 5 || count > 50) {
        return respond({ error: "Choose a subject, enter a topic and select 5Ã¢â‚¬â€œ50 questions." }, 400);
      }
      const groqKey = Deno.env.get("GROQ_API_KEY");
      const geminiKey = Deno.env.get("GEMINI_API_KEY");
      if (!groqKey && !geminiKey) {
        console.error("Live Quiz AI is missing both GROQ_API_KEY and GEMINI_API_KEY Edge Function secrets.");
        return respond({ error: "AI question generation is not configured on this server yet. Add GROQ_API_KEY or GEMINI_API_KEY to the Supabase project's Edge Function secrets, then redeploy this function." }, 503);
      }
      const quizType = body.quiz_type === "examination" ? "examination" : "general";
const examination = typeof body.examination === "string" ? body.examination.trim().toUpperCase() : "";
const examYear = Number(body.exam_year);

const examContext = quizType === "examination"
  ? `This is a ${examination} examination quiz for the year ${examYear}. Questions must reflect that examination board and year. Do not mix questions from other examination boards or years.`
  : "This is a general knowledge quiz. Do not restrict questions to JAMB, WAEC, NECO or any examination year.";

const prompt = `Create exactly ${count} original multiple-choice quiz questions for the subject "${subject}" on the topic "${topic}". ${examContext} Difficulty: ${difficulty}. Use clear Nigerian secondary-school level language. Return ONLY a JSON array. Every item must contain question_text, topic (a concise, specific curriculum subtopic, not just the overall subject), optional passage (shared reading passage for comprehension questions), option_a, option_b, option_c, option_d, optional option_e, correct_answer (A, B, C, D or E), explanation, and exam_hint. Distribute questions across meaningful subtopics where possible, and use the same topic spelling for questions about the same concept. Options must be plausible, and exactly one answer must be correct. If correct_answer is E, option_e must be provided. Do not include markdown or explanations outside JSON.`;
      const providers = [
        groqKey && { name: "Groq", url: "https://api.groq.com/openai/v1/chat/completions", key: groqKey, model: "openai/gpt-oss-120b" },
        geminiKey && { name: "Gemini", url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions", key: geminiKey, model: "gemini-3.8-flash" },
      ].filter(Boolean) as { name: string; url: string; key: string; model: string }[];
      type GeneratedQuizQuestion = {
        question_text: string;
        passage?: string | null;
        option_a: string;
        option_b: string;
        option_c: string;
        option_d: string;
        correct_answer: string;
        explanation: string;
        exam_hint: string;
        topic: string;
      };

let questions: GeneratedQuizQuestion[] | null = null;
      let lastStatus = 503;
      const providerFailures: string[] = [];

      // A provider only counts as successful after it returns a complete, valid question set.
      // This means malformed JSON or incomplete questions also trigger the other provider.
      for (const provider of providers) {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 25000);
        try {
          const candidate = await fetch(provider.url, {
            method: "POST",
            signal: controller.signal,
            headers: { Authorization: `Bearer ${provider.key}`, "Content-Type": "application/json" },
            body: JSON.stringify({
              model: provider.model,
              temperature: 0.55,
              messages: [
                {
                  role: "system",
                  content: "You are an expert Nigerian secondary-school teacher and assessment writer. Produce accurate, age-appropriate, curriculum-aligned multiple-choice questions. Return only a valid JSON array, with no markdown fences or text outside the JSON.",
                },
                {
                  role: "user",
                  content: prompt + " Each question must also include a short, student-friendly explanation of why the correct answer is right, and a brief exam_hint or learning tip. Keep explanations accurate and useful for revision.",
                },
              ],
            }),
          });
          if (!candidate.ok) {
            lastStatus = candidate.status;
            const providerBody = await candidate.text();
            providerFailures.push(`${provider.name} HTTP ${candidate.status}`);
            console.error(`Live Quiz ${provider.name} generation failed:`, candidate.status, providerBody.slice(0, 1000));
            continue;
          }

          const completion = await candidate.json();
          const content = String(completion.choices?.[0]?.message?.content ?? "");
          const jsonText = content.match(/\[[\s\S]*\]/)?.[0];
          if (!jsonText) {
            providerFailures.push(`${provider.name} returned no JSON array`);
            console.error(`Live Quiz ${provider.name} returned an invalid question payload.`);
            continue;
          }

          let parsed: unknown;
          try {
            parsed = JSON.parse(jsonText) as unknown;
          } catch {
            providerFailures.push(`${provider.name} returned malformed JSON`);
            console.error(`Live Quiz ${provider.name} returned malformed JSON.`);
            continue;
          }
          if (!Array.isArray(parsed)) {
            providerFailures.push(`${provider.name} response was not an array`);
            continue;
          }

          const parsedItems: unknown[] = parsed;
          const candidateQuestions = parsedItems
          .filter((q: unknown): q is Record<string, unknown> =>
            typeof q === "object" && q !== null && !Array.isArray(q)
          )
          .map((q) => ({
            question_text: String(q.question_text ?? "").trim(),
            passage: typeof q.passage === "string" ? q.passage.trim() || null : null,
            option_a: String(q.option_a ?? "").trim(),
            option_b: String(q.option_b ?? "").trim(),
            option_c: String(q.option_c ?? "").trim(),
            option_d: String(q.option_d ?? "").trim(),
            option_e: String(q.option_e ?? "").trim(),
            correct_answer: String(q.correct_answer ?? "").trim().toUpperCase(),
            explanation: String(q.explanation ?? "").trim(),
            exam_hint: String(q.exam_hint ?? q.learning_tip ?? "").trim(),
            topic: String(q.topic ?? topic).trim().slice(0, 100) || topic,
          }))
          .filter((q) =>
            q.question_text && q.option_a && q.option_b && q.option_c && q.option_d &&
            q.explanation && q.exam_hint &&
            ["A", "B", "C", "D", "E"].includes(q.correct_answer) &&
          (q.correct_answer !== "E" || Boolean(q.option_e))
          );

          if (candidateQuestions.length !== count) {
            providerFailures.push(`${provider.name} returned ${candidateQuestions.length} valid questions; expected ${count}`);
            console.error(`Live Quiz ${provider.name} returned an incomplete question set.`);
            continue;
          }

          questions = candidateQuestions;
          console.info(`Live Quiz question provider selected: ${provider.name}`);
          break;
        } catch (providerError) {
          lastStatus = 503;
          providerFailures.push(`${provider.name} request failed`);
          console.error(`Live Quiz ${provider.name} request failed:`, providerError);
        } finally {
          clearTimeout(timeout);
        }
      }

      if (!questions) {
        return respond({
          error: lastStatus === 429
            ? "Both AI services are currently busy or rate-limited. Please wait a moment and try again."
            : "Neither Groq nor Gemini could produce a complete question set. Please try again shortly.",
        }, lastStatus === 429 ? 429 : 503);
      }
      return respond({ questions });
    }

    if (action === "create") {
            const subject = typeof body.subject === "string" ? body.subject.trim() : "";
      const gameMode = body.game_mode === "duel" ? "duel" : "group";
      const quizType = body.quiz_type === "examination" ? "examination" : "general";
      const examination = typeof body.examination === "string"
        ? body.examination.trim().toUpperCase()
        : "";
      const examYear = Number(body.exam_year);
      const requestedTopic = typeof body.topic === "string" ? body.topic.trim().slice(0, 300) : "";
      const timePerQuestion = 30; // Retained only for legacy scoring compatibility.
      const durationSeconds = Number(body.duration_seconds);
      const requestedCount = Number(body.num_questions);

      if (!subject || !Number.isInteger(requestedCount) || requestedCount < 1 || requestedCount > 100 ||
          !Number.isInteger(durationSeconds) || durationSeconds < 60 || durationSeconds > 10800) {
        return respond({ error: "Choose a subject, 1-100 questions and an overall duration between 1 and 180 minutes." }, 400);
      }

      if (quizType === "examination" &&
          (!["JAMB", "WAEC", "NECO"].includes(examination) ||
           !Number.isInteger(examYear) || examYear < 1980 || examYear > new Date().getFullYear())) {
        return respond({ error: "Choose a valid examination board and exam year." }, 400);
      }

      type LiveQuizQuestion = {
        id: string;
        question_text: string;
        option_a: string;
        option_b: string;
        option_c: string;
        option_d: string;
        option_e?: string | null;
        diagram_url?: string | null;
        passage?: string | null;
        topic?: string | null;
        correct_answer: string;
        explanation?: string | null;
        exam_hint?: string | null;
      };

      let selected: LiveQuizQuestion[] = [];

      if (Array.isArray(body.questions)) {
        if (body.questions.length !== requestedCount || body.questions.length > 50) {
          return respond({
            error: `The AI must provide exactly ${requestedCount} questions. Generate the set again.`,
          }, 400);
        }

        const aiQuestions = body.questions
          .filter((question: unknown): question is Record<string, unknown> =>
            typeof question === "object" && question !== null && !Array.isArray(question)
          )
          .map((question, index): LiveQuizQuestion => ({
            id: `ai-${index + 1}`,
            question_text: String(question.question_text ?? "").trim(),
            passage: typeof question.passage === "string" ? question.passage.trim() || null : null,
            option_a: String(question.option_a ?? "").trim(),
            option_b: String(question.option_b ?? "").trim(),
            option_c: String(question.option_c ?? "").trim(),
            option_d: String(question.option_d ?? "").trim(),
            option_e: String(question.option_e ?? "").trim() || null,
            topic: String(question.topic ?? requestedTopic).trim() || null,
            correct_answer: String(question.correct_answer ?? "").trim().toUpperCase(),
            explanation: String(question.explanation ?? "").trim() || null,
            exam_hint: String(question.exam_hint ?? "").trim() || null,
          }));

        if (aiQuestions.length !== requestedCount) {
          return respond({ error: "Every question must be a valid question object. Generate the questions again." }, 400);
        }

        selected = aiQuestions;

        if (selected.some((question) =>
          !question.question_text || !question.option_a || !question.option_b ||
          !question.option_c || !question.option_d ||
          !["A", "B", "C", "D", "E"].includes(question.correct_answer) ||
          (question.correct_answer === "E" && !question.option_e)
        )) {
          return respond({
            error: "Every question must have valid options and a correct answer. Option E must exist when it is the answer.",
          }, 422);
        }
      } else {
        let bankQuery = admin.from("questions")
          .select("id,subject,topic,question_text,passage,option_a,option_b,option_c,option_d,option_e,diagram_url:diagram_file,correct_answer,explanation,exam_hint")
          .ilike("subject", subject)
          .eq("is_published", true);

        if (quizType === "examination") {
          bankQuery = bankQuery
            .eq("examination", examination)
            .eq("year", examYear);
        }

        const { data: bank, error: bankError } = await bankQuery.limit(1000);
        if (bankError) throw bankError;

        selected = shuffle(bank ?? []).slice(0, requestedCount);

        if (selected.length !== requestedCount) {
          return respond({
            error: `Only ${selected.length} published questions are available. You requested ${requestedCount}. Choose another year, subject or question source.`,
          }, 422);
        }

        if (selected.some((question) =>
          !["A", "B", "C", "D", "E"].includes(String(question.correct_answer).toUpperCase()) ||
          (String(question.correct_answer).toUpperCase() === "E" && !question.option_e)
        )) {
          return respond({ error: "Some bank questions have invalid answer options. Please contact support." }, 422);
        }
      }

      const publicQuestions = selected.map((q) => ({
        id: q.id,
        question_text: q.question_text,
        passage: typeof q.passage === "string" ? q.passage : null,
        option_a: q.option_a,
        option_b: q.option_b,
        option_c: q.option_c,
        option_d: q.option_d,
        option_e: q.option_e || null,
        diagram_url: q.diagram_url || null,
        topic: q.topic || null,
      }));
      const answerKeys = selected.map((q, index) => ({
        question_index: index,
        correct_answer: String(q.correct_answer ?? "").toUpperCase(),
        explanation: q.explanation ?? null,
        exam_hint: q.exam_hint ?? null,
      }));
      if (answerKeys.some((key, index) =>
        !["A", "B", "C", "D", "E"].includes(key.correct_answer) ||
        (key.correct_answer === "E" && !selected[index].option_e)
      )) {
        return respond({ error: "Some questions have invalid answer keys. Please contact support." }, 422);
      }

      const { data, error } = await admin.rpc("live_quiz_create_room_internal", {
        p_user_id: user.id,
        p_subject: subject,
        p_game_mode: gameMode,
        p_time_per_question: timePerQuestion,
        p_duration_seconds: durationSeconds,
        p_questions: publicQuestions,
        p_answer_keys: answerKeys,
        p_display_name: displayName,
        p_quiz_type: quizType,
        p_examination: quizType === "examination" ? examination : null,
        p_exam_year: quizType === "examination" ? examYear : null,
        p_host_participates: body.host_participates === true,
      });
      if (error) throw error;
      return respond({ room: data });
    }

    if (action === "join") {
      const roomCode = typeof body.room_code === "string" ? body.room_code.trim().toUpperCase() : "";
      if (!roomCode) return respond({ error: "Enter a room code." }, 400);
      const { data, error } = await admin.rpc("live_quiz_join_room_internal", {
        p_user_id: user.id,
        p_room_code: roomCode,
        p_display_name: displayName,
      });
      if (error) throw error;
      return respond({ room: data });
    }

    if (action === "host-history") {
      const [activeResult, completedResult] = await Promise.all([
        admin
          .from("quiz_rooms")
          .select("id,room_code,subject,quiz_type,examination,exam_year,num_questions,created_at,ended_at,status")
          .eq("host_id", user.id)
          .eq("session_mode", "live")
          .in("status", ["waiting", "live", "paused"])
          .gt("expires_at", new Date().toISOString())
          .order("created_at", { ascending: false })
          .limit(50),
        admin
          .from("quiz_rooms")
          .select("id,room_code,subject,quiz_type,examination,exam_year,num_questions,created_at,ended_at,status")
          .eq("host_id", user.id)
          .eq("session_mode", "live")
          .eq("status", "ended")
          .order("ended_at", { ascending: false, nullsFirst: false })
          .order("created_at", { ascending: false })
          .limit(10),
      ]);

      if (activeResult.error) throw activeResult.error;
      if (completedResult.error) throw completedResult.error;
      const activeRooms = activeResult.data ?? [];
      const completedRooms = completedResult.data ?? [];
      const allRooms = [...activeRooms, ...completedRooms];
      if (allRooms.length === 0) return respond({ history: [] });

      const roomIds = allRooms.map((room) => room.id);
      const [participantRoomsResult, completedParticipantsResult] = await Promise.all([
        admin
          .from("quiz_participants")
          .select("room_id")
          .in("room_id", roomIds),
        completedRooms.length > 0
          ? admin
            .from("quiz_participants")
            .select("room_id,display_name,score")
            .in("room_id", completedRooms.map((room) => room.id))
            .eq("is_submitted", true)
            .order("score", { ascending: false })
            .order("display_name", { ascending: true })
          : Promise.resolve({ data: [], error: null }),
      ]);

      if (participantRoomsResult.error) throw participantRoomsResult.error;
      if (completedParticipantsResult.error) throw completedParticipantsResult.error;
      const participantCountByRoom = new Map<string, number>();
      for (const participant of participantRoomsResult.data ?? []) {
        participantCountByRoom.set(
          participant.room_id,
          (participantCountByRoom.get(participant.room_id) ?? 0) + 1,
        );
      }

      const participantsByRoom = new Map<string, Array<{
        display_name: string;
        score: number;
      }>>();
      for (const participant of completedParticipantsResult.data ?? []) {
        const roomParticipants = participantsByRoom.get(participant.room_id) ?? [];
        roomParticipants.push({
          display_name: participant.display_name,
          score: participant.score,
        });
        participantsByRoom.set(participant.room_id, roomParticipants);
      }

      return respond({
        history: allRooms.map((room) => ({
          ...room,
          participant_count: participantCountByRoom.get(room.id) ?? 0,
          can_delete: room.status === "ended",
          participants: participantsByRoom.get(room.id) ?? [],
        })),
      });
    }

    if (action === "delete-ended-room") {
      const roomId = typeof body.room_id === "string" ? body.room_id.trim() : "";
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(roomId)) {
        return respond({ error: "A valid quiz room ID is required." }, 400);
      }

      const { data: deletedRoom, error: deleteError } = await admin
        .from("quiz_rooms")
        .delete()
        .eq("id", roomId)
        .eq("host_id", user.id)
        .eq("session_mode", "live")
        .eq("status", "ended")
        .select("id")
        .maybeSingle();

      if (deleteError) throw deleteError;
      if (!deletedRoom) {
        return respond({ error: "Only the host can permanently delete a completed live quiz." }, 404);
      }

      return respond({ deleted: true, room_id: deletedRoom.id });
    }

    if (action === "get") {
      const roomCode = typeof body.room_code === "string" ? body.room_code.trim().toUpperCase() : "";
      if (!roomCode) return respond({ error: "Room code is required." }, 400);
      const { data: room, error: roomError } = await admin.from("quiz_rooms")
        .select("id,host_id,subject,game_mode,num_questions,time_per_question,room_code,status,current_question_index,questions,question_started_at,reveal_until,expires_at,created_at,quiz_type,examination,exam_year,title,session_mode,answer_reveal_mode,duration_seconds,assignment_deadline,max_participants,min_participants,allow_late_join,is_locked,host_participates,shuffle_questions,shuffle_options,calculator_allowed,paused_at,paused_remaining_seconds,paused_duration_remaining_seconds,paused_reveal_remaining_seconds,started_at,ended_at,class_id")
        .eq("room_code", roomCode).maybeSingle();
      if (roomError) throw roomError;
      if (!room) return respond({ error: "ROOM_NOT_FOUND" }, 404);
      if (new Date(room.expires_at).getTime() <= Date.now() && room.status !== "ended") {
        return respond({ error: "This quiz session has expired." }, 410);
      }
      const { host_id: hostId, ...safeRoom } = room;
      const { data: participants, error: participantsError } = await admin.from("quiz_participants")
        .select("id,user_id,display_name,score,is_connected,joined_at,is_submitted,submitted_at,left_at")
        .eq("room_id", room.id).order("joined_at", { ascending: true });
      if (participantsError) throw participantsError;
      const isHost = hostId === user.id;
      const ownParticipant = (participants ?? []).find((p) => p.user_id === user.id);
      const hasParticipantRecord = Boolean(ownParticipant);
      const hasLeft = Boolean(ownParticipant?.left_at);
      const isParticipant = hasParticipantRecord && (!isHost || room.host_participates);

      if (!isHost && !isParticipant) {
        return respond({ error: "You must join this room before viewing it." }, 403);
      }

      // Departed learners may see their departure screen, not active quiz content.
      if (!isHost && isParticipant && hasLeft && room.status !== "ended") {
        return respond({
          room: { ...safeRoom, questions: [] },
          participants: [],
          my_answers: [],
          my_is_submitted: Boolean(ownParticipant?.is_submitted),
          my_has_left: true,
          is_host: false,
          is_participant: true,
        });
      }

      let myAnswers: Array<{ question_index: number; selected_option: string | null }> = [];
      let myIsSubmitted = false;
      let myHasLeft = false;
      if (isParticipant) {
        const [{ data: answers, error: answerError }, { data: participant, error: participantError }] = await Promise.all([
          admin.from("quiz_answers")
            .select("question_index,selected_option")
            .eq("room_id", room.id)
            .eq("user_id", user.id)
            .order("question_index", { ascending: true }),
          admin.from("quiz_participants")
            .select("is_submitted,left_at")
            .eq("room_id", room.id)
            .eq("user_id", user.id)
            .maybeSingle(),
        ]);
        if (answerError) throw answerError;
        if (participantError) throw participantError;
        myAnswers = answers ?? [];
        myIsSubmitted = Boolean(participant?.is_submitted);
        myHasLeft = Boolean(participant?.left_at);
      }

      return respond({
        room: safeRoom,
        participants: (participants ?? [])
          .filter((participant) => !(isHost && !room.host_participates && participant.user_id === user.id))
          .map((participant) => sanitizeLiveQuizRosterParticipant(participant, user.id, hostId)),
        my_answers: myAnswers,
        my_is_submitted: myIsSubmitted,
        my_has_left: myHasLeft,
        is_host: isHost,
        is_participant: isParticipant,
      });
    }

    if (action === "rematch") {
      const oldRoomId = getLegacyRoomLookup(action, body)?.value ?? "";
      if (!oldRoomId) return respond({ error: "Room ID is required." }, 400);
      const { data, error } = await admin.rpc("live_quiz_rematch_room_internal", {
        p_user_id: user.id,
        p_old_room_id: oldRoomId,
        p_display_name: displayName,
      });
      if (error) throw error;
      return respond({ room: data });
    }

    if (action === "results") {
      const roomId = typeof body.room_id === "string" ? body.room_id : "";
      if (!roomId) return respond({ error: "Room ID is required." }, 400);

      const { data: room, error: roomError } = await admin
        .from("quiz_rooms")
        .select("id,status,host_id,host_participates,questions,started_at,duration_seconds")
        .eq("id", roomId)
        .maybeSingle();

      if (roomError) throw roomError;
      if (!room) return respond({ error: "ROOM_NOT_FOUND" }, 404);

      const isHost = room.host_id === user.id;
      if (room.status !== "ended" && !(isHost && room.status === "live")) {
        return respond({ error: "Quiz results are not available yet." }, 403);
      }

      const { data: participant, error: participantError } = await admin
        .from("quiz_participants")
        .select("user_id,submitted_at,is_submitted")
        .eq("room_id", roomId)
        .eq("user_id", user.id)
        .maybeSingle();

      if (participantError) throw participantError;
      const isParticipant = Boolean(participant) && (!isHost || room.host_participates);
      if (!isParticipant && !isHost) {
        return respond({ error: "You are not a participant in this quiz." }, 403);
      }

      let hostAnalytics = undefined;
      if (isHost) {
        const { data, error } = await admin.rpc("live_quiz_host_analytics_internal", {
          p_user_id: user.id,
          p_room_id: roomId,
        });
        if (error) throw error;
        hostAnalytics = data;
      }

      if (room.status === "live") {
        return respond({
          answers: [],
          is_host: true,
          is_participant: isParticipant,
          host_analytics: hostAnalytics,
        });
      }

      if (!isParticipant || !participant || !participant.is_submitted) {
        return respond({
          answers: [],
          is_host: isHost,
          is_participant: isParticipant,
          host_analytics: hostAnalytics,
        });
      }

      const { data: answers, error: answersError } = await admin
        .from("quiz_answers")
        .select("question_index,selected_option,is_correct,time_taken")
        .eq("room_id", roomId)
        .eq("user_id", user.id)
        .order("question_index", { ascending: true });

      if (answersError) throw answersError;

      const startedAt = room.started_at ? Date.parse(room.started_at) : Number.NaN;
      const submittedAt = participant.submitted_at ? Date.parse(participant.submitted_at) : Number.NaN;
      const secondsUsed = Number.isFinite(startedAt) && Number.isFinite(submittedAt)
        ? Math.min(
          Number(room.duration_seconds) || 0,
          Math.max(0, Math.floor((submittedAt - startedAt) / 1000)),
        )
        : null;

      return respond({
        answers: answers ?? [],
        seconds_used: secondsUsed,
        is_host: isHost,
        is_participant: true,
        host_analytics: hostAnalytics,
      });
    }
    if (action === "submit") {
      const roomId = typeof body.room_id === "string" ? body.room_id : "";
      const questionIndex = Number(body.question_index);
      const selectedOption = body.selected_option == null ? null : String(body.selected_option).toUpperCase();
      if (!roomId || !Number.isInteger(questionIndex) ||
          (selectedOption !== null && !["A", "B", "C", "D", "E"].includes(selectedOption))) {
        return respond({ error: "Invalid answer submission." }, 400);
      }
      const { data, error } = await admin.rpc("live_quiz_save_answer_internal", {
        p_user_id: user.id,
        p_room_id: roomId,
        p_question_index: questionIndex,
        p_selected_option: selectedOption,
      });
      if (error) throw error;
      return respond({ result: data });
    }

    if (action === "leave") {
      const roomId = typeof body.room_id === "string" ? body.room_id : "";
      if (!roomId) return respond({ error: "Room ID is required." }, 400);

      const { data, error } = await admin.rpc("live_quiz_leave_participant_internal", {
        p_user_id: user.id,
        p_room_id: roomId,
      });

      if (error) throw error;
      return respond({ result: data });
    }
    if (action === "finalize") {
      const roomId = typeof body.room_id === "string" ? body.room_id : "";
      if (!roomId) return respond({ error: "Room ID is required." }, 400);
      const { data, error } = await admin.rpc("live_quiz_finalize_participant_internal", {
        p_user_id: user.id,
        p_room_id: roomId,
      });
      if (error) throw error;
      return respond({ result: data });
    }
    if (action === "end_now") {
      const roomId = typeof body.room_id === "string" ? body.room_id : "";
      if (!roomId) return respond({ error: "Room ID is required." }, 400);

      const { data, error } = await admin.rpc("live_quiz_end_room_internal", {
        p_user_id: user.id,
        p_room_id: roomId,
      });

      if (error) throw error;
      return respond({ result: data });
    }
    if (action === "pause" || action === "resume" || action === "end") {
      const roomId = typeof body.room_id === "string" ? body.room_id : "";
      if (!roomId) return respond({ error: "Room ID is required." }, 400);

      const rpcByAction: Record<string, string> = {
        pause: "live_quiz_pause_room_internal",
        resume: "live_quiz_resume_room_internal",
        end: "live_quiz_finalize_expired_room_internal",
      };

      const { data, error } = await admin.rpc(rpcByAction[action], {
        p_user_id: user.id,
        p_room_id: roomId,
      });

      if (error) throw error;
      return respond({ result: data });
    }

    if (action === "lock" || action === "unlock" || action === "set_lock") {
      const roomId = typeof body.room_id === "string" ? body.room_id : "";
      if (!roomId) return respond({ error: "Room ID is required." }, 400);

      const locked = action === "lock"
        ? true
        : action === "unlock"
          ? false
          : body.locked;

      if (typeof locked !== "boolean") {
        return respond({ error: "A boolean locked value is required." }, 400);
      }

      const { data, error } = await admin.rpc("live_quiz_set_room_lock_internal", {
        p_user_id: user.id,
        p_room_id: roomId,
        p_locked: locked,
      });

      if (error) throw error;
      return respond({ result: data });
    }

    if (action === "start" || action === "advance") {
      const roomId = typeof body.room_id === "string" ? body.room_id : "";
      if (!roomId) return respond({ error: "Room ID is required." }, 400);
      const rpc = action === "start" ? "live_quiz_start_room_internal" : "live_quiz_advance_room_internal";
      const { data, error } = await admin.rpc(rpc, { p_user_id: user.id, p_room_id: roomId });
      if (error) throw error;
      return respond({ result: data });
    }

    return respond({ error: "Unknown Live Quiz action." }, 400);
  } catch (error) {
    const message = error instanceof Error ? error.message : typeof error === "object" && error !== null && "message" in error && typeof error.message === "string" ? error.message : "Unexpected server error";
    console.error("live-quiz failed:", error);
    const status = statusFor(message);
    const normalizedMessage = message.toUpperCase();
    const safeMessage = normalizedMessage.includes("LIVE_QUIZ_PARTICIPANT_LIMIT_REACHED")
      ? "You have used all 4 free Live Quiz plays as a participant. Upgrade to ROCKCBT PRO for ₦2,500 (one-time lifetime payment) to answer more quizzes."
      : normalizedMessage.includes("LIVE_QUIZ_LIMIT_REACHED")
        ? "You have used your 2 free live quiz sessions. Upgrade to ROCKCBT PRO for ₦2,500 (one-time lifetime payment) for unlimited access."
        : normalizedMessage.includes("NOT_A_PARTICIPANT")
          ? "This account is hosting the quiz but is not registered as a player. Join with a player account or enable host participation when creating a new quiz."
          : normalizedMessage.includes("HOST_ONLY")
            ? "Only the quiz host can perform this action."
            : normalizedMessage.includes("HOST_PARTICIPATION_DISABLED")
              ? "Host participation was disabled when this quiz was created. You can manage the room, but cannot join as a player."
            : normalizedMessage.includes("ROOM_FULL")
              ? "This 1-vs-1 battle already has two players."
              : normalizedMessage.includes("ROOM_NOT_FOUND")
                ? "Quiz room not found."
                : normalizedMessage.includes("REVEAL_PERIOD_ACTIVE") || normalizedMessage.includes("QUESTION_TIMER_ACTIVE")
                  ? "The current question is still active."
                  : normalizedMessage.toLowerCase().includes("profile not found")
                    ? "Your player profile could not be found. Please sign out and sign in again."
                    : "The quiz server could not complete this request. Please retry; support diagnostics have been recorded.";
    return respond({ error: safeMessage, code: message.slice(0, 160) }, status);
  }
});
