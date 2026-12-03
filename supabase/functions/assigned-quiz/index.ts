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
  if (message.includes("NOT_ASSIGNED") || message.includes("NOT_AN_ASSIGNED_QUIZ") ||
      message.includes("CLASS_NOT_OWNED") || message.includes("HOST_CANNOT_ATTEMPT")) return 403;
  if (message.includes("DEADLINE") || message.includes("CLOSED") ||
      message.includes("EXPIRED") || message.includes("NOT_ACTIVE") ||
      message.includes("FULL") || message.includes("TOO_LATE") ||
      message.includes("REGISTRATION_CLOSED")) return 409;
  if (message.includes("INVALID") || message.includes("ANSWER_KEY_NOT_FOUND")) return 400;
  return 500;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return respond({ error: "Method not allowed." }, 405);

  try {
    const authorization = req.headers.get("Authorization") ?? "";
    const token = authorization.replace(/^Bearer\s+/i, "");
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
    const displayName = String(profile?.full_name ?? "").trim().split(/\s+/)[0] || "Student";



    if (action === "preview_sdashapi") {
      const providerSubject = typeof body.provider_subject === "string" ? body.provider_subject.trim().toLowerCase() : "";
      const examination = typeof body.examination === "string" ? body.examination.trim().toUpperCase() : "";
      const year = Number(body.exam_year);
      const count = Number(body.num_questions);
      if (!/^[a-z][a-z0-9_-]{1,49}$/.test(providerSubject) ||
          !["JAMB", "WAEC", "NECO"].includes(examination) ||
          !Number.isInteger(year) || year < 1980 || year > new Date().getFullYear() ||
          !Number.isInteger(count) || count < 1 || count > 100) {
        return respond({ error: "Choose a valid examination, year, subject and question count." }, 400);
      }
      const providerEnvironment = (Deno.env.get("SDASHAPI_ENV") ?? "sandbox").trim().toLowerCase();
      if (providerEnvironment !== "sandbox" && providerEnvironment !== "production") {
        return respond({ error: "Invalid question-provider environment configuration." }, 500);
      }
      const accessToken = providerEnvironment === "production"
        ? Deno.env.get("SDASHAPI_PRODUCTION_ACCESS_TOKEN")
        : Deno.env.get("SDASHAPI_ACCESS_TOKEN");
      if (!accessToken) {
        return respond({
          error: providerEnvironment === "production"
            ? "The production SdashAPI token is not configured."
            : "The sandbox SdashAPI token is not configured.",
          code: "PROVIDER_TOKEN_MISSING",
        }, 503);
      }
      const providerType = examination === "JAMB" ? "utme" : examination === "NECO" ? "neco" : "wassce";
      const providerUrl = new URL("https://sdashapi.com/api/v2/q");
      providerUrl.searchParams.set("subject", providerSubject);
      providerUrl.searchParams.set("type", providerType);
      providerUrl.searchParams.set("year", String(year));
      providerUrl.searchParams.set("limit", String(count));
      let upstream: Response;
      try {
        upstream = await fetch(providerUrl, {
          headers: { AccessToken: accessToken, Accept: "application/json" },
          signal: AbortSignal.timeout(25000),
        });
      } catch {
        return respond({ error: "SdashAPI could not be reached. Please try again.", code: "PROVIDER_UNAVAILABLE" }, 503);
      }
      const raw = await upstream.text();
      let payload: unknown;
      try { payload = JSON.parse(raw); } catch {
        return respond({ error: "SdashAPI returned an invalid response." }, 502);
      }
      if (!upstream.ok) {
        const message = upstream.status === 401 ? "The SdashAPI token is invalid." :
          upstream.status === 403 ? "This exam selection is not available on your SdashAPI plan." :
          upstream.status === 404 ? "No questions were found for this subject and year." :
          upstream.status === 429 ? "SdashAPI request quota has been reached. Try again later." :
          "SdashAPI could not provide questions right now.";
        return respond({ error: message, code: "PROVIDER_REQUEST_FAILED" }, upstream.status === 429 ? 429 : upstream.status === 404 ? 404 : upstream.status === 403 ? 403 : 503);
      }
      const root = payload && typeof payload === "object" ? payload as Record<string, unknown> : {};
      const rows = Array.isArray(payload) ? payload :
        Array.isArray(root.data) ? root.data :
        root.question && typeof root.question === "object" ? [root.question] :
        root.data && typeof root.data === "object" ? [root.data] : [];
      const seen = new Set<string>();
      const questions = rows.filter((item): item is Record<string, unknown> =>
        !!item && typeof item === "object" && !Array.isArray(item)
      ).map((item) => {
        const opts = item.options ?? item.option;
        const sourceOptions = opts && typeof opts === "object" ? opts as Record<string, unknown> : {};
        const options: Record<string, string> = {};
        for (const letter of ["A", "B", "C", "D", "E"]) {
          const value = sourceOptions[letter] ?? sourceOptions[letter.toLowerCase()];
          if (typeof value === "string" && value.trim()) options[letter] = value.trim();
        }
        const answer = String(item.answer ?? "").trim().toUpperCase();
        return {
          question_text: typeof item.question === "string" ? item.question.trim() : "",
          passage: typeof item.passage === "string" ? item.passage : null,
          option_a: options.A ?? "", option_b: options.B ?? "",
          option_c: options.C ?? "", option_d: options.D ?? "",
          option_e: options.E ?? null,
          diagram_url: typeof item.image === "string" ? item.image : null,
          topic: typeof item.topic === "string" ? item.topic : null,
          correct_answer: answer,
          explanation: typeof item.solution === "string" ? item.solution : "",
          exam_hint: "",
          provider_id: String(item.id ?? ""),
        };
      }).filter((q) => {
        const id = q.provider_id;
        if (!/^\\d+$/.test(id) || seen.has(id) || !q.question_text ||
            !q.option_a || !q.option_b || !q.option_c || !q.option_d ||
            !["A", "B", "C", "D", "E"].includes(q.correct_answer) ||
            (q.correct_answer === "E" && !q.option_e)) return false;
        seen.add(id);
        return true;
      });
      if (questions.length !== count) {
        return respond({
          error: `SdashAPI returned ${questions.length} valid questions, but ${count} were requested. Choose a different year or reduce the count.`,
          code: "INSUFFICIENT_QUESTIONS",
        }, 422);
      }
      return respond({ questions: questions.map(q => ({
        question_text: q.question_text,
        passage: q.passage,
        option_a: q.option_a,
        option_b: q.option_b,
        option_c: q.option_c,
        option_d: q.option_d,
        option_e: q.option_e,
        diagram_url: q.diagram_url,
        topic: q.topic,
        provider_id: q.provider_id,
      })) });
    }

    if (action === "class_create") {
      const name = typeof body.name === "string" ? body.name.trim().slice(0, 100) : "";
      const description = typeof body.description === "string" ? body.description.trim().slice(0, 500) : null;
      if (name.length < 1) return respond({ error: "Enter a class name." }, 400);
      const inviteCode = crypto.randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase();
      const { data, error } = await admin.from("quiz_classes")
        .insert({ owner_id: user.id, name, description, invite_code: inviteCode })
        .select("id,name,description,invite_code,created_at")
        .single();
      if (error) {
        if (error.code === "23505") return respond({ error: "You already have a class with that name. Choose another name." }, 409);
        throw error;
      }
      return respond({ class: data });
    }

    if (action === "class_list") {
      const owned: Array<{ id: string; name: string; description: string | null; invite_code: string; created_at: string }> = [];
      for (let offset = 0; ; offset += 1000) {
        const { data: page, error } = await admin.from("quiz_classes")
          .select("id,name,description,invite_code,created_at")
          .eq("owner_id", user.id)
          .order("created_at", { ascending: false })
          .order("id", { ascending: true })
          .range(offset, offset + 999);
        if (error) throw error;
        owned.push(...(page ?? []));
        if (!page || page.length < 1000) break;
      }

      const memberships: Array<{
        class_id: string;
        display_name: string | null;
        joined_at: string;
        quiz_classes: { id: string; name: string; description: string | null; invite_code: string; owner_id: string } | null;
      }> = [];
      for (let offset = 0; ; offset += 1000) {
        const { data: page, error } = await admin.from("quiz_class_members")
          .select("class_id,display_name,joined_at,quiz_classes(id,name,description,invite_code,owner_id)")
          .eq("student_id", user.id)
          .order("joined_at", { ascending: false })
          .order("class_id", { ascending: true })
          .range(offset, offset + 999);
        if (error) throw error;
        memberships.push(...(page ?? []) as typeof memberships);
        if (!page || page.length < 1000) break;
      }
      return respond({
        owned_classes: owned,
        joined_classes: memberships.map(m => ({ ...(m.quiz_classes ?? {}), joined_at: m.joined_at })),
      });
    }

    if (action === "class_join") {
      const inviteCode = typeof body.invite_code === "string" ? body.invite_code.trim().toUpperCase() : "";
      if (!/^[A-F0-9]{8}$/.test(inviteCode)) return respond({ error: "Enter a valid 8-character class code." }, 400);
      const { data: target, error: targetError } = await admin.from("quiz_classes")
        .select("id,name,owner_id").eq("invite_code", inviteCode).maybeSingle();
      if (targetError) throw targetError;
      if (!target) return respond({ error: "No class was found for that code." }, 404);
      if (target.owner_id === user.id) return respond({ error: "You already manage this class." }, 409);
      const { error } = await admin.from("quiz_class_members").upsert({
        class_id: target.id,
        student_id: user.id,
        added_by: target.owner_id,
        display_name: displayName,
      }, { onConflict: "class_id,student_id" });
      if (error) throw error;
      return respond({ joined: { id: target.id, name: target.name } });
    }

    if (action === "teacher_assignments") {
      const rooms: Array<{
        id: string; title: string | null; subject: string; room_code: string;
        num_questions: number; duration_seconds: number; assignment_deadline: string;
        status: string; created_at: string; class_id: string | null;
      }> = [];
      for (let offset = 0; ; offset += 1000) {
        const { data: page, error } = await admin.from("quiz_rooms")
          .select("id,title,subject,room_code,num_questions,duration_seconds,assignment_deadline,status,created_at,class_id")
          .eq("host_id", user.id)
          .eq("session_mode", "assigned")
          .order("created_at", { ascending: false })
          .order("id", { ascending: true })
          .range(offset, offset + 999);
        if (error) throw error;
        rooms.push(...(page ?? []));
        if (!page || page.length < 1000) break;
      }
      const roomIds = rooms.map(room => room.id);
      if (roomIds.length === 0) return respond({ assignments: [] });

      // PostgREST may cap a response at 1,000 rows. Page both datasets so
      // teacher reports do not silently omit students in larger assignments.
      const attemptRows: Array<{
        room_id: string;
        user_id: string;
        status: string;
        score: number | null;
        total_questions: number;
        started_at: string | null;
        deadline_at: string | null;
        submitted_at: string | null;
      }> = [];
      for (let offset = 0; ; offset += 1000) {
        const { data, error } = await admin.from("quiz_attempts")
          .select("room_id,user_id,status,score,total_questions,started_at,deadline_at,submitted_at")
          .in("room_id", roomIds)
          .order("created_at", { ascending: false })
          .order("id", { ascending: true })
          .range(offset, offset + 999);
        if (error) throw error;
        attemptRows.push(...(data ?? []));
        if (!data || data.length < 1000) break;
      }

      const participants: Array<{ room_id: string; user_id: string; display_name: string | null }> = [];
      for (let offset = 0; ; offset += 1000) {
        const { data, error } = await admin.from("quiz_participants")
          .select("room_id,user_id,display_name")
          .in("room_id", roomIds)
          .order("room_id", { ascending: true })
          .order("user_id", { ascending: true })
          .range(offset, offset + 999);
        if (error) throw error;
        participants.push(...(data ?? []));
        if (!data || data.length < 1000) break;
      }

      const participantNames = new Map(participants.map(person => [
        `${person.room_id}:${person.user_id}`,
        person.display_name,
      ]));
      const assignments = rooms.map(room => {
        const roomAttempts = attemptRows.filter(attempt => attempt.room_id === room.id);
        return {
          ...room,
          attempt_count: roomAttempts.length,
          submitted_count: roomAttempts.filter(attempt => attempt.status === "submitted" || attempt.status === "expired").length,
          attempts: roomAttempts.map(attempt => ({
            ...attempt,
            display_name: participantNames.get(`${attempt.room_id}:${attempt.user_id}`) ?? "Student",
          })),
        };
      });
      return respond({ assignments });
    }

    if (action === "class_roster") {
      const classId = typeof body.class_id === "string" ? body.class_id : "";
      if (!classId) return respond({ error: "Class ID is required." }, 400);
      const { data: owned, error: ownerError } = await admin.from("quiz_classes")
        .select("id").eq("id", classId).eq("owner_id", user.id).maybeSingle();
      if (ownerError) throw ownerError;
      if (!owned) return respond({ error: "Only the class teacher can view its roster." }, 403);
      const members: Array<{ student_id: string; display_name: string | null; joined_at: string }> = [];
      for (let offset = 0; ; offset += 1000) {
        const { data: page, error } = await admin.from("quiz_class_members")
          .select("student_id,display_name,joined_at")
          .eq("class_id", classId)
          .order("joined_at", { ascending: true })
          .order("student_id", { ascending: true })
          .range(offset, offset + 999);
        if (error) throw error;
        members.push(...(page ?? []));
        if (!page || page.length < 1000) break;
      }
      return respond({ members });
    }

    if (action === "create") {
      const title = typeof body.title === "string" ? body.title.trim().slice(0, 120) : "";
      const subject = typeof body.subject === "string" ? body.subject.trim() : "";
      const questionCount = Number(body.num_questions);
      const durationSeconds = Number(body.duration_seconds);
      const deadline = typeof body.assignment_deadline === "string" ? new Date(body.assignment_deadline) : null;
      const quizType = body.quiz_type === "examination" ? "examination" : "general";
      const examination = typeof body.examination === "string" ? body.examination.trim().toUpperCase() : "";
      const examYear = Number(body.exam_year);
      const classId = typeof body.class_id === "string" && body.class_id ? body.class_id : null;
      const maxParticipants = body.max_participants === undefined ? 100 : Number(body.max_participants);
      const allowLateJoin = body.allow_late_join === true;

      if (!title || !subject || !Number.isInteger(questionCount) || questionCount < 1 || questionCount > 100 ||
          !Number.isInteger(durationSeconds) || durationSeconds < 60 || durationSeconds > 86400 ||
          !deadline || Number.isNaN(deadline.getTime()) || deadline.getTime() <= Date.now() ||
          deadline.getTime() > Date.now() + 90 * 24 * 60 * 60 * 1000 ||
          !Number.isInteger(maxParticipants) || maxParticipants < 2 || maxParticipants > 1000) {
        return respond({ error: "Enter valid assignment details. The deadline must be within the next 90 days." }, 400);
      }
      if (quizType === "examination" &&
          (!["JAMB", "WAEC", "NECO"].includes(examination) ||
           !Number.isInteger(examYear) || examYear < 1980 || examYear > new Date().getFullYear())) {
        return respond({ error: "Choose a valid examination board and year." }, 400);
      }

      const questionSource = body.question_source === "ai" || body.question_source === "sdashapi"
        ? body.question_source : "";
      const suppliedQuestions = Array.isArray(body.questions) ? body.questions : [];
      if (!questionSource) return respond({ error: "Choose AI-generated questions or SdashAPI past questions." }, 400);
      if (suppliedQuestions.length !== questionCount) {
        return respond({ error: "The previewed question count does not match the assignment count. Preview the questions again." }, 422);
      }
      let trustedQuestions = suppliedQuestions;
      if (questionSource === "sdashapi") {
        const providerSubject = typeof body.provider_subject === "string" ? body.provider_subject.trim().toLowerCase() : "";
        if (!/^[a-z][a-z0-9_-]{1,49}$/.test(providerSubject)) {
          return respond({ error: "The selected subject has no valid SdashAPI mapping." }, 400);
        }
        const providerEnvironment = (Deno.env.get("SDASHAPI_ENV") ?? "sandbox").trim().toLowerCase();
        const accessToken = providerEnvironment === "production"
          ? Deno.env.get("SDASHAPI_PRODUCTION_ACCESS_TOKEN")
          : Deno.env.get("SDASHAPI_ACCESS_TOKEN");
        if (!accessToken || !["sandbox", "production"].includes(providerEnvironment)) {
          return respond({ error: "SdashAPI is not configured for the active environment. Check the server token." }, 503);
        }
        const providerType = examination === "JAMB" ? "utme" : examination === "NECO" ? "neco" : "wassce";
        const providerUrl = new URL("https://sdashapi.com/api/v2/q");
        providerUrl.searchParams.set("subject", providerSubject);
        providerUrl.searchParams.set("type", providerType);
        providerUrl.searchParams.set("year", String(examYear));
        providerUrl.searchParams.set("limit", String(questionCount));
        let upstream: Response;
        try {
          upstream = await fetch(providerUrl, {
            headers: { AccessToken: accessToken, Accept: "application/json" },
            signal: AbortSignal.timeout(25000),
          });
        } catch {
          return respond({ error: "SdashAPI could not be reached while securing the assignment. Please try again." }, 503);
        }
        const raw = await upstream.text();
        let payload: unknown;
        try { payload = JSON.parse(raw); } catch {
          return respond({ error: "SdashAPI returned an invalid response while creating the assignment." }, 502);
        }
        if (!upstream.ok) {
          const message = upstream.status === 401 ? "The SdashAPI token is invalid." :
            upstream.status === 403 ? "This exam selection is not available on your SdashAPI plan." :
            upstream.status === 404 ? "No questions were found for this subject and year." :
            upstream.status === 429 ? "SdashAPI request quota has been reached. Try again later." :
            "SdashAPI could not provide questions right now.";
          return respond({ error: message }, upstream.status === 429 ? 429 : upstream.status === 404 ? 404 : upstream.status === 403 ? 403 : 503);
        }
        const root = payload && typeof payload === "object" ? payload as Record<string, unknown> : {};
        const rows = Array.isArray(payload) ? payload :
          Array.isArray(root.data) ? root.data :
          root.question && typeof root.question === "object" ? [root.question] :
          root.data && typeof root.data === "object" ? [root.data] : [];
        const seen = new Set<string>();
        trustedQuestions = rows.filter((item): item is Record<string, unknown> =>
          !!item && typeof item === "object" && !Array.isArray(item)
        ).map(item => {
          const opts = item.options ?? item.option;
          const sourceOptions = opts && typeof opts === "object" ? opts as Record<string, unknown> : {};
          const option = (letter: string) => {
            const value = sourceOptions[letter] ?? sourceOptions[letter.toLowerCase()];
            return typeof value === "string" ? value.trim() : "";
          };
          return {
            provider_id: String(item.id ?? ""),
            question_text: typeof item.question === "string" ? item.question.trim() : "",
            passage: typeof item.passage === "string" ? item.passage : null,
            option_a: option("A"), option_b: option("B"), option_c: option("C"), option_d: option("D"),
            option_e: option("E") || null,
            diagram_url: typeof item.image === "string" ? item.image : null,
            topic: typeof item.topic === "string" ? item.topic : null,
            correct_answer: String(item.answer ?? "").trim().toUpperCase(),
            explanation: typeof item.solution === "string" ? item.solution : null,
            exam_hint: null,
          };
        }).filter(q => {
          if (!/^\\d+$/.test(q.provider_id) || seen.has(q.provider_id) ||
              !q.question_text || !q.option_a || !q.option_b || !q.option_c || !q.option_d ||
              !["A", "B", "C", "D", "E"].includes(q.correct_answer) ||
              (q.correct_answer === "E" && !q.option_e)) return false;
          seen.add(q.provider_id);
          return true;
        });
        if (trustedQuestions.length !== questionCount) {
          return respond({ error: "SdashAPI could not return the same complete question set at creation time. Please preview again or choose a different selection." }, 422);
        }
        const samePreview = trustedQuestions.every((q, index) => {
          const preview = suppliedQuestions[index] as Record<string, unknown>;
          return preview && q.question_text === preview.question_text &&
            q.option_a === preview.option_a && q.option_b === preview.option_b &&
            q.option_c === preview.option_c && q.option_d === preview.option_d &&
            (q.option_e ?? null) === (preview.option_e ?? null);
        });
        if (!samePreview) {
          return respond({ error: "SdashAPI question results changed after preview. Review the refreshed questions before creating the assignment." }, 409);
        }
      }
      const selected = trustedQuestions.map((item) => {
        const q = item && typeof item === "object" ? item as Record<string, unknown> : {};
        return {
          id: typeof q.provider_id === "string" ? q.provider_id : crypto.randomUUID(),
          question_text: typeof q.question_text === "string" ? q.question_text.trim() : "",
          passage: typeof q.passage === "string" ? q.passage : null,
          option_a: typeof q.option_a === "string" ? q.option_a.trim() : "",
          option_b: typeof q.option_b === "string" ? q.option_b.trim() : "",
          option_c: typeof q.option_c === "string" ? q.option_c.trim() : "",
          option_d: typeof q.option_d === "string" ? q.option_d.trim() : "",
          option_e: typeof q.option_e === "string" && q.option_e.trim() ? q.option_e.trim() : null,
          diagram_url: typeof q.diagram_url === "string" ? q.diagram_url : null,
          topic: typeof q.topic === "string" ? q.topic : null,
          correct_answer: typeof q.correct_answer === "string" ? q.correct_answer.trim().toUpperCase() : "",
          explanation: typeof q.explanation === "string" ? q.explanation : null,
          exam_hint: typeof q.exam_hint === "string" ? q.exam_hint : null,
        };
      });
      if (selected.some(q =>
        !q.question_text || !q.option_a || !q.option_b || !q.option_c || !q.option_d ||
        !["A", "B", "C", "D", "E"].includes(q.correct_answer) ||
        (q.correct_answer === "E" && !q.option_e)
      )) return respond({ error: "Some previewed questions have incomplete options or invalid answer keys. Generate or fetch them again." }, 422);

      const questions = selected.map(q => ({
        id: q.id,
        question_text: q.question_text,
        passage: q.passage,
        option_a: q.option_a,
        option_b: q.option_b,
        option_c: q.option_c,
        option_d: q.option_d,
        option_e: q.option_e,
        diagram_url: q.diagram_url,
        topic: q.topic,
      }));
      const answerKeys = selected.map((q, index) => ({
        question_index: index,
        correct_answer: q.correct_answer,
        explanation: q.explanation,
        exam_hint: q.exam_hint,
      }));
      const { data, error } = await admin.rpc("quiz_assigned_create_internal", {
        p_user_id: user.id,
        p_title: title,
        p_subject: subject,
        p_questions: questions,
        p_answer_keys: answerKeys,
        p_duration_seconds: durationSeconds,
        p_assignment_deadline: deadline.toISOString(),
        p_class_id: classId,
        p_max_participants: maxParticipants,
        p_allow_late_join: allowLateJoin,
        p_quiz_type: quizType,
        p_examination: quizType === "examination" ? examination : null,
        p_exam_year: quizType === "examination" ? examYear : null,
      });
      if (error) throw error;
      return respond({ assignment: data });
    }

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
        if (isHost) return respond({ error: "Teachers cannot take their own assigned exam." }, 403);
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
      const safeRoom = attempt || isHost ? room : { ...room, questions: [] };
      return respond({ room: safeRoom, attempt, answers, is_host: isHost, can_start: !attempt && !isHost });
    }

    if (action === "position") {
      const attemptId = typeof body.attempt_id === "string" ? body.attempt_id : "";
      const questionIndex = Number(body.question_index);
      if (!attemptId || !Number.isInteger(questionIndex) || questionIndex < 0) {
        return respond({ error: "A valid attempt and question position are required." }, 400);
      }
      const { data: targetAttempt, error: targetError } = await admin.from("quiz_attempts")
        .select("id,status,total_questions")
        .eq("id", attemptId)
        .eq("user_id", user.id)
        .maybeSingle();
      if (targetError) throw targetError;
      if (!targetAttempt) return respond({ error: "ATTEMPT_NOT_FOUND" }, 404);
      if (targetAttempt.status !== "in_progress") return respond({ error: "ATTEMPT_NOT_ACTIVE" }, 409);
      if (questionIndex >= targetAttempt.total_questions) {
        return respond({ error: "INVALID_QUESTION_INDEX" }, 400);
      }
      const { data: updated, error: updateError } = await admin.from("quiz_attempts")
        .update({ current_question_index: questionIndex })
        .eq("id", attemptId)
        .eq("user_id", user.id)
        .eq("status", "in_progress")
        .select("id")
        .maybeSingle();
      if (updateError) throw updateError;
      if (!updated) return respond({ error: "ATTEMPT_NOT_ACTIVE" }, 409);
      return respond({ saved: true, question_index: questionIndex });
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
        : message.includes("HOST_CANNOT_ATTEMPT") ? "Teachers cannot take their own assigned exam."
        : message.includes("CLASS_NOT_OWNED") ? "You can only assign quizzes to a class you manage."
        : message.includes("INVALID_ASSIGNMENT") || message.includes("INVALID_QUESTION") || message.includes("INVALID_EXAMINATION") ? "The assignment details are invalid. Check your settings and questions."
        : message.includes("ROOM_NOT_FOUND") ? "Assignment not found."
        : "The assignment request could not be completed. Please try again.",
      code: message.slice(0, 160),
    }, statusFor(message));
  }
});
