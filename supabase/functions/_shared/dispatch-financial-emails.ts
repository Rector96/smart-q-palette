export async function dispatchFinancialEmails(): Promise<void> {
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceKey) {
    console.error("Financial email dispatch skipped: server configuration is missing.");
    return;
  }

  try {
    const response = await fetch(
      `${supabaseUrl.replace(/\/$/, "")}/functions/v1/financial-email-dispatch`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${serviceKey}`,
          apikey: serviceKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({}),
      },
    );
    if (!response.ok) {
      console.error("Financial email dispatcher returned HTTP", response.status);
      return;
    }
    const result = await response.json();
    console.info("Financial email dispatch result:", result);
  } catch (error) {
    console.error("Financial email dispatch request failed:", error);
  }
}
