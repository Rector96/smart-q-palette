import { createClient } from "npm:@supabase/supabase-js@2";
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
    };

    const questionPools = new Map<string, ExamQuestion[]>();
    for (const subject of subjects) {
      let questionQuery = admin.from("questions")
        .select("id,subject,topic,year,difficulty,question_text,option_a,option_b,option_c,option_d,option_e,diagram_file,correct_answer,explanation,passage,question_type,exam_hint")
        .ilike("subject", subject)
        .eq("examination", examination)
        .eq("is_published", true);
      if (examYear !== null) questionQuery = questionQuery.eq("year", examYear);
      const { data, error } = await questionQuery.limit(1000);
      if (error) return respond({ error: "Could not load the question bank." }, 500);
      questionPools.set(subject, data ?? []);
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

    // Use the canonical subject spelling stored in the question rows for the
    // database RPC. The question lookup is case-insensitive, but the RPC's
    // allocation validation compares subject values exactly.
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
