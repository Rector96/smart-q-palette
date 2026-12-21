export type GeneratedAiQuestion = {
  passage: string;
  question_text: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  correct_answer: string;
  explanation: string;
  topic: string;
  difficulty: "easy" | "medium" | "hard";
};

function parseQuestionArray(raw: string): unknown[] {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)\s*```/i)?.[1];
  const candidate = fenced ?? raw;
  const arrayText = candidate.match(/\[[\s\S]*\]/)?.[0];
  if (!arrayText) return [];
  const parsed: unknown = JSON.parse(arrayText);
  return Array.isArray(parsed) ? parsed : [];
}

function normalizeGeneratedQuestions(items: unknown[], requested: number): GeneratedAiQuestion[] {
  const seen = new Set<string>();
  const normalized: GeneratedAiQuestion[] = [];

  for (const item of items) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const row = item as Record<string, unknown>;
    const questionText = typeof row.question_text === "string" ? row.question_text.trim().slice(0, 1500) : "";
    const option = (key: string) => typeof row[key] === "string" ? String(row[key]).trim().slice(0, 500) : "";
    const optionA = option("option_a");
    const optionB = option("option_b");
    const optionC = option("option_c");
    const optionD = option("option_d");
    const answer = typeof row.correct_answer === "string" ? row.correct_answer.trim().toUpperCase() : "";
    const optionValues = [optionA, optionB, optionC, optionD];
    const fingerprint = questionText.toLowerCase().replace(/\s+/g, " ");

    if (!questionText || !optionA || !optionB || !optionC || !optionD ||
        new Set(optionValues.map((value) => value.toLowerCase())).size !== 4 ||
        !["A", "B", "C", "D"].includes(answer) || seen.has(fingerprint)) continue;

    seen.add(fingerprint);
    const difficulty = typeof row.difficulty === "string" && ["easy", "medium", "hard"].includes(row.difficulty.toLowerCase())
      ? row.difficulty.toLowerCase() as "easy" | "medium" | "hard"
      : "medium";

    normalized.push({
      passage: typeof row.passage === "string" ? row.passage.trim().slice(0, 5000) : "",
      question_text: questionText,
      option_a: optionA,
      option_b: optionB,
      option_c: optionC,
      option_d: optionD,
      correct_answer: answer,
      explanation: typeof row.explanation === "string" ? row.explanation.trim().slice(0, 1200) : "",
      topic: typeof row.topic === "string" && row.topic.trim() ? row.topic.trim().slice(0, 100) : "General",
      difficulty,
    });
    if (normalized.length >= requested) break;
  }

  return normalized;
}

export async function generateAiQuestionBatch(
  examination: "JAMB" | "WAEC" | "NECO",
  year: number,
  subject: string,
  count: number,
): Promise<GeneratedAiQuestion[]> {
  const groqKey = Deno.env.get("GROQ_API_KEY");
  const geminiKey = Deno.env.get("GEMINI_API_KEY");
  if (!groqKey && !geminiKey) {
    throw new Error("AI question generation is not configured. Add GROQ_API_KEY or GEMINI_API_KEY to Supabase secrets.");
  }

  const subjectLabels: Record<string, string> = {
    accounting: "Financial Accounting",
    agricultural_science: "Agricultural Science",
    arabic: "Arabic Studies",
    computer: "Computer Studies",
    crs: "Christian Religious Studies",
    english: "English Language",
    irs: "Islamic Religious Studies",
    literature: "Literature in English",
  };
  const subjectName = subjectLabels[subject.toLowerCase()] ?? subject.replace(/_/g, " ");
  const isEnglish = /english/i.test(subjectName);
  const prompt = [
    `Create exactly ${count} original multiple-choice practice questions for Nigerian ${examination} (${examination === "JAMB" ? "UTME" : examination === "WAEC" ? "WASSCE" : "SSCE"}), subject: ${subjectName}, selected year context: ${year}.`,
    "Use the Nigerian curriculum and the exam's expected level and objective-question style. The year is a study filter only: do not claim these are authentic questions from that historical examination and do not reproduce known past-paper questions.",
    "Each question must have four distinct plausible options (A-D), exactly one correct answer, a 1-2 sentence explanation, a topic, and difficulty easy/medium/hard.",
    isEnglish
      ? "For English Language, include a concise original comprehension passage where appropriate and attach the same passage to each question that depends on it. Also include grammar, vocabulary, and usage questions where appropriate."
      : "Do not add a passage unless the question genuinely requires one; otherwise use an empty passage.",
    "Avoid repeated questions, ambiguous wording, trick answers, and unsupported facts. Check the answer and explanation before returning.",
    'Return ONLY a valid JSON array. Each object must contain: passage, question_text, option_a, option_b, option_c, option_d, correct_answer, explanation, topic, difficulty. No markdown or text outside the JSON.',
  ].join("\n");

  const providers = [
    ...(groqKey ? [{
      name: "Groq",
      url: "https://api.groq.com/openai/v1/chat/completions",
      key: groqKey,
      model: Deno.env.get("GROQ_MODEL")?.trim() || "openai/gpt-oss-20b",
    }] : []),
    ...(geminiKey ? [{
      name: "Gemini",
      url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
      key: geminiKey,
      model: Deno.env.get("GEMINI_MODEL")?.trim() || "gemini-3.8-flash",
    }] : []),
  ];

  for (const provider of providers) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30000);
    try {
      const response = await fetch(provider.url, {
        method: "POST",
        signal: controller.signal,
        headers: {
          Authorization: `Bearer ${provider.key}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: provider.model,
          messages: [
            { role: "system", content: "You write accurate Nigerian secondary-school and UTME assessment questions. Return only the requested JSON array." },
            { role: "user", content: prompt },
          ],
          temperature: 0.25,
          max_tokens: Math.min(8000, Math.max(1200, count * 130)),
        }),
      });

      if (!response.ok) {
        console.error(`${provider.name} question generation returned HTTP ${response.status}.`);
        continue;
      }

      const payload = await response.json();
      const raw = payload?.choices?.[0]?.message?.content;
      if (typeof raw !== "string") continue;
      const questions = normalizeGeneratedQuestions(parseQuestionArray(raw), count);
      if (questions.length > 0) return questions;
      console.error(`${provider.name} returned no valid question objects.`);
    } catch (error) {
      console.error(`${provider.name} question generation failed:`, error);
      if (controller.signal.aborted) {
        // Do not immediately spend tokens on a second provider after a timeout.
        break;
      }
    } finally {
      clearTimeout(timeout);
    }
  }

  throw new Error("AI could not produce valid questions right now. Please retry; any questions already saved will be reused.");
}
