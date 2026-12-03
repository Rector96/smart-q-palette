const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (character) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[character]));

exports.handler = async (event) => {
  const params = event.queryStringParameters || {};
  const referralCode = String(params.ref || "").trim().toUpperCase();
  if (!/^[A-Z0-9]{4,20}$/.test(referralCode)) {
    return { statusCode: 400, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" }, body: "<!doctype html><title>ROCKCBT</title><p>This referral link is invalid. Ask the sender for a new link.</p>" };
  }

  const forwardedHost = event.headers["x-forwarded-host"] || event.headers.host || "rockcbt.com";
  const configuredOrigin = process.env.URL || process.env.DEPLOY_PRIME_URL || `https://${forwardedHost}`;
  let origin;
  try {
    const parsedOrigin = new URL(configuredOrigin);
    if (parsedOrigin.protocol !== "https:") throw new Error("HTTPS is required.");
    origin = parsedOrigin.origin;
  } catch {
    return { statusCode: 400, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" }, body: "<!doctype html><title>ROCKCBT</title><p>This referral link is invalid.</p>" };
  }

  const landingUrl = new URL("/auth", origin);
  landingUrl.searchParams.set("ref", referralCode);
  const shareUrl = new URL(`/r/${encodeURIComponent(referralCode)}`, origin);
  const imageUrl = new URL("/rockcbt-share-card.png", origin);
  const safeLandingUrl = escapeHtml(landingUrl.toString());
  const safeShareUrl = escapeHtml(shareUrl.toString());
  const safeImageUrl = escapeHtml(imageUrl.toString());
  const safeCode = escapeHtml(referralCode);
  const title = "Prepare smarter for JAMB, WAEC and NECO | ROCKCBT";
  const description = "Join ROCKCBT to practise exam questions, take timed CBTs and track your progress. Sign up through a friend's invitation.";

  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>${title}</title>
<meta name="description" content="${description}"><link rel="canonical" href="${safeShareUrl}">
<meta property="og:type" content="website"><meta property="og:site_name" content="ROCKCBT">
<meta property="og:title" content="${title}"><meta property="og:description" content="${description}">
<meta property="og:url" content="${safeShareUrl}"><meta property="og:image" content="${safeImageUrl}">
<meta property="og:image:type" content="image/png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta property="og:image:alt" content="ROCKCBT — practise JAMB, WAEC and NECO questions">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${title}">
<meta name="twitter:description" content="${description}"><meta name="twitter:image" content="${safeImageUrl}">
<meta http-equiv="refresh" content="2;url=${safeLandingUrl}"></head>
<body style="margin:0;background:#071a2d;color:#fff;font:16px system-ui,Arial,sans-serif;display:grid;min-height:100vh;place-items:center;text-align:center">
<main style="width:min(92vw,560px);padding:28px;box-sizing:border-box">
<img src="${safeImageUrl}" alt="ROCKCBT — smarter exam practice" style="width:100%;border-radius:18px">
<h1 style="margin:22px 0 8px">Your friend invited you to ROCKCBT</h1>
<p style="line-height:1.6;color:#dce7ff">Practise JAMB, WAEC and NECO questions, take timed CBTs and track your progress.</p>
<p style="font-weight:700;color:#b9f4d5">Invitation code: ${safeCode}</p>
<a href="${safeLandingUrl}" style="display:inline-block;margin-top:10px;padding:13px 22px;border-radius:12px;background:#b9f4d5;color:#071a2d;text-decoration:none;font-weight:800">Join ROCKCBT</a>
<p style="font-size:13px;color:#c3cee0">If you are not redirected automatically, use the button above.</p>
</main>
<script>window.setTimeout(function(){window.location.replace(${JSON.stringify(landingUrl.toString())});},1800);</script></body></html>`;

  return { statusCode: 200, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=300", "x-content-type-options": "nosniff", "referrer-policy": "strict-origin-when-cross-origin" }, body: html };
};
