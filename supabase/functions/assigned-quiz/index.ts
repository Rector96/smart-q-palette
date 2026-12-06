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

async function previewEncryptionKey(secret: string): Promise<CryptoKey> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret));
  return crypto.subtle.importKey("raw", digest, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary);
}

async function sealPreview(secret: string, value: unknown): Promise<string> {
  const key = await previewEncryptionKey(secret);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    new TextEncoder().encode(JSON.stringify(value)),
  );
  const combined = new Uint8Array(iv.length + encrypted.byteLength);
  combined.set(iv);
  combined.set(new Uint8Array(encrypted), iv.length);
  return bytesToBase64(combined);
}

async function openPreview(secret: string, token: string): Promise<unknown> {
  const binary = atob(token);
  const combined = Uint8Array.from(binary, character => character.charCodeAt(0));
  if (combined.length <= 12) throw new Error("INVALID_PREVIEW_TOKEN");
  const key = await previewEncryptionKey(secret);
  const decrypted = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: combined.slice(0, 12) },
    key,
    combined.slice(12),
  );
  return JSON.parse(new TextDecoder().decode(decrypted));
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



    if (action === "preview_past_questions" || action === "preview_ai_questions") {
      const subject = typeof body.subject === "string" ? body.subject.trim().slice(0, 100) : "";
      const examination = typeof body.examination === "string" ? body.examination.trim().toUpperCase() : "";
      const year = Number(body.exam_year);
      const count = Number(body.num_questions);
      const topic = typeof body.topic === "string" ? body.topic.trim().slice(0, 300) : "";
      const source = action === "preview_ai_questions" ? "ai" : "past";
      if (!subject || !["JAMB", "WAEC", "NECO"].includes(examination) || !Number.isInteger(year) || year < 1980 || year > new Date().getFullYear() || !Number.isInteger(count) || count < 1 || count > 100 || (source === "ai" && !topic)) return respond({ error: "Choose a valid examination, year, subject and question count." }, 400);
      type PreviewQuestion = { question_text: string; passage: string | null; option_a: string; option_b: string; option_c: string; option_d: string; option_e: string | null; diagram_url: string | null; topic: string | null; correct_answer: string; explanation: string; exam_hint: string; provider_id?: string };
      const normalize = (items: unknown[]): PreviewQuestion[] => items.filter((v): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v)).map(q => ({
        question_text: String(q.question_text ?? q.question ?? "").trim(), passage: typeof q.passage === "string" ? q.passage : null,
        option_a: String(q.option_a ?? "").trim(), option_b: String(q.option_b ?? "").trim(), option_c: String(q.option_c ?? "").trim(), option_d: String(q.option_d ?? "").trim(),
        option_e: typeof q.option_e === "string" && q.option_e.trim() ? q.option_e.trim() : null, diagram_url: typeof q.diagram_url === "string" ? q.diagram_url : null,
        topic: typeof q.topic === "string" ? q.topic : null, correct_answer: String(q.correct_answer ?? q.answer ?? "").trim().toUpperCase(),
        explanation: String(q.explanation ?? q.solution ?? "").trim(), exam_hint: String(q.exam_hint ?? "").trim(), provider_id: typeof q.provider_id === "string" ? q.provider_id : undefined,
      })).filter(q => q.question_text && q.option_a && q.option_b && q.option_c && q.option_d && ["A","B","C","D","E"].includes(q.correct_answer) && (q.correct_answer !== "E" || !!q.option_e));
      let questions: PreviewQuestion[] = [];
      if (source === "ai") {
        for (let remaining = count; remaining > 0;) {
          const batchCount = Math.min(50, Math.max(5, remaining));
          const response = await fetch(`${url}/functions/v1/live-quiz`, { method: "POST", headers: { Authorization: authorization, apikey: secretKey, "Content-Type": "application/json" }, body: JSON.stringify({ action: "generate", subject, topic, num_questions: batchCount, difficulty: "mixed", quiz_type: "examination", examination, exam_year: year }), signal: AbortSignal.timeout(65000) });
          const payload = await response.json().catch(() => ({})) as Record<string, unknown>;
          if (!response.ok || !Array.isArray(payload.questions)) return respond({ error: typeof payload.error === "string" ? payload.error : "AI could not prepare the complete question set. Try again.", code: "AI_GENERATION_FAILED" }, response.status || 503);
          const batch = normalize(payload.questions);
          if (batch.length !== batchCount) return respond({ error: "AI returned an incomplete set of valid questions. Try again.", code: "AI_INCOMPLETE" }, 422);
          questions.push(...batch.slice(0, remaining)); remaining -= Math.min(batchCount, remaining);
        }
      } else {
        let providerNote = "The past-question service is unavailable.";
        try {
          const env = (Deno.env.get("SDASHAPI_ENV") ?? "sandbox").trim().toLowerCase();
          const key = env === "production" ? Deno.env.get("SDASHAPI_PRODUCTION_ACCESS_TOKEN") : Deno.env.get("SDASHAPI_ACCESS_TOKEN");
          if (key && (env === "sandbox" || env === "production")) {
            const catalogRes = await fetch("https://sdashapi.com/api/v1/subjects", { headers: { AccessToken: key, Accept: "application/json" }, signal: AbortSignal.timeout(15000) });
            if (catalogRes.ok) {
              const catalog = await catalogRes.json() as Record<string, unknown>;
              const rows = Array.isArray(catalog.data) ? catalog.data as Record<string, unknown>[] : [];
              const norm = (v: string) => v.toLowerCase().replace(/[^a-z0-9]/g, "");
              const found = rows.find(row => typeof row.name === "string" && norm(row.name) === norm(subject));
              const slug = typeof found?.slug === "string" ? found.slug : "";
              if (slug) {
                const endpoint = new URL("https://sdashapi.com/api/v2/q");
                endpoint.searchParams.set("subject", slug); endpoint.searchParams.set("type", examination === "JAMB" ? "utme" : examination === "NECO" ? "neco" : "wassce");
                endpoint.searchParams.set("year", String(year)); endpoint.searchParams.set("sort", "id"); endpoint.searchParams.set("order", "asc");
                const rawRows: unknown[] = []; const limit = Math.min(50, count);
                for (let page = 1; page <= Math.ceil(count / limit); page++) {
                  endpoint.searchParams.set("limit", String(limit)); endpoint.searchParams.set("page", String(page));
                  const response = await fetch(endpoint, { headers: { AccessToken: key, Accept: "application/json" }, signal: AbortSignal.timeout(25000) });
                  const raw = await response.text(); let payload: unknown;
                  try { payload = JSON.parse(raw); } catch { throw new Error("The past-question source returned an invalid response."); }
                  if (!response.ok) throw new Error(`Past-question request failed (HTTP ${response.status}).`);
                  const root = payload && typeof payload === "object" ? payload as Record<string, unknown> : {};
                  const pageRows = Array.isArray(payload) ? payload : Array.isArray(root.data) ? root.data : root.data && typeof root.data === "object" ? [root.data] : [];
                  rawRows.push(...pageRows); if (pageRows.length < limit) break;
                }
                const seen = new Set<string>();
                questions = rawRows.filter((v): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v)).map(q => {
                  const opts = q.options ?? q.option; const o = opts && typeof opts === "object" ? opts as Record<string, unknown> : {};
                  const opt = (l: string) => String(o[l] ?? o[l.toLowerCase()] ?? "").trim();
                  return { question_text: String(q.question ?? "").trim(), passage: typeof q.passage === "string" ? q.passage : null, option_a: opt("A"), option_b: opt("B"), option_c: opt("C"), option_d: opt("D"), option_e: opt("E") || null, diagram_url: typeof q.image === "string" ? q.image : null, topic: typeof q.topic === "string" ? q.topic : null, correct_answer: String(q.answer ?? "").trim().toUpperCase(), explanation: String(q.solution ?? "").trim(), exam_hint: "", provider_id: String(q.id ?? "") };
                }).filter(q => { const id = q.provider_id ?? ""; if (!/^\\d+$/.test(id) || seen.has(id) || !q.question_text || !q.option_a || !q.option_b || !q.option_c || !q.option_d || !["A","B","C","D","E"].includes(q.correct_answer) || (q.correct_answer === "E" && !q.option_e)) return false; seen.add(id); return true; });
                if (questions.length < count) providerNote = `Only ${questions.length} matching valid past questions were found.`;
              } else providerNote = "The selected subject is not listed in the active catalogue.";
            } else providerNote = "The past-question catalogue could not be reached.";
          } else providerNote = "The past-question service is not configured.";
        } catch (err) { providerNote = err instanceof Error ? err.message : "The past-question service is unavailable."; questions = []; }
        if (questions.length < count) {
          const { data: localRows, error: localError } = await admin.from("questions").select("id,subject,topic,year,question_text,option_a,option_b,option_c,option_d,option_e,diagram_file,correct_answer,explanation,exam_hint,passage").ilike("subject", subject).eq("examination", examination).eq("year", year).eq("is_published", true).limit(1000);
          if (localError) { console.error("Assigned quiz local question fallback failed:", localError); return respond({ error: "The local past-question bank could not be checked. Try again.", code: "LOCAL_BANK_ERROR" }, 500); }
          const local = normalize((localRows ?? []).map((row: Record<string, unknown>) => {
            let diagram_url: string | null = null;
            if (typeof row.diagram_file === "string" && row.diagram_file.trim()) { const file = row.diagram_file.trim(); diagram_url = /^https?:\\/\\//i.test(file) ? file : admin.storage.from("question-diagrams").getPublicUrl(`question-bank/${file.split(/[\\\\/]/).pop()!.toLowerCase()}`).data.publicUrl; }
            return { ...row, diagram_url, provider_id: String(row.id ?? "") };
          }));
          if (local.length < count) return respond({ error: `Not enough matching published past questions are available. ${providerNote} The local bank has ${local.length} valid questions; ${count} are required. Choose AI-generated questions instead.`, code: "PAST_QUESTIONS_UNAVAILABLE" }, 422);
          questions = local.slice(0, count);
        } else questions = questions.slice(0, count);
      }
      if (questions.length !== count) return respond({ error: "The complete question set could not be prepared. Try again.", code: "INCOMPLETE_PREVIEW" }, 422);
      const preview_token = await sealPreview(secretKey, { userId: user.id, source, subject, examination, examYear: year, questionCount: count, expiresAt: Date.now() + 15 * 60 * 1000, questions });
      return respond({ preview_token, source, questions: questions.map(q => ({ question_text: q.question_text, passage: q.passage, option_a: q.option_a, option_b: q.option_b, option_c: q.option_c, option_d: q.option_d, option_e: q.option_e, diagram_url: q.diagram_url, topic: q.topic, provider_id: q.provider_id, correct_answer: q.correct_answer, explanation: q.explanation, exam_hint: q.exam_hint })) });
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

      const questionSource = body.question_source === "ai" || body.question_source === "past" ? body.question_source : "";
      const suppliedQuestions = Array.isArray(body.questions) ? body.questions : [];
      const previewToken = typeof body.preview_token === "string" ? body.preview_token : "";
      if (!questionSource) return respond({ error: "Choose past questions or AI-generated questions." }, 400);
      if (!previewToken) return respond({ error: "The secure question preview expired. Prepare the questions again." }, 400);
      if (suppliedQuestions.length !== questionCount) return respond({ error: "The previewed question count does not match the assignment count. Preview the questions again." }, 422);
      let trustedQuestions: unknown[] = [];
      try {
        const decoded = await openPreview(secretKey, previewToken) as { userId?: string; source?: string; subject?: string; examination?: string; examYear?: number; questionCount?: number; expiresAt?: number; questions?: unknown[] };
        if (decoded.userId !== user.id || decoded.source !== questionSource || decoded.subject !== subject || decoded.examination !== examination || decoded.examYear !== examYear || decoded.questionCount !== questionCount || !Number.isFinite(decoded.expiresAt) || Number(decoded.expiresAt) <= Date.now() || !Array.isArray(decoded.questions)) return respond({ error: "The secure question preview expired or belongs to another account. Prepare the questions again." }, 403);
        trustedQuestions = decoded.questions;
      } catch { return respond({ error: "The secure question preview is invalid or expired. Prepare the questions again." }, 400); }
      if (trustedQuestions.length !== questionCount) return respond({ error: "The secure question preview does not match the requested count." }, 422);
      const samePreview = trustedQuestions.every((item, index) => { const q = item as Record<string, unknown>; const p = suppliedQuestions[index] as Record<string, unknown>; return p && q.question_text === p.question_text && q.option_a === p.option_a && q.option_b === p.option_b && q.option_c === p.option_c && q.option_d === p.option_d && (q.option_e ?? null) === (p.option_e ?? null) && (q.passage ?? null) === (p.passage ?? null) && (q.diagram_url ?? null) === (p.diagram_url ?? null) && (q.topic ?? null) === (p.topic ?? null); });
      if (!samePreview) return respond({ error: "The reviewed questions do not match the secure answer key. Prepare them again." }, 409);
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
