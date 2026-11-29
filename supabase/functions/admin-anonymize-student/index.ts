import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { ...cors, "Content-Type": "application/json" },
});
const isUuid = (value: unknown): value is string =>
  typeof value === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !anonKey || !serviceKey) {
      return json({ error: "Student account removal is not configured." }, 503);
    }

    const authorization = req.headers.get("Authorization") || "";
    const token = authorization.replace(/^Bearer\s+/i, "");
    if (!token || token === authorization) return json({ error: "Please sign in first." }, 401);

    const authClient = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: authData, error: authError } = await authClient.auth.getUser(token);
    if (authError || !authData.user) {
      return json({ error: "Your session has expired. Please sign in again." }, 401);
    }
    const actorId = authData.user.id;

    const body = await req.json().catch(() => ({}));
    const targetId = body?.target_user_id;
    const confirmation = body?.confirmation;
    if (!isUuid(targetId)) return json({ error: "Select a valid student account." }, 400);
    if (targetId === actorId) return json({ error: "You cannot remove your own administrator account." }, 403);
    if (confirmation !== "ANONYMIZE") {
      return json({ error: "Explicit account-removal confirmation is required." }, 400);
    }

    const serviceClient = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: roles, error: roleError } = await serviceClient
      .from("user_roles")
      .select("role")
      .eq("user_id", actorId);
    if (roleError) {
      console.error("Could not verify administrator role:", roleError.message);
      return json({ error: "Administrator access could not be verified." }, 503);
    }
    if (!(roles || []).some((row) => row.role === "admin")) {
      return json({ error: "Administrator access required." }, 403);
    }

    const { data: result, error: anonymizeError } = await serviceClient.rpc(
      "admin_anonymize_student",
      { _target_user_id: targetId, _actor_user_id: actorId },
    );
    if (anonymizeError || result?.success !== true) {
      console.error("Student anonymization failed:", anonymizeError?.message || "RPC did not confirm success");
      return json({ error: "Student details could not be safely anonymized. The login account was not removed." }, 500);
    }

    // Soft deletion is deliberately last: it disables Auth while retaining the
    // hashed identifier needed by the preserved financial and audit records.
    const { error: deleteError } = await serviceClient.auth.admin.deleteUser(targetId, true);
    if (deleteError) {
      console.error("Auth soft deletion failed after anonymization:", deleteError.message);
      return json({
        success: false,
        partially_completed: true,
        anonymized: true,
        login_disabled: false,
        error: "Personal details were anonymized, but Auth could not disable the login. Retry this operation or investigate the Auth error.",
      }, 502);
    }

    return json({
      success: true,
      anonymized: true,
      login_disabled: true,
      retained: ["exam statistics", "payments and refunds", "referral ledger", "audit history"],
    });
  } catch (error) {
    console.error("Unexpected student anonymization error:", error);
    return json({ error: "Student account removal could not be completed." }, 500);
  }
});
