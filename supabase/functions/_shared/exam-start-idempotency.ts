import type { SupabaseClient } from "npm:@supabase/supabase-js@2";

export async function reserveExamStart(
  admin: SupabaseClient,
  userId: string,
  provider: "local" | "sdashapi",
  requestId: unknown,
  configuration: Record<string, unknown>,
  leaseSeconds = 180,
) {
  if (typeof requestId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId)) {
    return { response: { ok: false, message: "Invalid exam request ID." }, status: 400 };
  }
  const sortValue = (value: unknown): unknown => Array.isArray(value)
    ? value.map(sortValue)
    : value && typeof value === "object"
      ? Object.fromEntries(Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)).map(([key, nested]) => [key, sortValue(nested)]))
      : value;
  const canonical = JSON.stringify(sortValue(configuration));
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical));
  const fingerprint = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  const claimToken = crypto.randomUUID();
  const { data, error } = await admin.rpc("reserve_exam_start_request_v2", {
    p_user_id: userId,
    p_provider: provider,
    p_request_id: requestId,
    p_request_fingerprint: fingerprint,
    p_claim_token: claimToken,
    p_lease_seconds: leaseSeconds,
  });
  if (error || !data || typeof data.status !== "string") {
    console.error("Could not reserve exam-start request:", error);
    return { response: { ok: false, message: "Could not safely prepare this exam. Please try again." }, status: 500 };
  }
  if (data.status === "completed" && data.response) {
    return { response: data.response, status: 200, completed: true };
  }
  if (data.status === "in_progress") {
    return { response: { ok: false, code: "START_IN_PROGRESS", message: "Your exam is still being prepared. Please wait a moment and retry." }, status: 409 };
  }
  if (data.status === "conflict") {
    return { response: { ok: false, code: "REQUEST_ID_CONFLICT", message: "This exam request ID was already used for different exam settings. Start a new request." }, status: 409 };
  }
  if (data.status !== "claimed") {
    return { response: { ok: false, message: "Could not safely prepare this exam. Please try again." }, status: 500 };
  }
  return { requestId, claimToken, fingerprint, status: 200 };
}

export async function completeExamStart(
  admin: SupabaseClient,
  userId: string,
  provider: "local" | "sdashapi",
  requestId: string,
  sessionId: string,
  response: Record<string, unknown>,
) {
  const { data, error } = await admin.rpc("complete_exam_start_request", {
    p_user_id: userId,
    p_provider: provider,
    p_request_id: requestId,
    p_session_id: sessionId,
    p_response: response,
  });
  if (error || data?.status !== "completed") {
    console.error("Could not persist exam-start recovery response:", error);
    throw new Error("The exam was created but its recovery record could not be saved.");
  }
  return data.response as Record<string, unknown>;
}

export async function failExamStartReservation(
  admin: SupabaseClient,
  userId: string,
  provider: "local" | "sdashapi",
  requestId: string,
  claimToken: string,
  reason: string,
) {
  const { error } = await admin
    .from("exam_start_requests")
    .update({
      status: "failed",
      lease_expires_at: new Date().toISOString(),
      last_error: reason.slice(0, 500),
      updated_at: new Date().toISOString(),
    })
    .eq("user_id", userId)
    .eq("provider", provider)
    .eq("request_id", requestId)
    .eq("claim_token", claimToken)
    .eq("status", "preparing");

  if (error) {
    console.error("Could not release failed exam-start reservation:", error);
  }
  return { error };
}
