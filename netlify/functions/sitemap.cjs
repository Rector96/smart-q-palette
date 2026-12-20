const xmlEscape = (value) => String(value).replace(/[&<>"']/g, (character) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;",
}[character]));

const response = (statusCode, body, cacheControl = "public, max-age=300, s-maxage=900") => ({
  statusCode,
  headers: {
    "content-type": "application/xml; charset=utf-8",
    "cache-control": cacheControl,
    "x-content-type-options": "nosniff",
  },
  body,
});

exports.handler = async () => {
  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const publicKey = process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_PUBLISHABLE ||
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !publicKey) {
    return response(503, '<?xml version="1.0" encoding="UTF-8"?><error>Sitemap data is temporarily unavailable.</error>', "no-store");
  }

  const baseUrl = supabaseUrl.replace(/\/$/, "");
  const headers = { apikey: publicKey, authorization: "Bearer " + publicKey };
  const fetchRows = async (table, query) => {
    const result = await fetch(baseUrl + "/rest/v1/" + table + "?" + query, { headers });
    if (!result.ok) throw new Error("Sitemap query failed for " + table + ": HTTP " + result.status);
    return result.json();
  };

  try {
    const posts = await fetchRows("blog_posts", "select=slug,canonical_url,updated_at,published_at&status=eq.published&published_at=not.is.null&order=published_at.desc&limit=1000");
    let books = [];
    try {
      books = await fetchRows("digital_library", "select=id,title,updated_at,created_at&order=created_at.desc&limit=1000");
    } catch (error) {
      console.warn("Public literature URLs could not be added to the sitemap:", error);
    }

    const urls = new Map();
    const add = (loc, lastmod) => {
      try {
        const parsed = new URL(loc);
        if (parsed.protocol !== "https:" || parsed.hostname !== "rockcbt.com" || parsed.search || parsed.hash) return;
        const normalized = parsed.toString();
        const date = lastmod && /^\d{4}-\d{2}-\d{2}/.test(lastmod) ? lastmod.slice(0, 10) : null;
        urls.set(normalized, date);
      } catch {
        // Ignore malformed database URLs.
      }
    };

    [
      "https://rockcbt.com/",
      "https://rockcbt.com/about",
      "https://rockcbt.com/faq",
      "https://rockcbt.com/contact",
      "https://rockcbt.com/privacy",
      "https://rockcbt.com/terms",
    ].forEach((url) => add(url));

    if (posts.length) add("https://rockcbt.com/blog/");

    for (const post of posts) {
      if (!post.slug) continue;
      const slug = encodeURIComponent(post.slug);
      const canonical = typeof post.canonical_url === "string" && post.canonical_url.trim()
        ? post.canonical_url.trim()
        : "https://rockcbt.com/blog/" + slug + "/";
      add(canonical, post.updated_at || post.published_at);
    }

    for (const book of books) {
      if (!book.id || !book.title) continue;
      const slug = String(book.title).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 70) || "book";
      add("https://rockcbt.com/literature/" + slug + "-" + book.id, book.updated_at || book.created_at);
    }

    const entries = [...urls.entries()].map(([loc, lastmod]) =>
      "  <url><loc>" + xmlEscape(loc) + "</loc>" + (lastmod ? "<lastmod>" + xmlEscape(lastmod) + "</lastmod>" : "") + "</url>",
    ).join("\n");
    const xml = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + entries + "\n</urlset>";
    return response(200, xml);
  } catch (error) {
    console.error("Could not generate the live sitemap:", error);
    return response(503, '<?xml version="1.0" encoding="UTF-8"?><error>Sitemap temporarily unavailable.</error>', "no-store");
  }
};
