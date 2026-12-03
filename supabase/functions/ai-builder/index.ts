import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const respond = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { ...corsHeaders, "Content-Type": "application/json" },
});

type GeneratedQuestion = {
  passage: string;
  question_text: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  correct_answer: string;
};

Deno.serve(async (req: Request) => {
  let serviceClient: ReturnType<typeof createClient> | null = null;
  let userId: string | null = null;
  let reserved = false;

  const releaseUsage = async () => {
    if (!reserved || !serviceClient || !userId) return;
    try {
      for (let attempt = 0; attempt < 5; attempt++) {
        const { data: profile } = await serviceClient.from("profiles")
          .select("ai_builder_usage").eq("user_id", userId).maybeSingle();
        if (!profile) break;
        const current = Math.max(0, Number(profile.ai_builder_usage) || 0);
        if (current === 0) break;
        const { data: updated } = await serviceClient.from("profiles")
          .update({ ai_builder_usage: current - 1 })
          .eq("user_id", userId).eq("ai_builder_usage", current)
          .select("ai_builder_usage").maybeSingle();
        if (updated) break;
      }
    } catch (error) {
      console.error("Could not release AI Builder usage:", error);
    } finally {
      reserved = false;
    }
  };

  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return respond({ error: "Method not allowed." }, 405);

  try {
    const authorization = req.headers.get("Authorization") ?? "";
    const token = authorization.replace(/^Bearer\s+/i, "");
    if (!token || token === authorization) return respond({ error: "Please sign in first." }, 401);

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const secretKeysRaw = Deno.env.get("SUPABASE_SECRET_KEYS");
    let secretKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!secretKey && secretKeysRaw) {
      try { secretKey = JSON.parse(secretKeysRaw).default; } catch { /* handled below */ }
    }
    if (!supabaseUrl || !secretKey) return respond({ error: "AI Builder access is not configured." }, 503);

    serviceClient = createClient(supabaseUrl, secretKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data: authData, error: authError } = await serviceClient.auth.getUser(token);
    if (authError || !authData.user) return respond({ error: "Your session is invalid. Please sign in again." }, 401);
    userId = authData.user.id;

    const body = await req.json().catch(() => ({}));
    const topic = typeof body?.topic === "string" ? body.topic.trim().slice(0, 300) : "";
    const count = Number(body?.count);
    if (!topic || !Number.isInteger(count) || count < 5 || count > 50) {
      return respond({ error: "Enter a topic and choose 5–50 questions." }, 400);
    }

    let accessChecked = false;
    for (let attempt = 0; attempt < 5; attempt++) {
      const { data: profile, error } = await serviceClient.from("profiles")
        .select("ai_builder_usage,is_subscribed").eq("user_id", userId).maybeSingle();
      if (error || !profile) return respond({ error: "Your AI Builder access could not be checked." }, 503);
      if (profile.is_subscribed === true) {
        accessChecked = true;
        break;
      }
      const current = Math.max(0, Number(profile.ai_builder_usage) || 0);
      if (current >= 2) {
        return respond({
          error: "AI_BUILDER_LIMIT_REACHED",
          message: "You've used your 2 free AI Quiz Builder generations. Unlock Lifetime PRO to create more quizzes.",
        }, 403);
      }
      const { data: updated, error: updateError } = await serviceClient.from("profiles")
        .update({ ai_builder_usage: current + 1 })
        .eq("user_id", userId).eq("ai_builder_usage", current).eq("is_subscribed", false)
        .select("ai_builder_usage").maybeSingle();
      if (updateError) return respond({ error: "Your AI Builder allowance could not be updated." }, 503);
      if (updated) {
        reserved = true;
        accessChecked = true;
        break;
      }
    }
    if (!accessChecked) return respond({ error: "AI Builder access is busy. Please try again." }, 503);

    const prompt = `Generate exactly ${count} multiple choice questions about "${topic}" for a JAMB-style exam. Where appropriate, group related English comprehension questions around a shared reading passage and include that passage in a "passage" field; otherwise set passage to an empty string. Return ONLY a valid JSON array (no markdown, no code blocks) where each object has: passage, question_text, option_a, option_b, option_c, option_d, correct_answer (A/B/C/D). Ensure questions are diverse and well-structured.`;
    const groqKey = Deno.env.get("GROQ_API_KEY");
    const geminiKey = Deno.env.get("GEMINI_API_KEY");
    if (!groqKey && !geminiKey) {
      await releaseUsage();
      return respond({ error: "AI question generation is not configured yet." }, 503);
    }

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

    let questions: GeneratedQuestion[] | null = null;
    for (const provider of providers) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 30000);
      try {
        const response = await fetch(provider.url, {
          method: "POST",
          signal: controller.signal,
          headers: { Authorization: `Bearer ${provider.key}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            model: provider.model,
            messages: [
              { role: "system", content: "You are an expert Nigerian secondary-school teacher and assessment writer. Return only a valid JSON array." },
              { role: "user", content: prompt },
            ],
            temperature: 0.5,
          }),
        });
        if (!response.ok) {
          console.error(`${provider.name} AI Builder error:`, response.status, (await response.text()).slice(0, 500));
          continue;
        }
        const result = await response.json();
        const raw = result?.choices?.[0]?.message?.content;
        if (typeof raw !== "string") continue;
        const arrayText = raw.match(/\[[\s\S]*\]/)?.[0];
        if (!arrayText) continue;
        const parsed: unknown = JSON.parse(arrayText);
        if (!Array.isArray(parsed) || parsed.length !== count) continue;
        const normalized = parsed.map((item: Record<string, unknown>) => ({
          passage: typeof item.passage === "string" ? item.passage : "",
          question_text: typeof item.question_text === "string" ? item.question_text.trim() : "",
          option_a: typeof item.option_a === "string" ? item.option_a.trim() : "",
          option_b: typeof item.option_b === "string" ? item.option_b.trim() : "",
          option_c: typeof item.option_c === "string" ? item.option_c.trim() : "",
          option_d: typeof item.option_d === "string" ? item.option_d.trim() : "",
          correct_answer: typeof item.correct_answer === "string" ? item.correct_answer.trim().toUpperCase() : "",
        }));
        if (normalized.some((q: GeneratedQuestion) =>
          !q.question_text || !q.option_a || !q.option_b || !q.option_c || !q.option_d ||
          !["A", "B", "C", "D"].includes(q.correct_answer)
        )) continue;
        questions = normalized;
        break;
      } catch (error) {
        console.error(`${provider.name} AI Builder request failed:`, error);
      } finally {
        clearTimeout(timeout);
      }
    }

    if (!questions) {
      await releaseUsage();
      return respond({ error: "AI question generation failed. Please try again." }, 503);
    }
    return respond({ content: JSON.stringify(questions) });
  } catch (error) {
    await releaseUsage();
    console.error("ai-builder error:", error);
    return respond({ error: error instanceof Error ? error.message : "Unable to generate questions." }, 500);
  }
});
