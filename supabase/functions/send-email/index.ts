import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient, type SupabaseClient, type User } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const BRAND = {
  name: "ROCKCBT",
  url: "https://rockcbt.com",
  email: "rockwavedigital@gmail.com",
  color: "#7521e8",
  logo: "https://rockcbt.com/logo.png",
};

function emailTemplate(title: string, body: string, buttonText: string, buttonUrl: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0">
<title>${title}</title></head>
<body style="margin:0;padding:0;background:#f4f6f8;font-family:'Segoe UI',Arial,sans-serif;">
<table width="100%" cellpadding="0" cellspacing="0" style="background:#f4f6f8;padding:40px 0;">
<tr><td align="center">
<table width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 4px 20px rgba(0,0,0,0.08);">
<tr><td style="background:linear-gradient(135deg,${BRAND.color},#6366f1);padding:28px 24px;text-align:center;">
<img src="${BRAND.logo}" alt="${BRAND.name}" width="60" height="60" style="display:block;margin:0 auto 10px;border-radius:12px;" />
<h1 style="color:#ffffff;font-size:20px;font-weight:700;margin:0;">${BRAND.name}</h1>
</td></tr>
<tr><td style="padding:32px 24px;">
<h2 style="color:#1a1a2e;font-size:18px;font-weight:700;margin:0 0 16px;">${title}</h2>
${body}
<table width="100%" cellpadding="0" cellspacing="0" style="margin:24px 0;">
<tr><td align="center">
<a href="${buttonUrl}" style="display:inline-block;background:${BRAND.color};color:#ffffff;text-decoration:none;padding:14px 32px;border-radius:12px;font-weight:600;font-size:14px;">${buttonText}</a>
</td></tr></table>
</td></tr>
<tr><td style="padding:20px 24px;border-top:1px solid #eee;text-align:center;">
<p style="color:#888;font-size:11px;margin:0 0 4px;">${BRAND.name} · <a href="${BRAND.url}" style="color:${BRAND.color};text-decoration:none;">${BRAND.url}</a></p>
<p style="color:#888;font-size:11px;margin:0;">Support: ${BRAND.email}</p>
</td></tr>
</table></td></tr></table></body></html>`;
}

const TEMPLATES: Record<string, (name: string) => { subject: string; html: string }> = {
  welcome: (name: string) => ({
    subject: "Welcome to ROCKCBT 🎓 — Your Exam Success Journey Starts Here!",
    html: emailTemplate(
      `Welcome, ${name}! 🎉`,
      `<p style="color:#4b5563;font-size:15px;line-height:1.8;margin:0 0 16px;">We're excited to have you join ROCKCBT. You've taken an important step towards building confidence and preparing for your examinations.</p>
<p style="color:#24113f;font-size:14px;font-weight:700;margin:20px 0 8px;">Here's what you can do on ROCKCBT:</p>
<ul style="color:#4b5563;font-size:14px;line-height:2;padding-left:22px;margin:0;">
<li>Practise JAMB, WAEC and NECO questions across different subjects.</li>
<li>Take timed CBT practice examinations.</li>
<li>Review your results and track your progress.</li>
<li>Get study support from the AI Tutor.</li>
</ul>
<p style="color:#4b5563;font-size:14px;line-height:1.8;margin:18px 0 0;">Choose an examination, select a subject and start practising. Keep showing up, learn from every attempt and celebrate your progress.</p>
<p style="color:#24113f;font-size:14px;font-weight:700;margin:18px 0 0;">Prepare. Practice. Achieve.</p>`,
      "Start Practising",
      `${BRAND.url}/dashboard`
    ),
  }),
  first_cbt: (name: string) => ({
    subject: "Great Job on Your First CBT Test! 🏆",
    html: emailTemplate(
      `Well done, ${name}!`,
      `<p style="color:#555;font-size:14px;line-height:1.7;">You've just completed your first CBT practice exam — that's a huge step! 🎯</p>
<p style="color:#555;font-size:14px;line-height:1.7;">Keep practicing daily and watch your scores improve.</p>`,
      "Take Another Test",
      `${BRAND.url}/dashboard`
    ),
  }),
  trial_expired: (name: string) => ({
    subject: "Your Free Trial Has Ended – Unlock Full Access 🔓",
    html: emailTemplate(
      `${name}, your free trial has ended`,
      `<p style="color:#555;font-size:14px;line-height:1.7;">Upgrade to Premium to unlock:</p>
<ul style="color:#555;font-size:14px;line-height:1.9;">
<li>✅ Unlimited CBT simulations</li>
<li>✅ All subjects and 25,000+ questions</li>
<li>✅ Full performance tracking</li>
<li>✅ 24/7 AI Tutor access</li>
</ul>`,
      "Subscribe Now",
      `${BRAND.url}/dashboard`
    ),
  }),
  subscription_success: (name: string) => ({
    subject: "Subscription Successful – Welcome to Premium! 🎉",
    html: emailTemplate(
      `Congratulations, ${name}!`,
      `<p style="color:#555;font-size:14px;line-height:1.7;">Your premium subscription has been activated. You now have full access to everything!</p>`,
      "Start Practicing",
      `${BRAND.url}/dashboard`
    ),
  }),
};

// Fetch ALL users with pagination
async function getAllUsers(supabase: SupabaseClient): Promise<User[]> {
  const allUsers: User[] = [];
  let page = 1;
  const perPage = 1000;
  while (true) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage });
    if (error) throw new Error("Failed to fetch users: " + error.message);
    if (!data.users || data.users.length === 0) break;
    allUsers.push(...data.users);
    if (data.users.length < perPage) break;
    page++;
  }
  return allUsers;
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");
    if (!RESEND_API_KEY) throw new Error("RESEND_API_KEY is not configured");

    const payload = await req.json();
    const { type } = payload;

    // Welcome emails are bound to the authenticated user, never to a client-supplied address.
    if (type === "welcome") {
      const authorization = req.headers.get("Authorization") ?? "";
      const token = authorization.replace(/^Bearer\s+/i, "");
      if (!token || token === authorization) {
        return new Response(JSON.stringify({ error: "Authentication required" }), {
          status: 401,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
      const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
      const admin = createClient(supabaseUrl, serviceKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      });
      const { data: authData, error: authError } = await admin.auth.getUser(token);
      const user = authData.user;
      if (authError || !user?.email || !user.email_confirmed_at) {
        return new Response(JSON.stringify({ error: "A verified signed-in account is required" }), {
          status: 403,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const { data: delivery, error: lookupError } = await admin
        .from("welcome_email_outbox")
        .select("status, attempts, sending_at")
        .eq("user_id", user.id)
        .maybeSingle();
      if (lookupError) throw lookupError;
      if (!delivery) {
        return new Response(JSON.stringify({ success: true, skipped: true, reason: "not_eligible" }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      if (delivery.status === "sent") {
        return new Response(JSON.stringify({ success: true, already_sent: true }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const now = new Date();
      const nowIso = now.toISOString();
      const staleBefore = new Date(now.getTime() - 10 * 60 * 1000).toISOString();
      let claim = admin.from("welcome_email_outbox").update({
        status: "sending",
        sending_at: nowIso,
        attempts: (delivery.attempts || 0) + 1,
        last_error: null,
      }).eq("user_id", user.id);

      if (delivery.status === "sending") {
        if (!delivery.sending_at || delivery.sending_at >= staleBefore) {
          return new Response(JSON.stringify({ success: true, processing: true }), {
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }
        claim = claim.eq("status", "sending").lt("sending_at", staleBefore);
      } else if (delivery.status === "pending" || delivery.status === "failed") {
        claim = claim.in("status", ["pending", "failed"]);
      } else {
        return new Response(JSON.stringify({ success: true, processing: true }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const { data: claimed, error: claimError } = await claim.select("user_id").maybeSingle();
      if (claimError) throw claimError;
      if (!claimed) {
        return new Response(JSON.stringify({ success: true, processing: true }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const rawName = String(user.user_metadata?.full_name || user.user_metadata?.name || "Student");
      const htmlEntities: Record<string, string> = {
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
      };
      const safeName = rawName.replace(/[&<>"']/g, (character) => htmlEntities[character]);
      const { subject, html } = TEMPLATES.welcome(safeName);
      try {
        const response = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            from: `ROCKCBT <noreply@rockcbt.com>`,
            to: [user.email],
            subject,
            html,
          }),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.message || "Failed to send welcome email");

        const { error: sentError } = await admin.from("welcome_email_outbox").update({
          status: "sent",
          sent_at: new Date().toISOString(),
          resend_message_id: result.id || null,
          sending_at: null,
          last_error: null,
        }).eq("user_id", user.id).eq("status", "sending");
        if (sentError) throw sentError;

        return new Response(JSON.stringify({ success: true, id: result.id }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      } catch (sendError) {
        const message = sendError instanceof Error ? sendError.message : "Welcome email delivery failed";
        await admin.from("welcome_email_outbox").update({
          status: "failed",
          sending_at: null,
          last_error: message.slice(0, 500),
        }).eq("user_id", user.id).eq("status", "sending");
        throw sendError;
      }
    }

    if (type === "test") {
      const authorization = req.headers.get("Authorization") ?? "";
      const token = authorization.replace(/^Bearer\s+/i, "");

      if (!token || token === authorization) {
        return new Response(JSON.stringify({ error: "Authentication required" }), {
          status: 401,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
      const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
      const admin = createClient(supabaseUrl, serviceKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      });

      const { data: authData, error: authError } = await admin.auth.getUser(token);
      const user = authData.user;

      if (authError || !user?.email || !user.email_confirmed_at) {
        return new Response(JSON.stringify({ error: "A verified signed-in account is required" }), {
          status: 403,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const { data: adminRole, error: roleError } = await admin
        .from("user_roles")
        .select("role")
        .eq("user_id", user.id)
        .eq("role", "admin")
        .maybeSingle();

      if (roleError || !adminRole) {
        return new Response(JSON.stringify({ error: "Administrator access required" }), {
          status: 403,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const { subject, body: messageBody } = payload;
      if (
        typeof subject !== "string" || !subject.trim() ||
        typeof messageBody !== "string" || !messageBody.trim()
      ) {
        throw new Error("Missing subject or body");
      }

      const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (character) => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
      })[character] || character);

      const safeSubject = escapeHtml(subject.trim().slice(0, 155));
      const htmlBody = messageBody.slice(0, 20000).split("\n").map((line: string) =>
        line.trim()
          ? `<p style="color:#555;font-size:14px;line-height:1.7;margin:0 0 8px;">${escapeHtml(line)}</p>`
          : "<br/>"
      ).join("");

      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${RESEND_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: "ROCKCBT <noreply@rockcbt.com>",
          to: [user.email],
          subject: `[TEST] ${safeSubject}`,
          html: emailTemplate(safeSubject, htmlBody, "Visit ROCKCBT", BRAND.url),
        }),
      });

      const resendResult = await response.json();
      if (!response.ok) {
        console.error("Test email rejected by Resend:", response.status, resendResult);
        throw new Error("Resend could not accept the test email");
      }

      return new Response(JSON.stringify({
        success: true,
        accepted: true,
        recipient: user.email,
        resend_message_id: resendResult.id || null,
      }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    if (type === "broadcast") {
      const authorization = req.headers.get("Authorization") ?? "";
      const token = authorization.replace(/^Bearer\s+/i, "");
      if (!token || token === authorization) {
        return new Response(JSON.stringify({ error: "Authentication required" }), {
          status: 401,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
      const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
      const supabase = createClient(supabaseUrl, supabaseServiceKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      });
      const { data: authData, error: authError } = await supabase.auth.getUser(token);
      if (authError || !authData.user) {
        return new Response(JSON.stringify({ error: "A valid signed-in account is required" }), {
          status: 401,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const { data: adminRole, error: roleError } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", authData.user.id)
        .eq("role", "admin")
        .maybeSingle();
      if (roleError || !adminRole) {
        return new Response(JSON.stringify({ error: "Administrator access required" }), {
          status: 403,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const { subject, body: messageBody } = payload;
      if (typeof subject !== "string" || !subject.trim() || typeof messageBody !== "string" || !messageBody.trim()) {
        throw new Error("Missing subject or body");
      }

      const users = await getAllUsers(supabase);
      const emailSet = new Set<string>();
      for (const u of users) {
        if (u.email && u.email_confirmed_at) emailSet.add(u.email.toLowerCase().trim());
      }
      const validEmails = Array.from(emailSet);
      console.log(`Broadcasting to ${validEmails.length} verified unique users (fetched ${users.length} total)`);

      const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (character) => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
      })[character] || character);
      const rawSubject = subject.trim().slice(0, 160);
      const safeSubject = escapeHtml(rawSubject);
      const htmlBody = messageBody.split("\n").map((line: string) =>
        line.trim() ? `<p style="color:#555;font-size:14px;line-height:1.7;margin:0 0 8px;">${escapeHtml(line.slice(0, 4000))}</p>` : "<br/>"
      ).join("");

      const html = emailTemplate(safeSubject, htmlBody, "Visit ROCKCBT", BRAND.url + "/dashboard");

      let sentCount = 0;
      let failedCount = 0;
      const failedEmails: string[] = [];
      const batchSize = 50;

      for (let i = 0; i < validEmails.length; i += batchSize) {
        const batch = validEmails.slice(i, i + batchSize);
        const promises = batch.map(async (email) => {
          try {
            const res = await fetch("https://api.resend.com/emails", {
              method: "POST",
              headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
              body: JSON.stringify({
                from: `ROCKCBT <noreply@rockcbt.com>`,
                to: [email],
                subject: rawSubject,
                html,
              }),
            });
            if (res.ok) {
              sentCount++;
            } else {
              const errData = await res.text();
              console.error(`Failed to send to ${email}: ${res.status} ${errData}`);
              failedCount++;
              failedEmails.push(email);
            }
          } catch (err) {
            console.error(`Exception sending to ${email}:`, err);
            failedCount++;
            failedEmails.push(email);
          }
        });
        await Promise.all(promises);
        // Small delay between batches to respect rate limits
        if (i + batchSize < validEmails.length) {
          await new Promise(r => setTimeout(r, 500));
        }
      }

      console.log(`Broadcast complete: ${sentCount} sent, ${failedCount} failed out of ${validEmails.length}`);

      return new Response(JSON.stringify({
        success: true,
        completed: true,
        allAccepted: failedCount === 0,
        sent: sentCount,
        failed: failedCount,
        total: validEmails.length,
        failedEmails: failedEmails.slice(0, 20), // Return first 20 for debugging
      }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ error: "Unsupported email event" }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  } catch (e) {
    console.error("send-email error:", e);
    return new Response(JSON.stringify({ error: e instanceof Error ? e.message : "Unknown error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
