import { createClient } from "npm:@supabase/supabase-js@2";
import { failExamStartReservation, reserveExamStart } from "../_shared/exam-start-idempotency.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

type ProviderQuestion = {
  id: number | string;
  question: string;
  passage?: unknown;
  options?: unknown;
  option?: unknown;
  answer?: unknown;
  solution?: unknown;
  image?: unknown;
  metadata?: unknown;
  topic?: unknown;
};

type NormalizedQuestion = {
  id: string;
  subject: string;
  question: string;
  passage: string | null;
  options: Record<string, string>;
  answer: string;
  solution: string | null;
  image: string | null;
  topic: string | null;
  source: "sdashapi" | "question_bank";
};

function respond(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function shuffle<T>(items: T[]): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function getSourceQuestions(result: unknown): unknown[] {
  if (Array.isArray(result)) return result;
  if (!result || typeof result !== "object") return [];
  const value = result as Record<string, unknown>;
  if (Array.isArray(value.data)) return value.data;
  if (value.question && typeof value.question === "object") return [value.question];
  if (value.data && typeof value.data === "object") return [value.data];
  return [];
}

function normalizeQuestions(source: unknown[], subject: string): NormalizedQuestion[] {
  const seen = new Set<string>();
  return source
    .filter((q): q is ProviderQuestion =>
      !!q && typeof q === "object" && "id" in q && "question" in q &&
      (typeof q.id === "number" || typeof q.id === "string") &&
      /^\d+$/.test(String(q.id)) && typeof q.question === "string"
    )
    .map((q) => {
      const raw = q.options ?? q.option ?? {};
      const sourceOptions = raw && typeof raw === "object"
        ? raw as Record<string, unknown>
        : {};
      const options: Record<string, string> = {};
      for (const letter of ["a", "b", "c", "d", "e"]) {
        const value = sourceOptions[letter] ?? sourceOptions[letter.toUpperCase()];
        if (typeof value === "string" && value.trim()) {
          options[letter.toUpperCase()] = value.trim();
        }
      }
      return {
        id: String(q.id),
        subject,
        question: q.question.trim(),
        passage: typeof q.passage === "string" ? q.passage.trim() || null : null,
        options,
        answer: String(q.answer ?? "").trim().toUpperCase(),
        solution: typeof q.solution === "string" ? q.solution : null,
        image: typeof q.image === "string" ? q.image : null,
        source: "sdashapi" as const,
        topic: typeof q.topic === "string"
          ? q.topic.trim() || null
          : q.metadata && typeof q.metadata === "object" &&
              typeof (q.metadata as Record<string, unknown>).topic === "string"
            ? String((q.metadata as Record<string, unknown>).topic).trim() || null
            : null,
      };
    })
    .filter((q) => {
      if (!q.question || !q.options.A || !q.options.B || !q.options.C || !q.options.D ||
          !["A", "B", "C", "D", "E"].includes(q.answer) ||
          !q.options[q.answer] || seen.has(q.id)) return false;
      seen.add(q.id);
      return true;
    });
}


function stableBankQuestionId(id: string): string {
  const hex = id.replace(/-/g, "").slice(0, 14);
  return (BigInt("0x" + hex) || 1n).toString();
}

function normalizeBankQuestion(row: Record<string, unknown>, subject: string): NormalizedQuestion | null {
  const options: Record<string, string> = {};
  for (const [letter, column] of [["A", "option_a"], ["B", "option_b"], ["C", "option_c"], ["D", "option_d"], ["E", "option_e"]] as const) {
    const value = row[column];
    if (typeof value === "string" && value.trim()) options[letter] = value.trim();
  }
  const answer = String(row.correct_answer ?? "").trim().toUpperCase();
  const question = typeof row.question_text === "string" ? row.question_text.trim() : "";
  if (!question || !options[answer] || !["A", "B", "C", "D", "E"].includes(answer) ||
      !options.A || !options.B || !options.C || !options.D || typeof row.id !== "string") return null;
  return {
    id: stableBankQuestionId(row.id),
    subject,
    question,
    passage: typeof row.passage === "string" ? row.passage : null,
    options,
    answer,
    solution: typeof row.explanation === "string" ? row.explanation : null,
    image: typeof row.diagram_url === "string" ? row.diagram_url : null,
    topic: typeof row.topic === "string" ? row.topic : null,
    source: "question_bank",
  };
}

function questionFingerprint(question: NormalizedQuestion): string {
  const normalize = (value: string | null) => (value ?? "").toLowerCase().replace(/\s+/g, " ").trim();
  return [
    normalize(question.question), normalize(question.passage),
    ...["A", "B", "C", "D", "E"].map((key) => normalize(question.options[key] ?? "")),
    question.answer,
  ].join("|");
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return respond({ ok: false, message: "Method not allowed." }, 405);

  try {
    const token = req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "").trim();
    if (!token) return respond({ ok: false, message: "Authentication required." }, 401);

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    let serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    const secretKeysRaw = Deno.env.get("SUPABASE_SECRET_KEYS");
    if (secretKeysRaw) {
      try {
        const secretKeys = JSON.parse(secretKeysRaw);
        if (typeof secretKeys.default === "string") serviceKey = secretKeys.default;
      } catch {
        console.error("Invalid SUPABASE_SECRET_KEYS configuration.");
      }
    }
    const providerEnvironment = (Deno.env.get("SDASHAPI_ENV") ?? "sandbox").trim().toLowerCase();
    if (providerEnvironment !== "sandbox" && providerEnvironment !== "production") {
      return respond({ ok: false, message: "Invalid question-provider environment configuration." }, 500);
    }
    if (!supabaseUrl || !serviceKey) {
      return respond({ ok: false, message: "Server configuration is incomplete." }, 500);
    }
    const admin = createClient(supabaseUrl, serviceKey);
    const { data: userData, error: authError } = await admin.auth.getUser(token);
    if (authError || !userData.user) {
      return respond({ ok: false, message: "Invalid or expired session." }, 401);
    }

    const body = await req.json();
    const mode = String(body.mode ?? "cbt").toLowerCase();
    const examination = String(body.examination ?? "").toUpperCase();
    const year = Number(body.year);
    const subjects: string[] = Array.isArray(body.subjects)
      ? body.subjects.map((value: unknown) => String(value).trim().toLowerCase())
      : [String(body.subject ?? "").trim().toLowerCase()];
    const suppliedCounts = body.subjectQuestionCounts ?? body.questionCounts ?? {};
    const countsInput = subjects.length === 1 &&
      Object.keys(suppliedCounts).length === 0 && body.limit != null
      ? { [subjects[0]]: body.limit }
      : suppliedCounts;
    const durationSeconds = Number(body.durationSeconds ?? 0);

    if (!["practice", "cbt", "mock"].includes(mode)) {
      return respond({ ok: false, message: "Choose Practice, CBT Exam or Mock." }, 400);
    }
    if (!["WAEC", "JAMB", "NECO"].includes(examination)) {
      return respond({ ok: false, message: "Choose JAMB, WAEC or NECO." }, 400);
    }
    if (!Number.isInteger(year) || year < 1900 || year > 2100) {
      return respond({ ok: false, message: "Enter a valid examination year." }, 400);
    }
    if (subjects.length !== (mode === "mock" ? 4 : 1) ||
        subjects.some((subject: string) => !/^[a-z][a-z\s-]{1,49}$/.test(subject)) ||
        new Set(subjects).size !== subjects.length) {
      return respond({
        ok: false,
        message: mode === "mock" ? "Mock exams require four different subjects." : "Choose one valid subject.",
      }, 400);
    }
    if (!countsInput || typeof countsInput !== "object" || Array.isArray(countsInput)) {
      return respond({ ok: false, message: "Set a question count for each subject." }, 400);
    }

    const allocations: Record<string, number> = {};
    for (const subject of subjects) {
      const count = Number(countsInput[subject] ?? (subjects.length === 1 ? body.limit : NaN));
      if (!Number.isInteger(count) || count < 1 || count > 50) {
        return respond({
          ok: false,
          code: "INVALID_SUBJECT_ALLOCATION",
          message: "Choose between 1 and 50 questions for each subject.",
        }, 400);
      }
      allocations[subject] = count;
    }
    if (Object.keys(countsInput).length !== subjects.length ||
        Object.keys(countsInput).some((subject) => !subjects.includes(subject))) {
      return respond({ ok: false, message: "Question counts must match the selected subjects." }, 400);
    }

    if (mode === "practice" ? durationSeconds !== 0 :
        (!Number.isInteger(durationSeconds) || durationSeconds < 60 || durationSeconds > 86400)) {
      return respond({
        ok: false,
        message: mode === "practice" ? "Practice mode is untimed." : "Timed exams require a valid duration.",
      }, 400);
    }

    const reservation = await reserveExamStart(admin, userData.user.id, "sdashapi", body.requestId, {
      mode, examination, year, subjects, allocations, durationSeconds,
    });
    if (reservation.response) return respond(reservation.response, reservation.status);
    if (reservation.status !== 200 || !reservation.requestId || !reservation.claimToken) {
      return respond({ ok: false, message: "Could not safely prepare this exam." }, reservation.status);
    }

    let examStartCompleted = false;
    try {
      const providerType = examination === "JAMB" ? "utme" : examination === "NECO" ? "neco" : "wassce";
      // Sandbox access is limited to V1; production continues using V2.
      const questionApiVersion = providerEnvironment === "sandbox" ? "v1" : "v2";
      const questions: NormalizedQuestion[] = [];
      const sourceCounts: Record<string, { bank: number; provider: number }> = {};

      // Keep SdashAPI exam attempts in the same per-student anti-repeat cycle
      // as the local bank flow, using a stable content fingerprint.
      const { data: seenRows, error: seenError } = await admin
        .from("user_seen_sdashapi_questions")
        .select("subject,content_fingerprint")
        .eq("user_id", userData.user.id)
        .eq("examination", examination)
        .eq("exam_year", year)
        .in("subject", subjects);
      if (seenError) {
        console.error("Could not load SdashAPI question history:", seenError);
        return respond({ ok: false, code: "QUESTION_HISTORY_UNAVAILABLE", message: "Your question history could not be checked safely. Please try again." }, 503);
      }
      const seenBySubject = new Map<string, Set<string>>();
      for (const subject of subjects) seenBySubject.set(subject, new Set());
      for (const row of seenRows ?? []) {
        seenBySubject.get(String(row.subject))?.add(String(row.content_fingerprint));
      }

      // Prefer the canonical ROCKCBT bank. Only published questions with the
      // exact examination/year/subject tuple are eligible for student use.
      for (const subject of subjects) {
        const requested = allocations[subject];
        const { data: bankRows, error: bankError } = await admin
          .from("questions")
          .select("id,subject,topic,question_text,option_a,option_b,option_c,option_d,option_e,correct_answer,explanation,passage,diagram_url")
          .eq("examination", examination)
          .eq("year", year)
          .ilike("subject", subject)
          .eq("is_published", true)
          .neq("question_source", "ai_generated")
          .limit(500);

        if (bankError) {
          console.error("Question-bank lookup failed:", bankError);
          return respond({ ok: false, code: "QUESTION_BANK_UNAVAILABLE", message: "The question bank could not be checked safely. Please try again." }, 503);
        }

        const bankQuestions = (bankRows ?? [])
          .map((row: Record<string, unknown>) => normalizeBankQuestion(row, subject))
          .filter((q: NormalizedQuestion | null): q is NormalizedQuestion => q !== null);
        const seenFingerprints = seenBySubject.get(subject) ?? new Set<string>();
        const unseenBank = bankQuestions.filter((q) => !seenFingerprints.has(questionFingerprint(q)));
        const seenBank = bankQuestions.filter((q) => seenFingerprints.has(questionFingerprint(q)));
        // Exhaust unseen bank questions first. Reuse previously seen bank
        // questions only when the exact bank pool cannot satisfy the count.
        const selectedBank = [
          ...shuffle(unseenBank),
          ...shuffle(seenBank),
        ].slice(0, requested);
        questions.push(...selectedBank);
        sourceCounts[subject] = { bank: selectedBank.length, provider: 0 };
      }

      const missingBySubject = Object.fromEntries(subjects.map((subject: string) => [
        subject, Math.max(0, allocations[subject] - sourceCounts[subject].bank),
      ])) as Record<string, number>;
      const totalMissing = Object.values(missingBySubject).reduce((sum, count) => sum + count, 0);

      // SdashAPI has confirmed that English and Mathematics are not supported
      // by its sandbox. Keep those subjects bank-only until production is enabled.
      // A complete bank hit still works; only a bank shortfall is blocked.
      const sandboxRestrictedSubjects = providerEnvironment === "sandbox"
        ? subjects.filter((subject) =>
            missingBySubject[subject] > 0 &&
            ["english", "math", "mathematics"].includes(subject.trim().toLowerCase())
          )
        : [];
      if (sandboxRestrictedSubjects.length > 0) {
        const restrictedDetails = sandboxRestrictedSubjects.map((subject) => {
          const label = subject === "math" || subject === "mathematics"
            ? "Mathematics"
            : "English";
          return `${label}: ${sourceCounts[subject].bank} bank question(s) available; ${missingBySubject[subject]} more needed`;
        }).join("; ");
        return respond({
          ok: false,
          code: "SANDBOX_SUBJECT_UNAVAILABLE",
          message: `SdashAPI sandbox does not provide English or Mathematics. ${restrictedDetails}. Reduce the question count to what ROCKCBT has in its bank, or use these subjects when the production API is enabled.`,
          availableFromBank: sourceCounts,
          missingBySubject,
        }, 422);
      }

      // A full bank hit is completely provider-independent: no token check and
      // no outbound SdashAPI request occurs.
      if (totalMissing > 0) {
        const accessToken = providerEnvironment === "production"
          ? Deno.env.get("SDASHAPI_PRODUCTION_ACCESS_TOKEN")
          : Deno.env.get("SDASHAPI_ACCESS_TOKEN");
        if (!accessToken) {
          return respond({
            ok: false,
            code: providerEnvironment === "production" ? "PRODUCTION_PROVIDER_TOKEN_MISSING" : "PROVIDER_TOKEN_MISSING",
            message: providerEnvironment === "production"
              ? "The question bank is short and the production provider token is not configured."
              : "The question bank is short and the sandbox provider token is not configured.",
            availableFromBank: sourceCounts,
            missingBySubject,
          }, 503);
        }

        const providerType = examination === "JAMB" ? "utme" : examination === "NECO" ? "neco" : "wassce";
        // Sandbox access is limited to V1; production continues using V2.
        const questionApiVersion = providerEnvironment === "sandbox" ? "v1" : "v2";

        for (const subject of subjects) {
          const missing = missingBySubject[subject];
          if (missing === 0) continue;

          const url = new URL(`https://sdashapi.com/api/${questionApiVersion}/q`);
          url.searchParams.set("subject", subject);
          url.searchParams.set("type", providerType);
          url.searchParams.set("year", String(year));
          url.searchParams.set("limit", String(missing));

          let upstream: Response;
          try {
            upstream = await fetch(url, {
              method: "GET",
              headers: { AccessToken: accessToken, Accept: "application/json" },
              signal: AbortSignal.timeout(20000),
            });
          } catch {
            return respond({
              ok: false, code: "PROVIDER_UNAVAILABLE",
              message: "The question provider could not be reached. Please try again.",
              availableFromBank: sourceCounts,
              missingBySubject,
            }, 503);
          }

          const raw = await upstream.text();
          let result: unknown;
          try {
            result = JSON.parse(raw);
          } catch {
            return respond({ ok: false, message: "The question provider returned an invalid response." }, 502);
          }

          if (!upstream.ok) {
            if (upstream.status === 401) {
              return respond({ ok: false, code: "PROVIDER_TOKEN_INVALID", message: "The provider token is invalid." }, 503);
            }
            if (upstream.status === 403) {
              return respond({ ok: false, code: "PROVIDER_ACCESS_RESTRICTED", message: "This exam selection is not available on the active provider plan." }, 403);
            }
            if (upstream.status === 404) {
              return respond({ ok: false, code: "NO_QUESTIONS_FOUND", message: "No questions were found for " + subject + " in " + year + ".", availableFromBank: sourceCounts }, 404);
            }
            if (upstream.status === 429) {
              return respond({ ok: false, code: "PROVIDER_QUOTA_EXCEEDED", message: "The provider request limit has been reached. Try again later." }, 429);
            }
            console.error("SdashAPI upstream status:", upstream.status);
            return respond({ ok: false, message: "Unable to fetch questions right now." }, 502);
          }

          const normalized = normalizeQuestions(getSourceQuestions(result), subject);
          const seenForSubject = new Set([
            ...(seenBySubject.get(subject) ?? new Set<string>()),
            ...questions.filter((q) => q.subject === subject).map(questionFingerprint),
          ]);
          const uniqueProviderQuestions = normalized.filter((q) => {
            const fingerprint = questionFingerprint(q);
            if (seenForSubject.has(fingerprint)) return false;
            seenForSubject.add(fingerprint);
            return true;
          }).slice(0, missing);
          if (uniqueProviderQuestions.length !== missing) {
            return respond({
              ok: false,
              code: "INSUFFICIENT_UNIQUE_QUESTIONS",
              message: "Only " + uniqueProviderQuestions.length + " new valid questions were available for " +
                subject + " in " + year + "; " + missing + " additional questions were required. No incomplete exam was created.",
              availableFromBank: sourceCounts,
            }, 422);
          }

          questions.push(...uniqueProviderQuestions);
          sourceCounts[subject].provider = uniqueProviderQuestions.length;
        }
      }

      // Shuffle the combined bank/provider selection without changing each
      // subject's requested allocation.
      const orderedQuestions = shuffle(questions);
      const actualCounts = Object.fromEntries(subjects.map((subject: string) => [
        subject, orderedQuestions.filter((question) => question.subject === subject).length,
      ]));
      if (orderedQuestions.length !== Object.values(allocations).reduce((sum, count) => sum + count, 0) ||
          subjects.some((subject: string) => actualCounts[subject] !== allocations[subject])) {
        return respond({ ok: false, code: "QUESTION_ALLOCATION_MISMATCH", message: "The selected questions did not match the requested subject allocations. Please retry." }, 500);
      }

      const responseTemplate = {
        ok: true,
        mode,
        examination,
        subjects,
        subjectQuestionCounts: allocations,
        year,
        total: orderedQuestions.length,
        questionSources: sourceCounts,
        durationSeconds,
        questions: orderedQuestions.map((q, index) => ({
          position: index + 1,
          subject: q.subject,
          question: q.question,
          passage: q.passage,
          options: q.options,
          image: q.image,
          topic: q.topic,
          source: q.source,
        })),
      };

      const { data: responsePayload, error: sessionError } = await admin.rpc(
        "create_idempotent_sdashapi_exam_session",
        {
          p_user_id: userData.user.id,
          p_request_id: reservation.requestId,
          p_claim_token: reservation.claimToken,
          p_mode: mode,
          p_examination: examination,
          p_exam_year: year,
          p_subjects: subjects,
          p_subject_question_counts: allocations,
          p_questions: orderedQuestions,
          p_duration_seconds: durationSeconds,
          p_response_template: responseTemplate,
        },
      );

      if (sessionError || !responsePayload?.sessionId) {
        console.error("SdashAPI atomic session creation failed:", sessionError);
        return respond({
          ok: false,
          message: "Questions were fetched, but the exam session could not be saved.",
        }, 500);
      }

      // Record every question actually served so later attempts prefer
      // unseen material. The fingerprint is independent of source IDs, so
      // an imported SdashAPI question and its bank copy share one history key.
      const seenInThisAttempt = orderedQuestions.map((q) => ({
        user_id: userData.user.id,
        examination,
        exam_year: year,
        subject: q.subject,
        content_fingerprint: questionFingerprint(q),
      }));
      const { error: historyWriteError } = await admin
        .from("user_seen_sdashapi_questions")
        .upsert(seenInThisAttempt, {
          onConflict: "user_id,examination,exam_year,subject,content_fingerprint",
          ignoreDuplicates: true,
        });
      if (historyWriteError) {
        console.error("Could not record SdashAPI question history:", historyWriteError);
      }

      examStartCompleted = true;
      return respond(responsePayload);
    } finally {
      if (!examStartCompleted) {
        await failExamStartReservation(
          admin,
          userData.user.id,
          "sdashapi",
          reservation.requestId,
          reservation.claimToken,
          "Provider or session preparation failed; reservation released for retry.",
        );
      }
    }
  } catch (error) {
    console.error("sdashapi-start error:", error);
    return respond({ ok: false, message: "An unexpected server error occurred." }, 500);
  }
});
