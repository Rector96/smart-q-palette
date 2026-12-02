import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const BRAND = { url: "https://rockcbt.com", support: "rockwavedigital@gmail.com", logo: "https://rockcbt.com/logo.png", color: "#7521e8" };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" })[c]!);
const ngn = (v: number) => new Intl.NumberFormat("en-NG", { style:"currency", currency:"NGN", maximumFractionDigits:2 }).format(v);
const html = (title: string, body: string) => `<!doctype html><html><body style="margin:0;background:#f4f6f8;font-family:Arial,sans-serif;padding:28px 12px"><table role="presentation" width="100%"><tr><td align="center"><table role="presentation" width="100%" style="max-width:540px;background:#fff;border-radius:16px;overflow:hidden"><tr><td style="background:${BRAND.color};padding:24px;text-align:center"><img src="${BRAND.logo}" width="52" height="52" alt="ROCKCBT"><h1 style="color:#fff;font-size:20px">ROCKCBT</h1></td></tr><tr><td style="padding:28px 24px"><h2 style="color:#24113f">${title}</h2>${body}<p style="text-align:center;margin:26px"><a href="${BRAND.url}" style="background:${BRAND.color};color:#fff;text-decoration:none;padding:13px 24px;border-radius:10px">Open ROCKCBT</a></p></td></tr><tr><td style="border-top:1px solid #eee;padding:18px 24px;text-align:center;color:#888;font-size:11px">ROCKCBT · rockcbt.com<br>Support: ${BRAND.support}</td></tr></table></td></tr></table></body></html>`;

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const resendKey = Deno.env.get("RESEND_API_KEY") ?? "";
  const authorization = req.headers.get("Authorization") ?? "";
  const bearer = authorization.startsWith("Bearer ") ? authorization.slice(7).trim() : "";
  if (!serviceKey || !supabaseUrl || !resendKey) return json({ error: "Financial email delivery is not configured." }, 503);
  if (!bearer || bearer === authorization || bearer !== serviceKey) return json({ error: "Service authorization required." }, 401);

  try {
    const admin = createClient(supabaseUrl, serviceKey, { auth: { autoRefreshToken:false, persistSession:false } });
    const staleBefore = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    const { data: rows, error: queueError } = await admin.from("financial_email_outbox")
      .select("id,event_key,event_type,user_id,reference_id,status,attempts,sending_at")
      .or(`and(status.in.(pending,failed),attempts.lt.5),and(status.eq.sending,sending_at.lt.${staleBefore},attempts.lt.5)`)
      .order("created_at", { ascending:true }).limit(10);
    if (queueError) throw queueError;
    let sent = 0, failed = 0, skipped = 0;

    for (const row of rows ?? []) {
      let claim = admin.from("financial_email_outbox").update({
        status:"sending", sending_at:new Date().toISOString(), attempts:(row.attempts || 0)+1, last_error:null,
      }).eq("id", row.id);
      claim = row.status === "sending"
        ? claim.eq("status","sending").lt("sending_at",staleBefore).lt("attempts",5)
        : claim.in("status",["pending","failed"]).lt("attempts",5);
      const { data: claimed, error: claimError } = await claim.select("id").maybeSingle();
      if (claimError) { failed++; console.error("Financial email claim failed", claimError.message); continue; }
      if (!claimed) continue;

      try {
        const { data: authData, error: authError } = await admin.auth.admin.getUserById(row.user_id);
        if (authError) throw authError;
        const user = authData.user;
        if (!user?.email || !user.email_confirmed_at) {
          await admin.from("financial_email_outbox").update({ status:"skipped", sending_at:null, last_error:"Recipient email is not verified." }).eq("id",row.id).eq("status","sending");
          skipped++; continue;
        }
        const name = esc(user.user_metadata?.full_name || user.user_metadata?.name || "Student");
        let subject = "", title = "", body = "";

        if (row.event_type === "payment_receipt") {
          const { data, error } = await admin.from("payments").select("amount,currency,reference,plan_id,status,verified_at").eq("id",row.reference_id).eq("user_id",row.user_id).maybeSingle();
          if (error) throw error;
          if (!data || data.status !== "success" || !data.verified_at) throw new Error("Verified payment record is unavailable.");
          subject = "Your ROCKCBT payment receipt"; title = "Payment confirmed";
          body = `<p>Hello ${name},</p><p>Your payment has been verified successfully. Your ROCKCBT access is active.</p><p><strong>Amount:</strong> ${esc(ngn(Number(data.amount)))}<br><strong>Reference:</strong> ${esc(data.reference)}<br><strong>Plan:</strong> ${esc(data.plan_id)}</p>`;
        } else if (row.event_type === "referral_commission") {
          const { data: reward, error: rewardError } = await admin.from("referral_rewards").select("amount,status,payment_id").eq("id",row.reference_id).eq("referrer_user_id",row.user_id).maybeSingle();
          if (rewardError) throw rewardError;
          if (!reward || reward.status === "reversed") throw new Error("Eligible referral reward is unavailable.");
          const { data: entries, error: entriesError } = await admin.from("referral_wallet_transactions").select("transaction_type,amount").eq("reference_type","referral_reward").eq("reference_id",row.reference_id);
          if (entriesError) throw entriesError;
          const available = (entries ?? []).filter((x) => x.transaction_type === "reward_available").reduce((s,x) => s+Number(x.amount),0);
          const recovery = (entries ?? []).filter((x) => x.transaction_type === "recovery_applied").reduce((s,x) => s+Number(x.amount),0);
          subject = "You earned a ROCKCBT referral reward"; title = "Referral commission credited";
          body = `<p>Hello ${name},</p><p>A successful referred subscription earned a commission of <strong>${esc(ngn(Number(reward.amount)))}</strong>.</p><p><strong>Added to available balance:</strong> ${esc(ngn(available))}<br><strong>Applied to outstanding recovery:</strong> ${esc(ngn(recovery))}</p><p>Your referral wallet shows the latest withdrawable balance. Minimum withdrawal: ₦1,000.</p>`;
        } else if (row.event_type === "referral_reward_reversed") {
          const { data, error } = await admin.from("referral_rewards").select("amount,status").eq("id",row.reference_id).eq("referrer_user_id",row.user_id).maybeSingle();
          if (error) throw error;
          if (!data || data.status !== "reversed") throw new Error("Reversed referral reward is unavailable.");
          subject = "Update to a ROCKCBT referral reward"; title = "Referral reward reversed";
          body = `<p>Hello ${name},</p><p>A referred payment was fully refunded, so its referral commission of <strong>${esc(ngn(Number(data.amount)))}</strong> has been reversed.</p><p>If the reward had already been used, your referral wallet may show a recovery balance. Review the details in your dashboard.</p>`;
        } else if (row.event_type === "withdrawal_status") {
          const { data, error } = await admin.from("referral_withdrawals").select("amount,currency,reference,status,failure_reason,completed_at").eq("id",row.reference_id).eq("user_id",row.user_id).maybeSingle();
          if (error) throw error;
          if (!data || !["success","failed","reversed"].includes(data.status)) throw new Error("Final withdrawal status is unavailable.");
          const amount = esc(ngn(Number(data.amount)));
          subject = data.status === "success" ? "Your ROCKCBT referral withdrawal is complete" : "Update on your ROCKCBT referral withdrawal";
          title = data.status === "success" ? "Withdrawal successful" : data.status === "failed" ? "Withdrawal unsuccessful" : "Withdrawal reversed";
          body = data.status === "success"
            ? `<p>Hello ${name},</p><p>Paystack has confirmed your referral withdrawal of <strong>${amount}</strong>.</p><p><strong>Reference:</strong> ${esc(data.reference)}</p>`
            : `<p>Hello ${name},</p><p>Your referral withdrawal of <strong>${amount}</strong> is marked <strong>${esc(data.status)}</strong>.</p><p>${esc(data.failure_reason || "Your referral wallet has been reconciled.")}</p><p><strong>Reference:</strong> ${esc(data.reference)}</p>`;
        } else if (row.event_type === "refund_receipt") {
          const { data: refund, error: refundError } = await admin.from("paystack_refund_events").select("amount_kobo,payment_id").eq("paystack_refund_id",row.reference_id).maybeSingle();
          if (refundError) throw refundError;
          if (!refund) throw new Error("Recorded refund event is unavailable.");
          const { data: payment, error: paymentError } = await admin.from("payments").select("amount,reference,refunded_amount_kobo").eq("id",refund.payment_id).eq("user_id",row.user_id).maybeSingle();
          if (paymentError) throw paymentError;
          if (!payment) throw new Error("Refund payment record is unavailable.");
          const full = Number(payment.refunded_amount_kobo) >= Math.round(Number(payment.amount)*100);
          subject = "Your ROCKCBT refund update"; title = full ? "Refund completed" : "Partial refund processed";
          body = `<p>Hello ${name},</p><p>Paystack has processed a ${full ? "full" : "partial"} refund of <strong>${esc(ngn(Number(refund.amount_kobo)/100))}</strong>.</p><p><strong>Payment reference:</strong> ${esc(payment.reference)}<br><strong>Total refunded so far:</strong> ${esc(ngn(Number(payment.refunded_amount_kobo)/100))}</p><p>Bank processing times may vary.</p>`;
        } else {
          throw new Error("Unsupported financial email event.");
        }

        const response = await fetch("https://api.resend.com/emails", {
          method:"POST",
          headers:{ Authorization:`Bearer ${resendKey}`, "Content-Type":"application/json", "Idempotency-Key":row.event_key },
          body:JSON.stringify({ from:"ROCKCBT <noreply@rockcbt.com>", to:[user.email], subject, html:html(title,body) }),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.message || "Resend rejected the financial email.");
        const { error: sentError } = await admin.from("financial_email_outbox").update({
          status:"sent", sent_at:new Date().toISOString(), sending_at:null, resend_message_id:result.id || null, last_error:null,
        }).eq("id",row.id).eq("status","sending");
        if (sentError) throw sentError;
        sent++;
      } catch (error) {
        const message = error instanceof Error ? error.message : "Financial email delivery failed";
        await admin.from("financial_email_outbox").update({ status:"failed", sending_at:null, last_error:message.slice(0,500) }).eq("id",row.id).eq("status","sending");
        console.error("Financial email failed:",row.event_key,message); failed++;
      }
    }
    return json({ success:true, processed:sent+failed+skipped, sent, failed, skipped });
  } catch (error) {
    console.error("Financial email dispatcher failed:",error);
    return json({ error:"Financial email dispatch failed." },500);
  }
});
