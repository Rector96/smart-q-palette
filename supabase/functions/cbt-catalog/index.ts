import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const SUPPORTED_SUBJECTS = [
  { subject: "accounting", name: "Financial Accounting" },
  { subject: "agricultural_science", name: "Agricultural Science" },
  { subject: "arabic", name: "Arabic Studies" },
  { subject: "biology", name: "Biology" },
  { subject: "chemistry", name: "Chemistry" },
  { subject: "civic_education", name: "Civic Education" },
  { subject: "commerce", name: "Commerce" },
  { subject: "computer", name: "Computer Studies" },
  { subject: "crs", name: "Christian Religious Studies" },
  { subject: "current_affairs", name: "Current Affairs" },
  { subject: "economics", name: "Economics" },
  { subject: "english", name: "English Language" },
  { subject: "literature", name: "Literature in English" },
  { subject: "fine_art", name: "Fine Art" },
  { subject: "general_science", name: "General Science" },
  { subject: "geography", name: "Geography" },
  { subject: "government", name: "Government" },
  { subject: "hausa", name: "Hausa" },
  { subject: "history", name: "History" },
  { subject: "home_economics", name: "Home Economics" },
  { subject: "igbo", name: "Igbo" },
  { subject: "insurance", name: "Insurance" },
  { subject: "irs", name: "Islamic Religious Studies" },
  { subject: "mathematics", name: "Mathematics" },
  { subject: "music", name: "Music" },
  { subject: "physics", name: "Physics" },
  { subject: "yoruba", name: "Yoruba" },
];

function respond(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function subjectKey(value: string) {
  const key = value.toLowerCase().replace(/[^a-z0-9]/g, "");
  const aliases: Record<string, string> = {
    financialaccounting: "accounting",
    agriculturalscience: "agriculture",
    agric: "agriculture",
    arabicstudies: "arabic",
    computerscience: "computer",
    computerstudies: "computer",
    christianreligiousstudies: "crs",
    christianreligiousknowledge: "crs",
    crk: "crs",
    englishlanguage: "english",
    literatureinenglish: "literature",
    islamicreligiousstudies: "irs",
    islamicreligiousknowledge: "irs",
    irk: "irs",
  };
  return aliases[key] ?? key;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return respond({ error: "Method not allowed" }, 405);

  try {
    const authHeader = req.headers.get("Authorization");
    const token = authHeader?.replace(/^Bearer\\s+/i, "");
    if (!token || token === authHeader) return respond({ error: "Sign in to continue." }, 401);

    const url = Deno.env.get("SUPABASE_URL");
    const secretKeysRaw = Deno.env.get("SUPABASE_SECRET_KEYS");
    if (!url || !secretKeysRaw) return respond({ error: "Server configuration is incomplete." }, 500);
    const secretKey = JSON.parse(secretKeysRaw).default;
    if (!secretKey) return respond({ error: "Server secret key is unavailable." }, 500);

    const admin = createClient(url, secretKey, { auth: { autoRefreshToken: false, persistSession: false } });
    const { data: authData, error: authError } = await admin.auth.getUser(token);
    if (authError || !authData.user) return respond({ error: "Your session is invalid. Please sign in again." }, 401);

    let requestMode = "";
    try {
      const body = await req.json();
      if (body && typeof body === "object" && typeof body.mode === "string") {
        requestMode = body.mode;
      }
    } catch {
      // Older clients may send an empty body.
    }

    const { data, error } = await admin.from("questions")
      .select("examination,year,subject")
      .eq("is_published", true)
      .not("examination", "is", null)
      .not("year", "is", null)
      .order("examination")
      .order("year")
      .order("subject")
      .limit(10000);

    if (error) return respond({ error: "Could not load available examinations." }, 500);

    // Revision is intentionally restricted to questions already in the bank;
    // never create new AI questions for a spaced-repetition review session.
    if (requestMode === "revision") {
      const revisionRows = new Map<string, { examination: string; year: number; subject: string; name: string }>();
      for (const row of data ?? []) {
        if (!row.examination || !row.year || !row.subject) continue;
        const match = SUPPORTED_SUBJECTS.find((item) =>
          subjectKey(item.subject) === subjectKey(String(row.subject)) ||
          subjectKey(item.name) === subjectKey(String(row.subject))
        );
        const subject = match?.subject ?? String(row.subject).toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
        const name = match?.name ?? String(row.subject);
        const key = `${row.examination}:${row.year}:${subject}`;
        revisionRows.set(key, { examination: row.examination, year: Number(row.year), subject, name });
      }
      return respond({ catalog: [...revisionRows.values()], questionSourceMode: "existing_bank_only" });
    }

    // Show the supported AI-practice catalogue even when the local question
    // bank is empty for a year/subject. Keep any legacy years already present.
    const years = new Set<number>();
    for (let year = 1999; year <= 2025; year++) years.add(year);
    for (const row of data ?? []) {
      const year = Number(row.year);
      if (Number.isInteger(year) && year >= 1900 && year <= new Date().getFullYear()) years.add(year);
    }

    const subjects = [...SUPPORTED_SUBJECTS];
    for (const row of data ?? []) {
      if (!row.subject || !String(row.subject).trim()) continue;
      const key = subjectKey(String(row.subject));
      const match = subjects.find((item) =>
        subjectKey(item.subject) === key || subjectKey(item.name) === key
      );
      if (!match) {
        const value = String(row.subject).trim();
        const slug = value.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
        if (slug) subjects.push({ subject: slug, name: value });
      }
    }

    const catalog = ["JAMB", "WAEC", "NECO"].flatMap((examination) =>
      [...years].sort((a, b) => b - a).flatMap((year) =>
        subjects.map((subject) => ({
          examination,
          year,
          subject: subject.subject,
          name: subject.name,
        }))
      )
    );

    return respond({ catalog, questionSourceMode: "local_with_ai_fallback" });
  } catch (error) {
    console.error("cbt-catalog failed", error);
    return respond({ error: "Unable to load examinations right now." }, 500);
  }
});
