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
const getJwtSessionId = (jwt: string): string | null => {
  try {
    const payload = jwt.split(".")[1];
    if (!payload) return null;
    const base64 = payload.replace(/-/g, "+").replace(/_/g, "/");
    const decoded = JSON.parse(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, "=")));
    return isUuid(decoded?.session_id) ? decoded.session_id : null;
  } catch {
    return null;
  }
};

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
    const actorSessionId = getJwtSessionId(token);
    if (!actorSessionId) {
      return json({ error: "Your administrator session is invalid. Please sign in again." }, 401);
    }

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

    // Confirm the administrator session is still live before any external
    // Paystack change. The final anonymization RPC repeats this check and locks
    // the session row to protect against sign-out races.
    const { data: sessionIsActive, error: sessionCheckError } = await serviceClient.rpc(
      "admin_assert_anonymization_session",
      { _actor_user_id: actorId, _actor_session_id: actorSessionId },
    );
    if (sessionCheckError || sessionIsActive !== true) {
      return json({ error: "Your administrator session is no longer active. No payout destination or student data was changed." }, 401);
    }

    // Remove Paystack beneficiary records before clearing their local recipient
    // codes. If a provider deletion fails, do not proceed with Auth removal.
    const { data: bankRows, error: bankLookupError } = await serviceClient
      .from("referral_bank_accounts")
      .select("paystack_recipient_code")
      .eq("user_id", targetId);
    if (bankLookupError) {
      console.error("Could not inspect saved payout destinations:", bankLookupError.message);
      return json({ error: "Saved bank destinations could not be checked. No account data was changed." }, 503);
    }

    const recipientCodes = [...new Set((bankRows || [])
      .map((row) => String(row.paystack_recipient_code || ""))
      .filter((code) => code.startsWith("RCP_")))];
    const paystackSecret = Deno.env.get("PAYSTACK_SECRET_KEY");
    if (recipientCodes.length > 0 && !paystackSecret) {
      return json({ error: "Paystack recipient removal is not configured. No account data was changed." }, 503);
    }

    for (const recipientCode of recipientCodes) {
      const response = await fetch(
        `https://api.paystack.co/transferrecipient/${encodeURIComponent(recipientCode)}`,
        { method: "DELETE", headers: { Authorization: `Bearer ${paystackSecret}` } },
      );
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || payload?.status !== true) {
        // A previous attempt may already have deactivated this recipient before
        // failing on another one. Confirm its current state before failing retry.
        const verifyResponse = await fetch(
          `https://api.paystack.co/transferrecipient/${encodeURIComponent(recipientCode)}`,
          { method: "GET", headers: { Authorization: `Bearer ${paystackSecret}` } },
        );
        const verifyPayload = await verifyResponse.json().catch(() => ({}));
        if (!verifyResponse.ok || verifyPayload?.status !== true || verifyPayload?.data?.active !== false) {
          console.error("Paystack recipient removal could not be confirmed:", recipientCode, response.status);
          return json({
            error: "A saved Paystack bank recipient could not be confirmed inactive. No ROCKCBT account data was changed; retry after checking Paystack.",
          }, 502);
        }
      }
    }

    const { data: result, error: anonymizeError } = await serviceClient.rpc(
      "admin_anonymize_student_with_session",
      {
        _target_user_id: targetId,
        _actor_user_id: actorId,
        _actor_session_id: actorSessionId,
      },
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
      paystack_recipients_deactivated: recipientCodes.length,
      retained: ["exam statistics", "payments and refunds", "referral ledger", "audit history"],
    });
  } catch (error) {
    console.error("Unexpected student anonymization error:", error);
    return json({ error: "Student account removal could not be completed." }, 500);
  }
});
