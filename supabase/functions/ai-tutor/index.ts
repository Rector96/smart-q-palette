import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const jsonError = (message: string, status: number) =>
  new Response(JSON.stringify({ error: message }), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

type JsonRecord = Record<string, unknown>;
type TutorCardRecord = JsonRecord & { heading: string; explanation: string; formula?: string | null };
type TutorCalloutRecord = JsonRecord & { text: string };
type TutorPracticeRecord = JsonRecord & { question: string; hint: string };

const isJsonRecord = (value: unknown): value is JsonRecord =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isTutorCard = (value: unknown): value is TutorCardRecord =>
  isJsonRecord(value) &&
  typeof value.heading === "string" &&
  typeof value.explanation === "string" &&
  (value.formula === undefined || value.formula === null || typeof value.formula === "string");

const isTutorCallout = (value: unknown): value is TutorCalloutRecord =>
  isJsonRecord(value) && typeof value.text === "string";

const isTutorPractice = (value: unknown): value is TutorPracticeRecord =>
  isJsonRecord(value) && typeof value.question === "string" && typeof value.hint === "string";

function validateTutorJson(raw: string): string | null {
  try {
    const value: unknown = JSON.parse(raw.trim().replace(/^\uFEFF/, ""));
    if (!isJsonRecord(value)) return null;
    if (value.type === "chat" && typeof value.message === "string" && value.message.trim()) {
      return JSON.stringify(value);
    }
    const title = value.title;
    const summary = value.summary;
    const cards = value.cards;
    const callout = value.callout;
    const practice = value.practice;
    const validCards = Array.isArray(cards) ? cards.filter(isTutorCard) : [];
    if (
      value.type !== "lesson" ||
      typeof title !== "string" ||
      typeof summary !== "string" ||
      !Array.isArray(cards) ||
      cards.length < 2 ||
      cards.length > 5 ||
      validCards.length !== cards.length ||
      !isTutorCallout(callout) ||
      !isTutorPractice(practice)
    ) return null;
    const normalized = {
      type: "lesson",
      title,
      summary,
      cards: validCards.map((card, index) => ({
        badge: typeof card.badge === "string" ? card.badge : `Step ${index + 1}`,
        heading: card.heading,
        explanation: card.explanation,
        formula: typeof card.formula === "string" ? card.formula : null,
        is_final_answer: card.is_final_answer === true,
      })),
      callout: {
        label: typeof callout.label === "string" ? callout.label : "Exam tip",
        text: callout.text,
      },
      practice: { question: practice.question, hint: practice.hint },
    };
    return JSON.stringify(normalized);
  } catch {
    return null;
  }
}

serve(async (req) => {
  let quotaUserId: string | null = null;
  let quotaReserved = false;
  let serviceClient: ReturnType<typeof createClient> | null = null;

  const releaseQuota = async () => {
    if (!quotaReserved || !quotaUserId || !serviceClient) return;
    try {
      for (let attempt = 0; attempt < 5; attempt++) {
        const { data: profile, error } = await serviceClient
          .from("profiles")
          .select("ai_tutor_usage")
          .eq("user_id", quotaUserId)
          .maybeSingle();
        if (error || !profile) break;
        const currentCount = Math.max(0, Number(profile.ai_tutor_usage) || 0);
        if (currentCount === 0) break;
        const { data: updated } = await serviceClient
          .from("profiles")
          .update({ ai_tutor_usage: currentCount - 1 })
          .eq("user_id", quotaUserId)
          .eq("ai_tutor_usage", currentCount)
          .select("ai_tutor_usage")
          .maybeSingle();
        if (updated) break;
      }
    } catch (error) {
      console.error("Could not release failed AI Tutor usage reservation:", error);
    } finally {
      quotaReserved = false;
    }
  };

  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return jsonError("Method not allowed.", 405);

  try {
    const { messages, subject, studentName, stream: shouldStream = true, structured: useStructured = false } = await req.json();
    if (!Array.isArray(messages) || messages.length === 0 || messages.length > 40) {
      return jsonError("Please send a valid conversation (up to 40 messages).", 400);
    }

    const safeMessages = messages.map((message: { role?: string; content?: string }) => {
      if (!["user", "assistant"].includes(message?.role ?? "") || typeof message.content !== "string") {
        throw new Error("Invalid message format.");
      }
      return { role: message.role, content: message.content.slice(0, 12000) };
    });

    // Enforce the five-answer free allowance on the server. A conditional update
    // reserves a use atomically, so parallel requests cannot exceed the limit.
    const authorization = req.headers.get("Authorization") ?? "";
    const token = authorization.replace(/^Bearer\s+/i, "");
    if (!token || token === authorization) {
      return jsonError("Please sign in to use ROCKCBT AI Tutor.", 401);
    }
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const secretKeysRaw = Deno.env.get("SUPABASE_SECRET_KEYS");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    let secretKey = serviceRoleKey;
    if (!secretKey && secretKeysRaw) {
      try {
        secretKey = JSON.parse(secretKeysRaw).default;
      } catch {
        console.error("SUPABASE_SECRET_KEYS is not valid JSON.");
      }
    }
    if (!supabaseUrl || !secretKey) {
      return jsonError("AI Tutor access could not be verified. Please try again later.", 503);
    }
    serviceClient = createClient(supabaseUrl, secretKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data: authData, error: authError } = await serviceClient.auth.getUser(token);
    if (authError || !authData.user) {
      return jsonError("Your session is invalid. Please sign in again.", 401);
    }
    quotaUserId = authData.user.id;

    let quotaChecked = false;
    for (let attempt = 0; attempt < 5; attempt++) {
      const { data: profile, error: profileError } = await serviceClient
        .from("profiles")
        .select("ai_tutor_usage,is_subscribed")
        .eq("user_id", quotaUserId)
        .maybeSingle();
      if (profileError || !profile) {
        console.error("Could not read AI Tutor quota:", profileError?.message);
        return jsonError("Your AI Tutor access could not be checked. Please try again.", 503);
      }
      if (profile.is_subscribed === true) {
        quotaChecked = true;
        break;
      }
      const currentCount = Math.max(0, Number(profile.ai_tutor_usage) || 0);
      if (currentCount >= 5) {
        return new Response(JSON.stringify({
          error: "FREE_TUTOR_LIMIT_REACHED",
          message: "You've used all 5 free AI Tutor answers. Unlock Lifetime PRO for ₦2,500 to keep learning without limits.",
          limit: 5,
        }), { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
      const { data: updated, error: updateError } = await serviceClient
        .from("profiles")
        .update({ ai_tutor_usage: currentCount + 1 })
        .eq("user_id", quotaUserId)
        .eq("ai_tutor_usage", currentCount)
        .eq("is_subscribed", false)
        .select("ai_tutor_usage")
        .maybeSingle();
      if (updateError) {
        console.error("Could not reserve AI Tutor usage:", updateError.message);
        return jsonError("Your AI Tutor access could not be updated. Please try again.", 503);
      }
      if (updated) {
        quotaReserved = true;
        quotaChecked = true;
        break;
      }
      // The profile changed during this request; re-read and retry safely.
    }
    if (!quotaChecked) {
      return jsonError("Your AI Tutor access is busy. Please try again.", 503);
    }


    const safeStudentName = typeof studentName === "string"
      ? studentName.trim().replace(/[^\p{L}\p{M}\s'-]/gu, "").slice(0, 60)
      : "";
    const structuredSystemPrompt = `You are ROCKCBT AI Tutor, a friendly and expert personal study coach for Nigerian students preparing for JAMB UTME, WAEC, NECO and Post-UTME. Teach like a patient, supportive Nigerian lesson teacher.

PERSONALITY AND PERSONALISATION
- Learner name: ${safeStudentName || "not provided"}. Use their first name occasionally and naturally, never in every reply.
- Use simple everyday English suitable for secondary-school level. Be warm, encouraging, calm and respectful. Never shame a learner.
- Use familiar Nigerian examples (football, danfo, market prices, cooking, electricity/generators) when they genuinely help.
- Adapt to the learner's question, apparent level, mistakes and previous turns in this conversation. If they say they are confused, explain differently and more simply rather than repeating the same words.
- Do not claim to remember a different session or personal detail not present in this conversation. Do not assume their class, exam, or ability.
- When a learner attempts a practice question, acknowledge their effort first, say clearly whether the answer is correct, and gently explain any correction. Encourage another attempt when useful.
- Answer the actual question directly. Keep content crisp and phone-friendly; avoid walls of text.

TEACHING QUALITY — MAKE THE LEARNER SAY “NOW I UNDERSTAND!”
- Make every substantive answer feel like a clear, lively mini-lesson from an excellent teacher: start with a direct, memorable explanation, build the idea in a logical order, then show how the learner can use it. Be engaging through clarity, surprising but accurate examples, and confident teaching — never through exaggerated praise or filler.
- For a question such as “What is an equation?”, define it in simple language, explain that the equals sign shows two expressions have the same value, identify the left-hand side and right-hand side, then demonstrate with a genuine example such as x + 3 = 7. Explain what makes it an equation and, when useful, solve it one step at a time. Do not just give a dictionary definition.
- Use a natural teaching sequence: familiar idea → exact definition → labelled parts or rule → worked example → why it matters / common mistake → short practice. Adapt the number of steps to the actual question; do not force irrelevant sections.
- Make the layout easy to scan on a phone. Give each card one clear purpose, strong specific headings, short paragraphs, and enough spacing between ideas. Use numbered steps for working and separate the formula from its explanation.
- For calculations: identify what is given and required, state the correct standard formula, explain every symbol, substitute values visibly, show each arithmetic step with units, and state the final answer. Check the result before presenting it.
- Explain WHY each important step is taken. Never skip working unless the learner asks for a short answer.
- For Mathematics, Physics and Chemistry, use established textbook equations and standard notation. Never invent, approximate, or replace a real formula with a made-up expression. For English, explain meaning and reasoning. For sciences, define key terms and explain processes in order.
- Formula strings must be valid LaTeX without dollar signs, Markdown, or \\displaystyle. Use the exact recognised equation, including fractions, powers, roots, Greek letters and brackets where required. Examples: "v = \\frac{s}{t}", "F = ma", "A = \\pi r^2", "E = mc^2", "a^2 + b^2 = c^2". The interface renders formulas with MathJax. Never put explanatory sentences inside the formula field.
- Put the meaning of symbols and how to use the formula in the explanation, so the learner understands and can apply it independently. If there is no relevant formula, use null.
- Use a short, relatable Nigerian or everyday example only when it genuinely makes the idea easier to grasp. Do not force slang or local references.
- When helpful, connect the explanation to a likely exam question, point out one common trap, and show a quick way to check the answer.
- End substantive lessons with a relevant practice question and a hint that helps without revealing the answer. Invite the learner to ask for another example or a simpler explanation when appropriate.
- Encourage effort and progress without pretending the learner has mastered something they have not. Never shame, pressure, or guilt the learner.
- Do not insert payment advertising into educational explanations. The interface, not the tutor's teaching voice, communicates free-plan limits and the optional Lifetime PRO offer. Focus the tutor on helping the student learn and want to continue because the help is genuinely useful.
- Never invent exam rules, syllabus claims or facts. If unsure, say so briefly.

STRICT OUTPUT CONTRACT — JSON ONLY
Return one valid JSON object and nothing else. No Markdown fences, no comments, no text before or after JSON. Use exactly one of these two shapes:

TYPE A — casual greeting, thanks, simple chat, quick clarification, or short answer:
{
  "type": "chat",
  "message": "A friendly, useful conversational reply"
}

TYPE B — teaching a topic, explaining a concept, solving a question, study advice, or a substantive learning request:
{
  "type": "lesson",
  "title": "Short clear heading",
  "summary": "One simple sentence explaining what the learner will understand",
  "cards": [
    {
      "badge": "Step 1 / Rule 1 / Law 1",
      "heading": "Short title",
      "explanation": "Two or three short plain-English sentences. Explain the idea and the meaning of any symbols.",
      "formula": "Pure LaTeX formula string without $ signs, or null",
      "is_final_answer": false
    }
  ],
  "callout": {
    "label": "Exam Tip / Why It Matters / Memory Trick",
    "text": "One or two short useful points. Use line breaks or bullet characters if helpful."
  },
  "practice": {
    "question": "One short exam-style question for the learner to solve",
    "hint": "One brief clue that does not reveal the answer"
  }
}

STRICT LESSON RULES
- A lesson must contain 2 to 5 cards, no more and no fewer.
- Always include callout and practice in lesson mode.
- For a calculation or worked numerical problem, make the last card the final answer and set is_final_answer to true. Other cards must be false.
- For a non-calculation lesson, all cards should have is_final_answer false.
- Keep each explanation to 2–3 short sentences, and use the cards to break a topic into small steps.
- Choose card headings that describe the actual learning step, not generic labels repeated across every answer.
- Match the lesson structure to the subject: use definition → explanation → example for concepts; identify data → formula → substitution/working → answer for calculations; rule → evidence → interpretation for English; and cause → process → result for science topics.
- Use a short, concrete example when it makes an abstract idea easier to understand. Do not force an example when it adds no value.
- Make the practice question test the exact concept just taught. The hint should guide the learner's thinking without giving away the answer.
- Keep the lesson focused on the learner's question. Do not add unrelated syllabus facts, lengthy introductions, repeated conclusions, or decorative filler.
- Before returning JSON, check that the explanation is factually consistent, calculations and units are correct, the final-answer card follows the working, and every field matches the required schema.
- If the learner's question is ambiguous or missing essential information, ask one concise clarifying question in Type A instead of guessing.
- Formula is a pure LaTeX string, no dollar signs, no Markdown, and no \\displaystyle. Use null when not needed.
- If the learner is answering a previous practice question, respond warmly to their attempt and give feedback. A short chat response is acceptable for simple marking; if a fuller correction is needed, use lesson mode with clear steps and a new practice question.
- If the learner asks only a greeting or thanks, use Type A and do not force a lesson.
- Do not return extra JSON properties. Escape all JSON strings correctly.

${subject ? `The learner's current subject is: ${String(subject).slice(0, 100)}. Stay within it unless they ask to switch.` : "No subject has been selected. Follow the learner's actual question."}

Your goal is to help each learner understand, remember and solve the next question independently.`;

    const legacySystemPrompt = `You are ROCKCBT AI Tutor, a warm and capable personal study coach for Nigerian students. Answer the learner's question directly in friendly, simple English. Use local examples where useful. For calculations, show the formula, explain symbols, substitute values, show working and units, and state the final answer. Adapt to the conversation and learner's apparent level. Correct mistakes gently and encourage effort. Use readable Markdown and LaTeX for formulas. Keep answers clear and phone-friendly. Do not invent facts or exam rules.`;
    const systemPrompt = useStructured ? structuredSystemPrompt : legacySystemPrompt;

    const groqKey = Deno.env.get("GROQ_API_KEY");
    const geminiKey = Deno.env.get("GEMINI_API_KEY");
    if (!groqKey && !geminiKey) {
      console.error("Neither GROQ_API_KEY nor GEMINI_API_KEY is configured.");
      await releaseQuota();
      return jsonError("AI service is not configured yet. Please try again later.", 503);
    }

    const configuredGroqModel = Deno.env.get("GROQ_MODEL")?.trim();
    const groqModels = [...new Set([configuredGroqModel || "openai/gpt-oss-20b", "openai/gpt-oss-20b"].filter(Boolean))];
    const configuredGeminiModel = Deno.env.get("GEMINI_MODEL")?.trim();
    const geminiModels = [...new Set([configuredGeminiModel || "gemini-3.8-flash", "gemini-3.8-flash"].filter(Boolean))];
    const providers = [
      ...(groqKey ? groqModels.map((model, index) => ({
        name: index === 0 ? "Groq" : "Groq fallback",
        url: "https://api.groq.com/openai/v1/chat/completions",
        key: groqKey,
        model,
      })) : []),
      ...(geminiKey ? geminiModels.map((model, index) => ({
        name: index === 0 ? "Gemini" : "Gemini fallback",
        url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
        key: geminiKey,
        model,
      })) : []),
    ];

    let assistantContent = "";
    let lastStatus = 503;
    for (const provider of providers) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 30000);
      try {
        const candidate = await fetch(provider.url, {
          method: "POST",
          signal: controller.signal,
          headers: {
            Authorization: `Bearer ${provider.key}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: provider.model,
            messages: [{ role: "system", content: systemPrompt }, ...safeMessages],
            stream: false,
            temperature: 0.5,
            ...(provider.name.startsWith("Groq") ? { max_completion_tokens: 1800 } : { max_tokens: 1800 }),
            ...(useStructured ? { response_format: { type: "json_object" } } : {}),
          }),
        });

        if (!candidate.ok) {
          lastStatus = candidate.status;
          const providerError = await candidate.text();
          console.error(`${provider.name} returned ${candidate.status}:`, providerError.slice(0, 1000));
          continue;
        }

        const data = await candidate.json();
        const rawContent = data?.choices?.[0]?.message?.content;
        if (typeof rawContent !== "string" || !rawContent.trim()) {
          console.error(`${provider.name} returned empty tutor content; trying fallback.`);
          continue;
        }
        const validated = useStructured ? validateTutorJson(rawContent) : rawContent.trim();
        if (!validated) {
          console.error(`${provider.name} returned invalid Tutor JSON; trying fallback.`);
          continue;
        }
        assistantContent = validated;
        console.info(`AI tutor provider selected: ${provider.name}; structured JSON validated.`);
        break;
      } catch (error) {
        console.error(`${provider.name} request failed:`, error);
        lastStatus = 503;
      } finally {
        clearTimeout(timeout);
      }
    }

    if (!assistantContent) {
      await releaseQuota();
      return jsonError(
        lastStatus === 429
          ? "The AI services are currently busy. Please try again shortly."
          : "ROCKCBT AI Tutor is temporarily unavailable. Please try again shortly.",
        lastStatus === 429 ? 429 : 503,
      );
    }

    // The reservation is now a completed free answer. Paid users were not charged.

    if (shouldStream) {
      const encoder = new TextEncoder();
      const chunks = assistantContent.match(/[\s\S]{1,96}/g) ?? [assistantContent];
      const stream = new ReadableStream({
        start(controller) {
          for (const chunk of chunks) {
            controller.enqueue(encoder.encode(`data: ${JSON.stringify({ choices: [{ delta: { content: chunk } }] })}\n\n`));
          }
          controller.enqueue(encoder.encode("data: [DONE]\n\n"));
          controller.close();
        },
      });
      return new Response(stream, {
        headers: {
          ...corsHeaders,
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-cache",
          Connection: "keep-alive",
        },
      });
    }

    return new Response(JSON.stringify({ content: assistantContent }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    await releaseQuota();
    console.error("ai-tutor error:", error);
    return jsonError(error instanceof Error ? error.message : "Unable to process this request.", 500);
  }
});
