import { createClient } from "npm:@supabase/supabase-js@2";
import { failExamStartReservation, reserveExamStart } from "../_shared/exam-start-idempotency.ts";
import { generateAiQuestionBatch } from "../_shared/ai-question-generator.ts";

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

const SUBJECT_SEARCH_PATTERNS: Record<string, string[]> = {
  accounting: ["accounting", "financial accounting"],
  agricultural_science: ["agricultural science", "agric. science", "agriculture"],
  arabic: ["arabic", "arabic studies"],
  biology: ["biology"],
  chemistry: ["chemistry"],
  civic_education: ["civic education"],
  commerce: ["commerce"],
  computer: ["computer", "computer studies"],
  crs: ["crs", "crk", "christian religious studies", "christian religious knowledge"],
  current_affairs: ["current affairs"],
  economics: ["economics"],
  english: ["english", "english language"],
  literature: ["literature", "literature in english"],
  fine_art: ["fine art"],
  general_science: ["general science"],
  geography: ["geography"],
  government: ["government"],
  hausa: ["hausa"],
  history: ["history"],
  home_economics: ["home economics"],
  igbo: ["igbo"],
  insurance: ["insurance"],
  irs: ["irs", "irk", "islamic religious studies", "islamic religious knowledge"],
  mathematics: ["mathematics"],
  music: ["music"],
  physics: ["physics"],
  yoruba: ["yoruba"],
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return respond({ error: "Method not allowed" }, 405);

  let releaseFailedReservation: (() => Promise<unknown>) | null = null;
  let reservationCompleted = false;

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
    if (subjects.some((subject) => subject.length > 80 || !/^[a-z0-9][a-z0-9 _&./-]*$/i.test(subject))) {
      return respond({ error: "One of the selected subjects is invalid." }, 400);
    }
    if (mode === "practice" && subjects.length !== 1) return respond({ error: "Practice mode allows one subject at a time." }, 400);
    if (mode === "cbt" && subjects.length !== 1) return respond({ error: "CBT Exam mode allows one subject at a time." }, 400);
    if (mode === "mock" && subjects.length !== 4) return respond({ error: "Mock mode requires exactly four subjects." }, 400);
    if (!["JAMB", "WAEC", "NECO"].includes(examination)) return respond({ error: "Choose JAMB, WAEC or NECO." }, 400);
    if (examYear !== null && (!Number.isInteger(examYear) || examYear < 1900 || examYear > new Date().getFullYear())) return respond({ error: "Choose a valid examination year." }, 400);
    if (!["practice", "cbt", "mock", "revision"].includes(mode)) return respond({ error: "Invalid examination mode." }, 400);

    const { data: profile, error: profileError } = await admin.from("profiles")
      .select("trial_count, is_subscribed").eq("user_id", user.id).single();
    if (profileError || !profile) return respond({ error: "Your student profile could not be loaded." }, 404);
    if (!profile.is_subscribed && profile.trial_count >= 3) return respond({ error: "TRIAL_LIMIT_REACHED" }, 403);
    const reservation = await reserveExamStart(admin, user.id, "local", requestBody.requestId, {
      mode, subjects, examination, examYear, subjectQuestionCounts, allowedDurationSeconds, adaptive,
    }, 300);
    if (reservation.response) return respond(reservation.response, reservation.status);
    if (reservation.status !== 200 || !reservation.requestId || !reservation.claimToken) {
      return respond(reservation.response ?? { error: "Could not safely prepare this exam." }, reservation.status);
    }
    releaseFailedReservation = () => failExamStartReservation(
      admin,
      user.id,
      "local",
      reservation.requestId,
      reservation.claimToken,
      "Exam preparation failed before the session was completed.",
    );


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
      verification_notes: string | null;
      answer_status: string;
      question_source: string;
    };

    const questionPools = new Map<string, ExamQuestion[]>();
    const prepareSubjectPool = async (subject: string): Promise<{ pool?: ExamQuestion[]; error?: Response }> => {
      const loadSubjectPool = async () => {
        let query = admin.from("questions")
          .select("id,subject,topic,year,difficulty,question_text,option_a,option_b,option_c,option_d,option_e,diagram_file,correct_answer,explanation,passage,question_type,exam_hint,verification_notes,answer_status,question_source")
          .or((SUBJECT_SEARCH_PATTERNS[subject.toLowerCase()] ?? [subject.replace(/_/g, " ")]).map((pattern) => `subject.ilike.${pattern}`).join(","))
          .eq("examination", examination)
          .eq("is_published", true);
        if (examYear !== null) query = query.eq("year", examYear);
        return await query.limit(1000);
      };

      const { data, error } = await loadSubjectPool();
      if (error) return { error: respond({ error: "Could not load the question bank." }, 500) };
      let subjectPool = data ?? [];
      const requiredCount = Number(subjectQuestionCounts[subject]);

      // Revision must use questions already assigned for review. Other modes can
      // fill a short local bank with one shared, cached AI batch for this selection.
      if (mode !== "revision" && examYear !== null && subjectPool.length < requiredCount) {
        const claimToken = crypto.randomUUID();
        const now = new Date();
        const nowIso = now.toISOString();
        const leaseExpiresAt = new Date(now.getTime() + 180_000).toISOString();
        const lockKey = {
          examination,
          exam_year: examYear,
          subject: subject.toLowerCase(),
        };

        const { data: insertedLock, error: insertLockError } = await admin
          .from("ai_question_generation_locks")
          .insert({ ...lockKey, claim_token: claimToken, lease_expires_at: leaseExpiresAt })
          .select("claim_token")
          .maybeSingle();

        let lockAcquired = Boolean(insertedLock);
        if (!lockAcquired && insertLockError?.code !== "23505") {
          console.error("AI question lock insert failed:", insertLockError);
          return { error: respond({ error: "AI question preparation is temporarily unavailable." }, 503) };
        }

        if (!lockAcquired) {
          const { data: reclaimedLock, error: reclaimError } = await admin
            .from("ai_question_generation_locks")
            .update({ claim_token: claimToken, lease_expires_at: leaseExpiresAt })
            .eq("examination", lockKey.examination)
            .eq("exam_year", lockKey.exam_year)
            .eq("subject", lockKey.subject)
            .lt("lease_expires_at", nowIso)
            .select("claim_token")
            .maybeSingle();
          if (reclaimError) {
            console.error("AI question lock reclaim failed:", reclaimError);
            return { error: respond({ error: "AI question preparation is temporarily unavailable." }, 503) };
          }
          lockAcquired = Boolean(reclaimedLock);
        }

        if (!lockAcquired) {
          return {
            error: respond({
              error: `Questions for ${subject} are being prepared for other students. Please wait briefly and try again.`,
              code: "AI_QUESTION_GENERATION_IN_PROGRESS",
            }, 409),
          };
        }

        try {
          // Recheck after acquiring the lock; another request may have filled the
          // shared bank while this request was waiting.
          const refreshed = await loadSubjectPool();
          if (refreshed.error) return { error: respond({ error: "Could not refresh the question bank." }, 500) };
          subjectPool = refreshed.data ?? [];

          const missingCount = Math.max(0, requiredCount - subjectPool.length);
          if (missingCount > 0) {
            const generated = await generateAiQuestionBatch(examination as "JAMB" | "WAEC" | "NECO", examYear, subject, missingCount);
            const existingTexts = new Set(subjectPool.map((question) =>
              question.question_text.trim().toLowerCase().replace(/\s+/g, " ")
            ));
            const rows = generated
              .filter((question) => !existingTexts.has(question.question_text.trim().toLowerCase().replace(/\s+/g, " ")))
              .map((question) => ({
                subject: subject.toLowerCase(),
                topic: question.topic || "General",
                year: examYear,
                difficulty: question.difficulty,
                question_text: question.question_text,
                option_a: question.option_a,
                option_b: question.option_b,
                option_c: question.option_c,
                option_d: question.option_d,
                correct_answer: question.correct_answer,
                explanation: question.explanation || null,
                passage: question.passage || null,
                examination,
                answer_status: "UNVERIFIED",
                question_source: "ai_generated",
                verification_notes: "Original AI-generated practice question; not an authenticated official past-paper question.",
                is_published: true,
              }));

            if (rows.length > 0) {
              const { error: insertQuestionsError } = await admin.from("questions").insert(rows);
              if (insertQuestionsError) {
                console.error("Could not save generated question batch:", insertQuestionsError);
                return { error: respond({ error: "Generated questions could not be saved. Please try again." }, 500) };
              }
            }

            // Keep any valid partial batch. A retry only generates the remaining
            // missing questions instead of paying for the same questions again.
            const afterGeneration = await loadSubjectPool();
            if (afterGeneration.error) return { error: respond({ error: "Could not load the prepared questions." }, 500) };
            subjectPool = afterGeneration.data ?? [];
          }
        } catch (generationError) {
          console.error("AI question generation failed:", generationError);
          const reason = generationError instanceof Error ? generationError.message : "";
          if (reason.includes("not configured")) {
            return {
              error: respond({
                error: "AI question generation is not configured. Add GROQ_API_KEY or GEMINI_API_KEY to Supabase Edge Function secrets.",
                code: "AI_QUESTION_PROVIDER_NOT_CONFIGURED",
              }, 503),
            };
          }
          return {
            error: respond({
              error: "We could not prepare enough questions right now. Please try again shortly.",
              code: "AI_QUESTION_GENERATION_FAILED",
            }, 503),
          };
        } finally {
          const { error: releaseError } = await admin
            .from("ai_question_generation_locks")
            .delete()
            .eq("examination", lockKey.examination)
            .eq("exam_year", lockKey.exam_year)
            .eq("subject", lockKey.subject)
            .eq("claim_token", claimToken);
          if (releaseError) console.error("Could not release AI question lock:", releaseError);
        }
      }

      return { pool: subjectPool };
    };

    // At most two subject batches run concurrently. This keeps four-subject mock
    // exams within the free Edge Function wall-clock limit without a burst of
    // provider requests that could trigger free-tier rate limits.
    for (let offset = 0; offset < subjects.length; offset += 2) {
      const batch = await Promise.all(subjects.slice(offset, offset + 2).map(async (subject) => ({
        subject,
        ...(await prepareSubjectPool(subject)),
      })));
      const failed = batch.find((item) => item.error);
      if (failed?.error) return failed.error;
      for (const item of batch) questionPools.set(item.subject, item.pool ?? []);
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
      const subjectPool = questionPools.get(subject) ?? [];
      const verifiedPool = subjectPool.filter((question) =>
        question.answer_status === "VERIFIED_KEY" || question.answer_status === "SOLVED"
      );
      const otherPool = subjectPool.filter((question) =>
        question.answer_status !== "VERIFIED_KEY" && question.answer_status !== "SOLVED"
      );
      const shuffled = [...shuffle(verifiedPool), ...shuffle(otherPool)];
      if (shuffled.length < count) {
        if (mode === "revision") {
          return respond({ error: `${subject} has only ${shuffled.length} questions available for revision right now.` }, 400);
        }
        return respond({
          error: `We prepared ${shuffled.length} of ${count} questions for ${subject}. Please retry; saved questions will be reused and only the missing questions will be generated.`,
          code: "AI_QUESTION_BANK_INCOMPLETE",
        }, 503);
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
        : [...shuffle(unseen), ...shuffle(previouslySeen)];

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

    const questions = prepared.map((item) => ({
      id: item.question.id, subject: item.question.subject, topic: item.question.topic,
      year: item.question.year, difficulty: item.question.difficulty,
      question_text: item.question.question_text, options: item.displayOptions,
      ...((mode === "practice" || mode === "revision") ? { correct_answer: item.displayedCorrect, explanation: item.question.explanation } : {}),
      passage: item.question.passage, diagram_url: item.question.diagram_file, question_type: item.question.question_type,
      exam_hint: item.question.exam_hint,
      question_source: item.question.question_source === "ai_generated" ? "ai_generated" : "question_bank",
    }));
    const { data: responsePayload, error: sessionError } = await admin.rpc("create_idempotent_cbt_exam_session", {
      p_user_id: user.id,
      p_request_id: reservation.requestId,
      p_claim_token: reservation.claimToken,
      p_mode: mode,
      p_subjects: subjects,
      p_examination: examination,
      p_exam_year: examYear,
      p_question_map: prepared.map((item) => ({
        question_id: item.question.id,
        option_order: item.optionOrder,
        position: item.position,
      })),
      p_subject_question_counts: subjectQuestionCounts,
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
    reservationCompleted = true;
    return respond(responsePayload);
  } catch (error) {
    console.error("cbt-start failed", error);
    return respond({ error: "Unable to start the exam right now." }, 500);
  } finally {
    if (releaseFailedReservation && !reservationCompleted) {
      await releaseFailedReservation();
    }
  }
});
