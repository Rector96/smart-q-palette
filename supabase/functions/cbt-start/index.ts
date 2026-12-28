import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import { reserveExamStart } from "../_shared/exam-start-idempotency.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function respond(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

function shuffle<T>(items: T[]): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}


const AI_SUBJECT_DISPLAY_NAMES: Record<string, string> = {
  accounting: "Financial Accounting",
  agriculture: "Agricultural Science",
  agricultural_science: "Agricultural Science",
  arabic: "Arabic Studies",
  biology: "Biology",
  chemistry: "Chemistry",
  civic_education: "Civic Education",
  commerce: "Commerce",
  computer: "Computer Studies",
  crk: "Christian Religious Studies",
  crs: "Christian Religious Studies",
  current_affairs: "Current Affairs",
  economics: "Economics",
  english: "English Language",
  literature: "Literature in English",
  fine_art: "Fine Art",
  general_science: "General Science",
  geography: "Geography",
  government: "Government",
  hausa: "Hausa",
  history: "History",
  home_economics: "Home Economics",
  igbo: "Igbo",
  insurance: "Insurance",
  irs: "Islamic Religious Studies",
  mathematics: "Mathematics",
  music: "Music",
  physics: "Physics",
  yoruba: "Yoruba",
};

type AiGeneratedQuestion = {
  topic?: string;
  question_text: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  correct_answer: string;
  explanation?: string | null;
  passage?: string | null;
  difficulty?: string;
};

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function parseAiQuestionBatch(raw: string, requested: number): AiGeneratedQuestion[] {
  try {
    const parsed = JSON.parse(raw.trim());
    if (!parsed || !Array.isArray(parsed.questions)) return [];
    const seen = new Set<string>();
    return parsed.questions.slice(0, requested).flatMap((item: unknown) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) return [];
      const q = item as Record<string, unknown>;
      const questionText = typeof q.question_text === "string" ? q.question_text.trim() : "";
      const options = ["option_a", "option_b", "option_c", "option_d"].map((key) =>
        typeof q[key] === "string" ? String(q[key]).trim() : ""
      );
      const answer = typeof q.correct_answer === "string" ? q.correct_answer.trim().toUpperCase() : "";
      const normalized = questionText.toLowerCase().replace(/\s+/g, " ").replace(/[^\p{L}\p{N} ]/gu, "");
      if (questionText.length < 12 || questionText.length > 1600 ||
          options.some((option) => !option || option.length > 700) ||
          !["A", "B", "C", "D"].includes(answer) || seen.has(normalized)) return [];
      seen.add(normalized);
      return [{
        topic: typeof q.topic === "string" && q.topic.trim() ? q.topic.trim().slice(0, 100) : "General",
        question_text: questionText,
        option_a: options[0],
        option_b: options[1],
        option_c: options[2],
        option_d: options[3],
        correct_answer: answer,
        explanation: typeof q.explanation === "string" ? q.explanation.trim().slice(0, 1200) : null,
        passage: typeof q.passage === "string" && q.passage.trim() ? q.passage.trim().slice(0, 5000) : null,
        difficulty: ["easy", "medium", "hard"].includes(String(q.difficulty).toLowerCase())
          ? String(q.difficulty).toLowerCase()
          : "medium",
      }];
    });
  } catch {
    return [];
  }
}

async function generateAiQuestionBatch(
  examination: string,
  examYear: number | null,
  subject: string,
  requested: number,
): Promise<AiGeneratedQuestion[]> {
  const groqKey = Deno.env.get("GROQ_API_KEY");
  const geminiKey = Deno.env.get("GEMINI_API_KEY");
  const providers = [
    ...(groqKey ? [{
      name: "Groq",
      url: "https://api.groq.com/openai/v1/chat/completions",
      key: groqKey,
      model: Deno.env.get("GROQ_MODEL")?.trim() || "openai/gpt-oss-20b",
      tokenField: "max_completion_tokens",
    }] : []),
    ...(geminiKey ? [{
      name: "Gemini",
      url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
      key: geminiKey,
      model: Deno.env.get("GEMINI_MODEL")?.trim() || "gemini-3.8-flash",
      tokenField: "max_tokens",
    }] : []),
  ];
  if (!providers.length) throw new Error("AI question generation is not configured. Please try again later.");

  const subjectName = AI_SUBJECT_DISPLAY_NAMES[subject.trim().toLowerCase()] || subject.replace(/_/g, " ");
  const yearGuidance = examYear === null
    ? "Do not claim these are from a specific historical exam year. They are general syllabus-aligned practice."
    : "The student selected " + examYear + ". Align the level and syllabus coverage to that period, but create original practice questions. Never claim these are copied from the actual paper.";
  const systemPrompt = "You write high-quality ORIGINAL multiple-choice practice questions for Nigerian secondary-school learners preparing for " + examination + ". These are AI-created practice items, never authenticated past-paper questions.\n" +
    "Return only one valid JSON object: {\"questions\":[{\"topic\":\"...\",\"question_text\":\"...\",\"option_a\":\"...\",\"option_b\":\"...\",\"option_c\":\"...\",\"option_d\":\"...\",\"correct_answer\":\"A\",\"explanation\":\"...\",\"passage\":null,\"difficulty\":\"easy|medium|hard\"}]}.\n" +
    "Create exactly " + requested + " distinct questions for " + subjectName + ". Each question must have four plausible, mutually distinct options and exactly one defensible correct answer. Verify the answer and explanation before returning. Avoid ambiguous wording, trick questions, repeated stems, unsupported facts, and references to a specific paper. Use age-appropriate Nigerian curriculum content. Keep explanations concise (one to three sentences). For English Language, include a short original comprehension passage when appropriate and reuse that passage for related questions; otherwise passage must be null. For other subjects, passage must be null unless genuinely needed. " + yearGuidance +
    "\nDo not include Markdown, extra properties, answer keys outside the schema, or introductory text.";

  let lastError = "AI providers did not return valid questions.";
  for (const provider of providers) {
    try {
      const response = await fetch(provider.url, {
        method: "POST",
        headers: { "Authorization": "Bearer " + provider.key, "Content-Type": "application/json" },
        signal: AbortSignal.timeout(45000),
        body: JSON.stringify({
          model: provider.model,
          temperature: 0.25,
          [provider.tokenField]: Math.min(5000, Math.max(1200, requested * 220)),
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: "Generate exactly " + requested + " original " + examination + " " + subjectName + " practice questions. Return the JSON object only." },
          ],
        }),
      });
      if (!response.ok) {
        lastError = provider.name + " returned HTTP " + response.status + ".";
        continue;
      }
      const data = await response.json();
      const raw = data?.choices?.[0]?.message?.content;
      if (typeof raw !== "string") {
        lastError = provider.name + " returned an empty response.";
        continue;
      }
      const parsed = parseAiQuestionBatch(raw, requested);
      if (parsed.length) {
        console.info("AI question provider used: " + provider.name + "; " + parsed.length + " validated questions.");
        return parsed;
      }
      lastError = provider.name + " returned questions that did not pass validation.";
    } catch (error) {
      lastError = error instanceof Error ? error.message : "AI question generation failed.";
    }
  }
  console.error("AI question generation failed:", lastError);
  throw new Error("We could not generate valid practice questions right now. Please try again shortly.");
}

async function ensureAiQuestionCoverage(
  admin: SupabaseClient,
  examination: string,
  examYear: number | null,
  subject: string,
  requiredTotal: number,
  existingRows: Array<{ question_text: string; subject?: string }>,
): Promise<{ ok: boolean; status: number; message?: string }> {
  const lockYear = examYear ?? 2100;
  const lockSubject = subject.trim().toLowerCase();
  const claimToken = crypto.randomUUID();
  const now = new Date().toISOString();
  const lockKey = { examination, exam_year: lockYear, subject: lockSubject };
  let acquired = false;

  const { error: insertLockError } = await admin.from("ai_question_generation_locks").insert({
    ...lockKey,
    claim_token: claimToken,
    lease_expires_at: new Date(Date.now() + 240000).toISOString(),
  });
  if (!insertLockError) {
    acquired = true;
  } else {
    const { data: reclaimed, error: reclaimError } = await admin.from("ai_question_generation_locks")
      .update({
        claim_token: claimToken,
        lease_expires_at: new Date(Date.now() + 240000).toISOString(),
        created_at: now,
      })
      .match(lockKey)
      .lte("lease_expires_at", now)
      .select("claim_token")
      .maybeSingle();
    if (reclaimError) {
      console.error("Could not claim AI question generation lock:", reclaimError.message);
      return { ok: false, status: 503, message: "We could not prepare questions right now. Please try again." };
    }
    acquired = Boolean(reclaimed);
  }

  if (!acquired) {
    for (let attempt = 0; attempt < 8; attempt++) {
      await delay(1500);
      let query = admin.from("questions").select("id", { count: "exact", head: true })
        .eq("examination", examination).ilike("subject", subject).eq("is_published", true);
      if (examYear !== null) query = query.eq("year", examYear);
      const { count, error } = await query;
      if (error) return { ok: false, status: 503, message: "We could not check the question bank. Please try again." };
      if ((count ?? 0) >= requiredTotal) return { ok: true, status: 200 };
    }
    return { ok: false, status: 409, message: "Questions for this subject are being prepared. Please try again in a moment." };
  }

  try {
    // Re-read after acquiring the lock. A previous request may have finished
    // generating between this request's first bank lookup and lock acquisition.
    let latestQuery = admin.from("questions").select("question_text,subject")
      .eq("examination", examination).ilike("subject", subject).eq("is_published", true);
    if (examYear !== null) latestQuery = latestQuery.eq("year", examYear);
    const { data: latestRows, error: latestError } = await latestQuery.limit(1000);
    if (latestError) return { ok: false, status: 503, message: "We could not refresh the question bank. Please try again." };
    const currentRows: Array<{ question_text: string; subject?: string }> =
      ((latestRows?.length ? latestRows : existingRows) ?? []) as Array<{ question_text: string; subject?: string }>;
    const knownTexts = new Set(currentRows.map((row) =>
      row.question_text.toLowerCase().replace(/\s+/g, " ").replace(/[^\p{L}\p{N} ]/gu, "")
    ));
    let currentCount = currentRows.length;
    let attempts = 0;
    while (currentCount < requiredTotal && attempts < 8) {
      attempts++;
      const batchSize = Math.min(20, requiredTotal - currentCount);
      const batch = await generateAiQuestionBatch(examination, examYear, subject, batchSize);
      const unique = batch.filter((question) => {
        const normalized = question.question_text.toLowerCase().replace(/\s+/g, " ").replace(/[^\p{L}\p{N} ]/gu, "");
        if (knownTexts.has(normalized)) return false;
        knownTexts.add(normalized);
        return true;
      });
      if (!unique.length) break;

      const rows = unique.map((question) => ({
        examination,
        year: examYear,
        subject: currentRows[0]?.subject || existingRows[0]?.subject || subject,
        topic: question.topic || "General",
        difficulty: question.difficulty || "medium",
        question_text: question.question_text,
        option_a: question.option_a,
        option_b: question.option_b,
        option_c: question.option_c,
        option_d: question.option_d,
        correct_answer: question.correct_answer,
        explanation: question.explanation,
        passage: question.passage,
        question_type: "standard",
        answer_status: "UNVERIFIED",
        verification_notes: "AI-generated original practice question; answer not independently verified against an official marking scheme.",
        is_published: true,
        question_source: "ai_generated",
      }));
      const { error: insertError } = await admin.from("questions").insert(rows);
      if (insertError) {
        console.error("Could not cache AI-generated questions:", insertError.message);
        return { ok: false, status: 503, message: "We generated practice questions but could not save them. Please try again." };
      }
      currentCount += rows.length;
    }
    if (currentCount < requiredTotal) {
      return { ok: false, status: 503, message: "We could not prepare enough unique questions for this selection. Please try again." };
    }
    return { ok: true, status: 200 };
  } catch (error) {
    console.error("AI question generation failed:", error);
    return {
      ok: false,
      status: 503,
      message: error instanceof Error ? error.message : "AI question generation is temporarily unavailable.",
    };
  } finally {
    await admin.from("ai_question_generation_locks").delete().match(lockKey).eq("claim_token", claimToken);
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return respond({ error: "Method not allowed" }, 405);

  try {
    const authHeader = req.headers.get("Authorization");
    const token = authHeader?.replace(/^Bearer\s+/i, "");
    if (!token || token === authHeader) return respond({ error: "Sign in to start an exam." }, 401);

    const url = Deno.env.get("SUPABASE_URL");
    const secretKeysRaw = Deno.env.get("SUPABASE_SECRET_KEYS");
    if (!url || !secretKeysRaw) return respond({ error: "Server configuration is incomplete." }, 500);
    const secretKey = JSON.parse(secretKeysRaw).default;
    if (!secretKey) return respond({ error: "Server secret key is unavailable." }, 500);

    const admin = createClient(url, secretKey, { auth: { autoRefreshToken: false, persistSession: false } });
    const { data: authData, error: authError } = await admin.auth.getUser(token);
    if (authError || !authData.user) return respond({ error: "Your session is invalid. Please sign in again." }, 401);
    const user = authData.user;

    const body: unknown = await req.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return respond({ error: "Invalid exam request." }, 400);
    }
    const requestBody = body as Record<string, unknown>;
    if (typeof requestBody.requestId !== "string" ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestBody.requestId)) {
      return respond({ error: "Invalid exam request ID." }, 400);
    }
    const rawSubjects = requestBody.subjects;
    const subjects = Array.isArray(rawSubjects)
      ? [...new Set(rawSubjects
        .filter((subject): subject is string => typeof subject === "string" && Boolean(subject.trim()))
        .map((subject) => subject.trim()))]
      : [];
    const mode = typeof requestBody.mode === "string" ? requestBody.mode : "";
    // Backward compatibility: older clients without the exam selector default to JAMB only.
    const requestedExamination = typeof requestBody.examination === "string" ? requestBody.examination.trim().toUpperCase() : "";
    const examination = requestedExamination || "JAMB";
    const examYear = requestBody.year === null || requestBody.year === undefined || requestBody.year === "" ? null : Number(requestBody.year);
    const focusTopic = typeof requestBody.topic === "string" ? requestBody.topic.trim().slice(0, 100) : "";
    const rawCounts = requestBody.counts;
    const legacyCount = Math.max(1, Math.min(Number(requestBody.count) || 60, 60));
    const subjectQuestionCounts: Record<string, number> = rawCounts && typeof rawCounts === "object" && !Array.isArray(rawCounts)
      ? rawCounts as Record<string, number>
      : Object.fromEntries(subjects.map((subject) => [subject, legacyCount]));
    // Untimed practice still persists a harmless default; the client does not start a countdown.
    const rawDuration = requestBody.duration_seconds;
    const allowedDurationSeconds = rawDuration === undefined || rawDuration === null || rawDuration === ""
      ? 3600
      : Number(rawDuration);
    const adaptive = requestBody.adaptive === true && (mode === "practice" || mode === "revision");

    if (Object.keys(subjectQuestionCounts).length !== subjects.length
      || subjects.some((subject) => !Number.isInteger(Number(subjectQuestionCounts[subject]))
        || Number(subjectQuestionCounts[subject]) < 1 || Number(subjectQuestionCounts[subject]) > 60)) {
      return respond({ error: "Choose between 1 and 60 questions for every selected subject." }, 400);
    }
    const totalRequestedCount = subjects.reduce((sum, subject) => sum + Number(subjectQuestionCounts[subject]), 0);
    if (totalRequestedCount < 1 || totalRequestedCount > 720) {
      return respond({ error: "The combined exam must contain between 1 and 720 questions." }, 400);
    }
    if (!Number.isInteger(allowedDurationSeconds) || allowedDurationSeconds < 60 || allowedDurationSeconds > 86400) {
      return respond({ error: "Choose a total exam duration between 1 minute and 24 hours." }, 400);
    }
    if (!subjects.length || subjects.length > 12) return respond({ error: "Select between 1 and 12 subjects." }, 400);
    if (mode === "practice" && subjects.length !== 1) return respond({ error: "Practice mode allows one subject at a time." }, 400);
    if (mode === "cbt" && subjects.length !== 1) return respond({ error: "CBT Exam mode allows one subject at a time." }, 400);
    if (mode === "mock" && subjects.length !== 4) return respond({ error: "Mock mode requires exactly four subjects." }, 400);
    if (!["JAMB", "WAEC", "NECO"].includes(examination)) return respond({ error: "Choose JAMB, WAEC or NECO." }, 400);
    if (examYear !== null && (!Number.isInteger(examYear) || examYear < 1900 || examYear > new Date().getFullYear())) return respond({ error: "Choose a valid examination year." }, 400);
    if (!["practice", "cbt", "mock", "revision"].includes(mode)) return respond({ error: "Invalid examination mode." }, 400);
    if (focusTopic && (mode !== "practice" || subjects.length !== 1)) {
      return respond({ error: "Focused topic practice requires one subject in Practice Mode." }, 400);
    }

    const { data: profile, error: profileError } = await admin.from("profiles")
      .select("trial_count, is_subscribed").eq("user_id", user.id).single();
    if (profileError || !profile) return respond({ error: "Your student profile could not be loaded." }, 404);
    if (!profile.is_subscribed && profile.trial_count >= 3) return respond({ error: "TRIAL_LIMIT_REACHED" }, 403);

    const dueReviewIds = new Set<string>();
    if (mode === "revision") {
      const { data: dueRows, error: dueError } = await admin.from("student_question_reviews")
        .select("question_id")
        .eq("user_id", user.id)
        .lte("due_at", new Date().toISOString())
        .order("due_at", { ascending: true })
        .limit(500);
      if (dueError) return respond({ error: "Could not load your scheduled revision questions." }, 500);
      for (const row of dueRows ?? []) dueReviewIds.add(row.question_id);
    }

    type ExamQuestion = {
      id: string;
      subject: string;
      topic: string | null;
      year: number | null;
      difficulty: string | null;
      question_text: string;
      option_a: string;
      option_b: string;
      option_c: string;
      option_d: string;
      option_e: string | null;
      diagram_file: string | null;
      correct_answer: string;
      explanation: string | null;
      passage: string | null;
      question_type: string | null;
      exam_hint: string | null;
      question_source?: string | null;
    };

    const questionPools = new Map<string, ExamQuestion[]>();
    for (const subject of subjects) {
      let questionQuery = admin.from("questions")
        .select("id,subject,topic,year,difficulty,question_text,option_a,option_b,option_c,option_d,option_e,diagram_file,correct_answer,explanation,passage,question_type,exam_hint,question_source")
        .ilike("subject", subject)
        .eq("examination", examination)
        .eq("is_published", true);
      if (examYear !== null) questionQuery = questionQuery.eq("year", examYear);
      if (focusTopic) questionQuery = questionQuery.ilike("topic", focusTopic.replace(/[\\%_]/g, "\\$&"));
      const { data, error } = await questionQuery.limit(1000);
      if (error) return respond({ error: "Could not load the question bank." }, 500);
      let pool = data ?? [];
      const requestedForSubject = Number(subjectQuestionCounts[subject]);
      if (pool.length < requestedForSubject && mode !== "revision" && !focusTopic) {
        const generation = await ensureAiQuestionCoverage(
          admin, examination, examYear, subject, requestedForSubject, pool,
        );
        if (!generation.ok) return respond({ error: generation.message || "AI practice questions are temporarily unavailable." }, generation.status);
        let refreshedQuery = admin.from("questions")
          .select("id,subject,topic,year,difficulty,question_text,option_a,option_b,option_c,option_d,option_e,diagram_file,correct_answer,explanation,passage,question_type,exam_hint,question_source")
          .ilike("subject", subject)
          .eq("examination", examination)
          .eq("is_published", true);
        if (examYear !== null) refreshedQuery = refreshedQuery.eq("year", examYear);
        if (focusTopic) refreshedQuery = refreshedQuery.ilike("topic", focusTopic.replace(/[\\%_]/g, "\\$&"));
        const { data: refreshed, error: refreshError } = await refreshedQuery.limit(1000);
        if (refreshError) return respond({ error: "Could not reload the generated question bank." }, 500);
        pool = refreshed ?? [];
      }
      questionPools.set(subject, pool);
    }

    const candidateQuestionIds = [...new Set(
      [...questionPools.values()].flatMap((pool) => pool.map((question) => question.id)),
    )];
    const { data: seenQuestionIds, error: seenError } = await admin.rpc("get_seen_cbt_question_ids", {
      p_user_id: user.id,
      p_question_ids: candidateQuestionIds,
    });
    if (seenError) return respond({ error: "Could not load your question history." }, 500);
    const seen = new Set(
      Array.isArray(seenQuestionIds)
        ? seenQuestionIds.filter((id): id is string => typeof id === "string")
        : [],
    );

    const allQuestions: ExamQuestion[] = [];
    for (const subject of subjects) {
      const count = Number(subjectQuestionCounts[subject]);
      const shuffled = shuffle(questionPools.get(subject) ?? []);
      if (shuffled.length < count) {
        if (focusTopic) {
          return respond({
            error: `${subject} has only ${shuffled.length} published questions for “${focusTopic}”. Reduce the question count or choose another topic.`,
          }, 400);
        }
        return respond({ error: `${subject} has only ${shuffled.length} available questions for the selected examination and year.` }, 400);
      }
      let unseen = shuffled.filter((q) => !seen.has(q.id));
      let previouslySeen = shuffled.filter((q) => seen.has(q.id));
      // Measure coverage within this subject only; seen also contains other subjects.
      const subjectSeenRatio = previouslySeen.length / Math.max(shuffled.length, 1);
      if (unseen.length < count && previouslySeen.length > 0 && subjectSeenRatio >= 0.8) {
        const ids = shuffled.map((q) => q.id);
        await admin.from("user_seen_questions").delete().eq("user_id", user.id).in("question_id", ids);
        unseen = shuffled;
        previouslySeen = [];
      }
      const dueQuestions = shuffled.filter((q) => dueReviewIds.has(q.id));
      const dueSet = new Set(dueQuestions.map((q) => q.id));
      const otherPreviouslySeen = previouslySeen.filter((q) => !dueSet.has(q.id));
      const pool = mode === "revision"
        ? [...shuffle(dueQuestions), ...shuffle(otherPreviouslySeen), ...shuffle(unseen.filter((q) => !dueSet.has(q.id)))]
        : [
          ...shuffle(unseen.filter((q) => q.question_source !== "ai_generated")),
          ...shuffle(previouslySeen.filter((q) => q.question_source !== "ai_generated")),
          ...shuffle(unseen.filter((q) => q.question_source === "ai_generated")),
          ...shuffle(previouslySeen.filter((q) => q.question_source === "ai_generated")),
        ];

      if (adaptive) {
        const { data: masteryRows, error: masteryError } = await admin.from("student_topic_mastery")
          .select("topic, attempts, correct_answers")
          .eq("user_id", user.id)
          .ilike("subject", subject);
        if (masteryError) return respond({ error: "Could not load your learning profile. Please try standard practice or try again." }, 500);

        const masteryByTopic = new Map((masteryRows ?? []).map((row) => [
          String(row.topic ?? "").trim().toLowerCase(),
          { attempts: Number(row.attempts) || 0, accuracy: Number(row.attempts) > 0 ? Number(row.correct_answers) / Number(row.attempts) : 0 },
        ] as const));
        const topicGroups = new Map<string, ExamQuestion[]>();
        for (const question of pool) {
          const topicKey = String(question.topic ?? "").trim().toLowerCase() || "__general__";
          if (!topicGroups.has(topicKey)) topicGroups.set(topicKey, []);
          topicGroups.get(topicKey)!.push(question);
        }

        const groups = [...topicGroups.entries()].map(([topicKey, questions]) => {
          const mastery = masteryByTopic.get(topicKey);
          const attempts = mastery?.attempts ?? 0;
          const accuracy = mastery?.accuracy ?? 0.5;
          const targetDifficulty = attempts >= 3 && accuracy < 0.4
            ? "easy"
            : attempts >= 5 && accuracy >= 0.75
              ? "hard"
              : "medium";
          const preferredQuestions = questions.filter((q) => q.difficulty === targetDifficulty);
          const fallbackQuestions = questions.filter((q) => q.difficulty !== targetDifficulty);
          const preferred = mode === "revision"
            ? [...shuffle(preferredQuestions.filter((q) => dueReviewIds.has(q.id))), ...shuffle(preferredQuestions.filter((q) => !dueReviewIds.has(q.id)))]
            : shuffle(preferredQuestions);
          const fallback = mode === "revision"
            ? [...shuffle(fallbackQuestions.filter((q) => dueReviewIds.has(q.id))), ...shuffle(fallbackQuestions.filter((q) => !dueReviewIds.has(q.id)))]
            : shuffle(fallbackQuestions);
          return {
            questions: [...preferred, ...fallback],
            priority: attempts >= 3 ? accuracy : 0.5,
          };
        }).sort((a, b) => a.priority - b.priority);

        const chosen: ExamQuestion[] = [];
        let round = 0;
        while (chosen.length < count && groups.some((group) => group.questions.length > 0)) {
          for (const group of groups) {
            if (chosen.length >= count) break;
            const next = group.questions.shift();
            if (next) chosen.push(next);
          }
          round++;
          if (round > count) break;
        }
        allQuestions.push(...shuffle(chosen));
      } else {
        const chosen = pool.slice(0, count);
        const easy = shuffle(chosen.filter((q) => q.difficulty === "easy"));
        const medium = shuffle(chosen.filter((q) => q.difficulty === "medium"));
        const hard = shuffle(chosen.filter((q) => q.difficulty === "hard"));
        const targetEasy = Math.round(chosen.length * 0.3);
        const targetHard = Math.round(chosen.length * 0.2);
        const balanced = [
          ...easy.slice(0, targetEasy),
          ...medium.slice(0, Math.max(0, chosen.length - targetEasy - targetHard)),
          ...hard.slice(0, targetHard),
        ];
        const fill = chosen.filter((q) => !balanced.some((b) => b.id === q.id));
        allQuestions.push(...shuffle([...balanced, ...fill]).slice(0, count));
      }
    }
      if (allQuestions.length !== totalRequestedCount) {
        console.error("Question allocation mismatch:", {
          expected: totalRequestedCount,
          actual: allQuestions.length,
        });
        return respond({ error: "We could not prepare the exact number of questions requested. Please try again." }, 500);
      }
    const prepared = allQuestions.map((q, index) => {
      const options = shuffle([
        { originalLabel: "A", text: q.option_a },
        { originalLabel: "B", text: q.option_b },
        { originalLabel: "C", text: q.option_c },
        { originalLabel: "D", text: q.option_d },
        ...(q.option_e?.trim() ? [{ originalLabel: "E", text: q.option_e }] : []),
      ]);

      const optionOrder = options.map((option) => option.originalLabel);
      const displayOptions = options.map((option, optionIndex) => ({
        label: String.fromCharCode(65 + optionIndex),
        text: option.text,
      }));
      const correct = options.findIndex((option) => option.originalLabel === q.correct_answer);

      return {
        question: q,
        position: index + 1,
        optionOrder,
        displayOptions,
        displayedCorrect: String.fromCharCode(65 + correct),
      };
    });

    if (prepared.length !== totalRequestedCount) {
      console.error("Question allocation mismatch:", {
        expected: totalRequestedCount,
        actual: prepared.length,
      });
      return respond({ error: "We could not prepare the exact number of questions requested. Please try again." }, 500);
    }

    // Resolve the exact subject spelling used by stored rows. The database
    // RPC validates subject allocation against those canonical values.
    const rpcSubjects = subjects.map((subject) => {
      const pool = questionPools.get(subject) ?? [];
      return pool[0]?.subject ?? subject;
    });
    if (new Set(rpcSubjects).size !== rpcSubjects.length) {
      return respond({ error: "Selected subjects resolve to duplicate question-bank subjects." }, 400);
    }
    const rpcSubjectQuestionCounts = Object.fromEntries(
      subjects.map((subject, index) => [rpcSubjects[index], Number(subjectQuestionCounts[subject])]),
    );

    const reservation = await reserveExamStart(admin, user.id, "local", requestBody.requestId, {
      mode, subjects, examination, examYear, subjectQuestionCounts, allowedDurationSeconds, adaptive,
    });
    if (reservation.response) return respond(reservation.response, reservation.status);
    if (reservation.status !== 200 || !reservation.requestId || !reservation.claimToken) {
      return respond(reservation.response ?? { error: "Could not safely prepare this exam." }, reservation.status);
    }

    const questions = prepared.map((item) => ({
      id: item.question.id, subject: item.question.subject, topic: item.question.topic,
      year: item.question.year, difficulty: item.question.difficulty,
      question_text: item.question.question_text, options: item.displayOptions,
      ...((mode === "practice" || mode === "revision") ? { correct_answer: item.displayedCorrect, explanation: item.question.explanation } : {}),
      passage: item.question.passage, diagram_url: item.question.diagram_file, question_type: item.question.question_type,
      exam_hint: item.question.exam_hint,
      question_source: item.question.question_source || "question_bank",
    }));
    const { data: responsePayload, error: sessionError } = await admin.rpc("create_idempotent_cbt_exam_session", {
      p_user_id: user.id,
      p_request_id: reservation.requestId,
      p_claim_token: reservation.claimToken,
      p_mode: mode,
      p_subjects: rpcSubjects,
      p_examination: examination,
      p_exam_year: examYear,
      p_question_map: prepared.map((item) => ({
        question_id: item.question.id,
        option_order: item.optionOrder,
        position: item.position,
      })),
      p_subject_question_counts: rpcSubjectQuestionCounts,
      p_allowed_duration_seconds: allowedDurationSeconds,
      p_response_questions: questions,
    });
    if (sessionError) {
      console.error("Could not atomically create exam session:", sessionError.message);
      return respond({ error: "Could not create your exam session. Please try again." }, 500);
    }
    if (responsePayload?.error === "TRIAL_LIMIT_REACHED") {
      return respond({ error: "TRIAL_LIMIT_REACHED" }, 403);
    }
    if (!responsePayload?.session?.id || !Array.isArray(responsePayload?.questions)) {
      console.error("Atomic exam session creation returned an invalid response.");
      return respond({ error: "Could not create your exam session. Please try again." }, 500);
    }
    return respond(responsePayload);
  } catch (error) {
    console.error("cbt-start failed", error);
    return respond({ error: "Unable to start the exam right now." }, 500);
  }
});
