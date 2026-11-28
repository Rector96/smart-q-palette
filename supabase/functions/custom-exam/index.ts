import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

type ExamQuestion = {
  passage?: string | null;
  question_text: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  correct_answer: string;
};

function respond(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function isQuestion(value: unknown): value is ExamQuestion {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const q = value as Record<string, unknown>;
  return ["question_text", "option_a", "option_b", "option_c", "option_d", "correct_answer"]
    .every((key) => typeof q[key] === "string") &&
    (q.passage === undefined || q.passage === null || typeof q.passage === "string") &&
    ["A", "B", "C", "D"].includes(String(q.correct_answer).toUpperCase());
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return respond({ ok: false, message: "Method not allowed." }, 405);

  try {
    const url = Deno.env.get("SUPABASE_URL");
    let serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    const secretKeysRaw = Deno.env.get("SUPABASE_SECRET_KEYS");
    if (secretKeysRaw) {
      try {
        const keys = JSON.parse(secretKeysRaw);
        if (typeof keys.default === "string") serviceKey = keys.default;
      } catch {
        console.error("Invalid Supabase secret-key configuration.");
      }
    }
    if (!url || !serviceKey) return respond({ ok: false, message: "Server configuration is incomplete." }, 500);

    const body = await req.json();
    const action = String(body.action ?? "");
    const code = String(body.code ?? "").trim().toUpperCase();
    if (!/^[A-Z0-9]{6,12}$/.test(code)) return respond({ ok: false, message: "Invalid exam link." }, 400);

    const admin = createClient(url, serviceKey);
    const { data: exam, error } = await admin
      .from("custom_exams")
      .select("id,title,instructions,duration_minutes,questions,expires_at")
      .eq("share_code", code)
      .maybeSingle();

    if (error) {
      console.error("Shared exam lookup failed:", error);
      return respond({ ok: false, message: "Unable to load this exam right now." }, 500);
    }
    if (!exam) return respond({ ok: false, message: "Exam link not found." }, 404);
    if (exam.expires_at && new Date(exam.expires_at).getTime() < Date.now()) {
      return respond({ ok: false, code: "EXAM_EXPIRED", message: "This exam link has expired." }, 410);
    }
    if (!Array.isArray(exam.questions) || !exam.questions.every(isQuestion)) {
      return respond({ ok: false, message: "This exam contains invalid question data." }, 422);
    }

    const questions = exam.questions as ExamQuestion[];
    if (action === "get") {
      return respond({
        ok: true,
        exam: {
          id: exam.id,
          title: exam.title,
          instructions: exam.instructions,
          duration_minutes: exam.duration_minutes,
          expires_at: exam.expires_at,
          questions: questions.map((q) => ({
            passage: q.passage ?? null,
            question_text: q.question_text,
            option_a: q.option_a,
            option_b: q.option_b,
            option_c: q.option_c,
            option_d: q.option_d,
          })),
        },
      });
    }

    if (action !== "submit") return respond({ ok: false, message: "Unknown exam action." }, 400);
    const studentName = String(body.studentName ?? "").trim().slice(0, 120);
    if (!studentName) return respond({ ok: false, message: "Enter your name before submitting." }, 400);
    const rawAnswers = body.answers;
    if (!rawAnswers || typeof rawAnswers !== "object" || Array.isArray(rawAnswers)) {
      return respond({ ok: false, message: "Invalid answer submission." }, 400);
    }

    const answers: Record<string, string> = {};
    for (const [position, selected] of Object.entries(rawAnswers as Record<string, unknown>)) {
      if (!/^\\d+$/.test(position) || Number(position) < 0 || Number(position) >= questions.length ||
          !["A", "B", "C", "D"].includes(String(selected))) {
        return respond({ ok: false, message: "The submitted answers contain invalid entries." }, 400);
      }
      answers[position] = String(selected);
    }

    const score = questions.reduce((total, q, index) =>
      total + (answers[String(index)] === q.correct_answer.toUpperCase() ? 1 : 0), 0);

    const { error: insertError } = await admin.from("custom_exam_results").insert({
      exam_id: exam.id,
      student_name: studentName,
      score,
      total_questions: questions.length,
      answers,
    });
    if (insertError) {
      console.error("Shared exam result save failed:", insertError);
      return respond({ ok: false, message: "Your answers were graded but the result could not be saved. Please contact the exam creator." }, 500);
    }

    return respond({
      ok: true,
      score,
      totalQuestions: questions.length,
      review: questions.map((q, index) => ({
        passage: q.passage ?? null,
        question_text: q.question_text,
        selected_answer: answers[String(index)] ?? null,
        correct_answer: q.correct_answer.toUpperCase(),
      })),
    });
  } catch (error) {
    console.error("custom-exam error:", error);
    return respond({ ok: false, message: "An unexpected server error occurred." }, 500);
  }
});
