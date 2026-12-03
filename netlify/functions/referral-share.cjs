exports.handler = async (event) => {
  const params = event.queryStringParameters || {};
  const referralCode = String(params.ref || "").trim().toUpperCase();
  if (!/^[A-Z0-9]{4,20}$/.test(referralCode)) {
    return { statusCode: 400, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" }, body: "<!doctype html><title>ROCKCBT</title><p>This referral link is invalid. Ask the sender for a new link.</p>" };
  }

  const forwardedHost = event.headers?.["x-forwarded-host"] || event.headers?.host || "rockcbt.com";
  const host = String(forwardedHost).split(",")[0].trim().replace(/[^a-zA-Z0-9.-]/g, "") || "rockcbt.com";
  const origin = "https://" + host;
  const authUrl = origin + "/auth?ref=" + encodeURIComponent(referralCode);
  const shareUrl = origin + "/r/" + encodeURIComponent(referralCode);
  const imageUrl = origin + "/rockcbt-share-card.png";
  const esc = (value) => String(value).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Join me on ROCKCBT — Practise smarter</title>
<meta name="description" content="Practise JAMB, WAEC and NECO past questions, take CBT exams and prepare with ROCKCBT. Join using my invitation link.">
<meta property="og:type" content="website"><meta property="og:site_name" content="ROCKCBT">
<meta property="og:title" content="Join me on ROCKCBT — Practise smarter">
<meta property="og:description" content="Prepare for JAMB, WAEC and NECO with past questions and CBT practice. Join through my invitation link.">
<meta property="og:url" content="${esc(shareUrl)}"><meta property="og:image" content="${esc(imageUrl)}">
<meta property="og:image:type" content="image/png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="Join me on ROCKCBT — Practise smarter">
<meta name="twitter:description" content="Practise JAMB, WAEC and NECO past questions and take CBT exams with ROCKCBT.">
<meta name="twitter:image" content="${esc(imageUrl)}">
<meta http-equiv="refresh" content="2;url=${esc(authUrl)}"></head>
<body style="margin:0;background:#071a2d;color:#fff;font:16px Arial,sans-serif;display:grid;min-height:100vh;place-items:center;text-align:center">
<main style="padding:32px"><img src="${esc(imageUrl)}" alt="ROCKCBT — smarter exam practice" style="width:min(92vw,560px);border-radius:20px"><h1>Practise smarter with ROCKCBT.</h1><p>Prepare for JAMB, WAEC and NECO with past questions and CBT practice.</p><p>Opening your personal invitation…</p><a href="${esc(authUrl)}" style="color:#b9f4d5">Continue to ROCKCBT</a></main>
<script>setTimeout(function(){window.location.replace(${JSON.stringify(authUrl)});},1800);</script></body></html>`;
  return { statusCode: 200, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=300" }, body: html };
};
