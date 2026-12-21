import { mkdir, readFile, writeFile, readdir } from "node:fs/promises";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer, loadEnv } from "vite";

const outputDir = path.resolve("dist");
const template = await readFile(path.join(outputDir, "index.html"), "utf8");
const env = loadEnv("production", process.cwd(), "VITE_");

const pages = [
  { file: "about.html", path: "/about", component: "/src/pages/About.tsx", title: "About Us – ROCKCBT", description: "Learn about ROCKCBT, Nigeria's AI-powered exam preparation platform for JAMB, WAEC, and NECO." },
  { file: "contact.html", path: "/contact", component: "/src/pages/Contact.tsx", title: "Contact Us – ROCKCBT", description: "Get in touch with ROCKCBT. Reach us via WhatsApp, email, or Instagram for support." },
  { file: "faq.html", path: "/faq", component: "/src/pages/FAQ.tsx", title: "FAQ – ROCKCBT", description: "Frequently asked questions about ROCKCBT. Learn about pricing, subjects, AI tutor, and more." },
  { file: "privacy.html", path: "/privacy", component: "/src/pages/Privacy.tsx", title: "Privacy Policy | ROCKCBT", description: "Learn how ROCKCBT collects, uses, protects and manages personal information and exam performance data." },
  { file: "terms.html", path: "/terms", component: "/src/pages/Terms.tsx", title: "Terms of Service | ROCKCBT", description: "Read the ROCKCBT terms of service, including account responsibilities, free exam sessions, lifetime access and acceptable use." },
];

function escapeAttribute(value) {
  return String(value ?? "").replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}
function escapeXml(value) {
  return String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&apos;");
}
function jsonLd(value) {
  return JSON.stringify(value).replaceAll("<", "\\u003c");
}
function buildHtml({ route, title, description, markup, schema, canonicalOverride, robots = "index, follow", image, imageAlt, ogType = "website", stripHomepageSchemas = false, bootstrapData }) {
  const canonical = canonicalOverride || "https://rockcbt.com" + route;
  const safeTitle = escapeAttribute(title);
  const safeDescription = escapeAttribute(description);
  let html = template;
  if (stripHomepageSchemas) {
    html = html.replace(/<script\s+type="application\/ld\+json">[\s\S]*?<\/script>/gi, (script) =>
      /"@type"\s*:\s*"(?:FAQPage|SoftwareApplication)"/.test(script) ? "" : script,
    );
  }
  html = html.replace(/<title>[\s\S]*?<\/title>/i, "<title>" + safeTitle + "</title>");
  html = html.replace(/<meta\s+name="description"\s+content="[^"]*"\s*\/?\s*>/i, '<meta name="description" content="' + safeDescription + '" />');
  html = html.replace(/<link\s+rel="canonical"\s+href="[^"]*"\s*\/?\s*>/i, '<link rel="canonical" href="' + escapeAttribute(canonical) + '" />');
  html = html.replace(/<meta\s+property="og:url"\s+content="[^"]*"\s*\/?\s*>/i, '<meta property="og:url" content="' + escapeAttribute(canonical) + '" />');
  html = html.replace(/<meta\s+property="og:title"\s+content="[^"]*"\s*\/?\s*>/i, '<meta property="og:title" content="' + safeTitle + '" />');
  html = html.replace(/<meta\s+property="og:description"\s+content="[^"]*"\s*\/?\s*>/i, '<meta property="og:description" content="' + safeDescription + '" />');
  if (image) {
    const safeImage = escapeAttribute(image);
    if (/<meta\s+property="og:image"/i.test(html)) html = html.replace(/(<meta\s+property="og:image"\s+content=")[^"]*(")/i, "$1" + safeImage + "$2");
    else html = html.replace("</head>", '<meta property="og:image" content="' + safeImage + '" />\n</head>');
    if (/<meta\s+name="twitter:image"/i.test(html)) html = html.replace(/(<meta\s+name="twitter:image"\s+content=")[^"]*(")/i, "$1" + safeImage + "$2");
    else html = html.replace("</head>", '<meta name="twitter:image" content="' + safeImage + '" />\n</head>');
    if (imageAlt) {
      const safeImageAlt = escapeAttribute(imageAlt);
      if (/<meta\s+property="og:image:alt"/i.test(html)) html = html.replace(/(<meta\s+property="og:image:alt"\s+content=")[^"]*(")/i, "$1" + safeImageAlt + "$2");
      else html = html.replace("</head>", '<meta property="og:image:alt" content="' + safeImageAlt + '" />\n</head>');
    }
  }
  html = html.replace(/<meta\s+property="og:type"\s+content="[^"]*"\s*\/?\s*>/i, '<meta property="og:type" content="' + ogType + '" />');
  if (/<meta\s+property="og:site_name"/i.test(html)) html = html.replace(/(<meta\s+property="og:site_name"\s+content=")[^"]*(")/i, "$1ROCKCBT$2");
  else html = html.replace("</head>", '<meta property="og:site_name" content="ROCKCBT" />\n</head>');
  if (/<meta\s+property="og:locale"/i.test(html)) html = html.replace(/(<meta\s+property="og:locale"\s+content=")[^"]*(")/i, "$1en_NG$2");
  else html = html.replace("</head>", '<meta property="og:locale" content="en_NG" />\n</head>');
  if (/<meta\s+name="twitter:card"/i.test(html)) html = html.replace(/(<meta\s+name="twitter:card"\s+content=")[^"]*(")/i, "$1summary_large_image$2");
  else html = html.replace("</head>", '<meta name="twitter:card" content="summary_large_image" />\n</head>');
  html = html.replace(/<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?\s*>/i, '<meta name="twitter:title" content="' + safeTitle + '" />');
  html = html.replace(/<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/?\s*>/i, '<meta name="twitter:description" content="' + safeDescription + '" />');
  if (/<meta\s+name="robots"\s+content="[^"]*"/i.test(html)) {
    html = html.replace(/(<meta\s+name="robots"\s+content=")[^"]*(")/i, "$1" + robots + "$2");
  } else {
    html = html.replace(/(<link\s+rel="canonical"[^>]*>)/i, '$1\n    <meta name="robots" content="' + robots + '" />');
  }
  const root = '<div id="root"></div>';
  if (!html.includes(root)) throw new Error("Could not find the React root in dist/index.html");
  html = html.replace(root, '<div id="root">' + markup + '</div>');
  if (schema) html = html.replace("</head>", '<script type="application/ld+json">' + jsonLd(schema) + "</script>\n</head>");
  if (bootstrapData) {
    const safeBootstrapData = JSON.stringify(bootstrapData).replaceAll("<", "\\u003c");
    html = html.replace("</body>", '<script id="rockcbt-prerendered-blog-post" type="application/json">' + safeBootstrapData + "</script>\n</body>");
  }
  return html;
}

const assetFiles = await readdir(path.join(outputDir, "assets"));
const logoAsset = assetFiles.find((name) => /^logo-[\w-]+\.(png|jpe?g|webp|svg)$/i.test(name));
if (!logoAsset) throw new Error("Could not find the built ROCKCBT logo in dist/assets");

const vite = await createServer({
  configFile: path.resolve("vite.config.ts"),
  server: { middlewareMode: true },
  appType: "custom",
  logLevel: "error",
  optimizeDeps: { noDiscovery: true, include: [], entries: [] },
  resolve: { alias: [{ find: /^react-router-dom$/, replacement: path.resolve("scripts/ssr-router-shim.mjs") }] },
});

const sitemapEntries = [];
try {
  for (const page of pages) {
    const module = await vite.ssrLoadModule(page.component);
    const renderedMarkup = renderToStaticMarkup(createElement(module.default)).replaceAll("/src/assets/logo.png", "/assets/" + logoAsset);
    const html = buildHtml({ route: page.path, title: page.title, description: page.description, markup: renderedMarkup });
    await writeFile(path.join(outputDir, page.file), html, "utf8");
    sitemapEntries.push({ loc: "https://rockcbt.com" + page.path });
    process.stdout.write("Prerendered " + page.file + " for " + page.path + "\n");
  }

  const supabaseUrl = env.VITE_SUPABASE_URL;
  const supabaseKey = env.VITE_SUPABASE_PUBLISHABLE || env.VITE_SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseKey) {
    process.stdout.write("Skipped Learning Hub prerendering: public Supabase build variables are unavailable.\n");
  } else {
    const headers = { apikey: supabaseKey, Authorization: "Bearer " + supabaseKey };
    async function fetchPublicTable(table, query) {
      const response = await fetch(supabaseUrl.replace(/\/$/, "") + "/rest/v1/" + table + "?" + query, { headers });
      if (!response.ok) throw new Error("Learning Hub prerender query failed (" + table + "): HTTP " + response.status);
      return response.json();
    }

    // Public, crawlable book metadata only. Full and preview PDF paths are never exposed in these pages.
    try {
      const books = await fetchPublicTable("digital_library", "select=id,title,description,cover_image_url,author,category,target_level,is_free&order=created_at.desc");
      for (const book of books) {
        if (!book.id || !book.title) continue;
        const slug = String(book.title).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 70) || "book";
        const route = "/literature/" + slug + "-" + book.id;
        const canonical = "https://rockcbt.com" + route;
        const description = book.description || ("Explore " + book.title + (book.author ? " by " + book.author : "") + " in the ROCKCBT Digital Library.");
        const compactDescription = description.replace(/\\s+/g, " ").trim();
        const metaDescription = compactDescription.length <= 160
          ? compactDescription
          : compactDescription.slice(0, 157).replace(/\\s+\\S*$/, "").trimEnd() + "...";
        const fullTitle = book.title + (book.author ? " by " + book.author : "");
        const pageTitle = fullTitle.length <= 48 ? fullTitle + " | ROCKCBT" : fullTitle.slice(0, 45).trimEnd() + "… | ROCKCBT";
        const safe = (value) => String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
        const markup = '<main><article><h1>' + safe(book.title) + '</h1>' +
          (book.author ? '<p>By ' + safe(book.author) + '</p>' : '') +
          '<p>' + safe(description) + '</p>' +
          (book.category ? '<p>Category: ' + safe(book.category) + '</p>' : '') +
          (book.target_level ? '<p>Level: ' + safe(book.target_level) + '</p>' : '') +
          '<p>Continue to the ROCKCBT Digital Library to access this title.</p>' +
          '<p><a href="/auth?redirect=%2Flibrary">Continue to ROCKCBT Library</a></p></article></main>';
        const schema = {
          "@context": "https://schema.org", "@type": "Book", name: book.title, description,
          ...(book.author ? { author: { "@type": "Person", name: book.author } } : {}),
          ...(book.cover_image_url ? { image: book.cover_image_url } : {}),
          url: canonical, publisher: { "@type": "Organization", name: "ROCKCBT" },
        };
        const html = buildHtml({
          route, canonicalOverride: canonical,
          title: pageTitle,
          description: metaDescription, markup, schema, image: book.cover_image_url || undefined,
        });
        const directory = path.join(outputDir, "literature", slug + "-" + book.id);
        await mkdir(directory, { recursive: true });
        await writeFile(path.join(directory, "index.html"), html, "utf8");
        sitemapEntries.push({ loc: canonical });
        process.stdout.write("Prerendered literature page " + route + "\\n");
      }
    } catch (error) {
      process.stderr.write("Skipped public literature pages: " + (error instanceof Error ? error.message : String(error)) + "\\n");
    }


let categories;
let posts;

try {
  [categories, posts] = await Promise.all([
    fetchPublicTable("blog_categories", "select=id,name,slug,description,display_order,is_active&is_active=eq.true&order=display_order.asc"),
    fetchPublicTable("blog_posts", "select=*,category:blog_categories(id,name,slug)&status=eq.published&published_at=not.is.null&order=featured.desc,published_at.desc&limit=100"),
  ]);
} catch (error) {
  process.stderr.write(
    "Skipped Learning Hub prerendering because Supabase could not be reached: " +
    (error instanceof Error ? error.message : String(error)) +
    "\n"
  );
  categories = null;
  posts = null;
}

if (!categories || !posts) {
  process.stdout.write("Learning Hub prerendering skipped; no empty blog pages were generated.\n");
} else {




    const [homeModule, shellModule] = await Promise.all([vite.ssrLoadModule("/src/components/blog/BlogHomePage.tsx"), vite.ssrLoadModule("/src/components/blog/BlogShell.tsx")]);
      const richContentModule = await vite.ssrLoadModule("/src/lib/blog-rich-content-server.ts");
      posts = posts.map((post) => ({
        ...post,
        content_html: post.content_html
          ? richContentModule.sanitizeBlogRichContentForServer(post.content_html)
          : post.content_html,
      }));

    // Use the dedicated ROCKCBT brand card for the Blog landing page.
    // Individual article pages use their own editorial cover images below.
    const homeCoverImage = "https://rockcbt.com/rockcbt-share-card.png";
    const homeMarkup = renderToStaticMarkup(createElement(shellModule.default, null, createElement(homeModule.default, { posts, categories, loading: false })));
    const homeHtml = buildHtml({
      route: "/blog",
      canonicalOverride: "https://rockcbt.com/blog/",
      title: "ROCKCBT Learning Hub | JAMB, WAEC & NECO Preparation",
      description: "Explore expert-reviewed JAMB, WAEC and NECO exam guides, subject lessons, study strategies and free learning resources from ROCKCBT.",
      markup: homeMarkup,
      schema: { "@context": "https://schema.org", "@type": "CollectionPage", name: "ROCKCBT Learning Hub", description: "Exam preparation guides and subject lessons for JAMB, WAEC and NECO.", url: "https://rockcbt.com/blog", isPartOf: { "@type": "WebSite", name: "ROCKCBT", url: "https://rockcbt.com/" } },
      robots: posts.length ? "index, follow" : "noindex, follow",
      stripHomepageSchemas: true,
      image: homeCoverImage,
      imageAlt: "ROCKCBT Learning Hub — JAMB, WAEC and NECO study guides",
    });
    await mkdir(path.join(outputDir, "blog"), { recursive: true });
    await writeFile(path.join(outputDir, "blog", "index.html"), homeHtml, "utf8");
    if (posts.length) sitemapEntries.push({ loc: "https://rockcbt.com/blog/" });
    process.stdout.write("Prerendered Learning Hub with " + posts.length + " published articles.\n");

    const articleModule = await vite.ssrLoadModule("/src/components/blog/BlogArticlePage.tsx");
    for (const post of posts) {
      if (!post.slug || !post.title || !(post.content_markdown || post.content_html)) continue;
      const route = "/blog/" + encodeURIComponent(post.slug);
      const articleMarkup = renderToStaticMarkup(createElement(shellModule.default, null, createElement(articleModule.default, { post, bookmarked: false })));
      const canonical = post.canonical_url || "https://rockcbt.com" + route + "/";
      const title = post.seo_title || post.title + " | ROCKCBT Learning Hub";
      const description = post.seo_description || post.excerpt;
      const coverImageUrl = post.cover_image_path ? supabaseUrl.replace(/\/$/, "") + "/storage/v1/object/public/blog-images/" + post.cover_image_path.split("/").map(encodeURIComponent).join("/") : "https://rockcbt.com/rockcbt-share-card.png";
      const schema = {
        "@context": "https://schema.org",
        "@type": "Article",
        headline: post.title,
        description,
        datePublished: post.published_at,
        dateModified: post.updated_at || post.published_at,
        author: { "@type": "Organization", name: post.author_name || "ROCKCBT Editorial Team" },
        publisher: { "@type": "Organization", name: "ROCKCBT", url: "https://rockcbt.com/" },
        mainEntityOfPage: { "@type": "WebPage", "@id": canonical },
        ...(coverImageUrl ? { image: coverImageUrl } : {}),
      };
      const articleHtml = buildHtml({ route, title, description, markup: articleMarkup, schema, canonicalOverride: canonical, image: coverImageUrl, imageAlt: post.cover_image_alt || post.title, ogType: "article", stripHomepageSchemas: true, bootstrapData: post });
      const articleDir = path.join(outputDir, "blog", post.slug);
      await mkdir(articleDir, { recursive: true });
      await writeFile(path.join(articleDir, "index.html"), articleHtml, "utf8");
      sitemapEntries.push({ loc: canonical, lastmod: post.updated_at || post.published_at });
     process.stdout.write("Prerendered article " + post.slug + "\n");
    }
  }
  }

  const sitemapPath = path.join(outputDir, "sitemap.xml");
  let sitemap = await readFile(sitemapPath, "utf8");
  const freshEntries = sitemapEntries.filter((entry) => !sitemap.includes("<loc>" + escapeXml(entry.loc) + "</loc>"));
  const xml = freshEntries.map((entry) => "  <url>\n    <loc>" + escapeXml(entry.loc) + "</loc>" + (entry.lastmod ? "\n    <lastmod>" + escapeXml(entry.lastmod.slice(0, 10)) + "</lastmod>" : "") + "\n  </url>").join("\n");
  sitemap = sitemap.replace("</urlset>", xml ? xml + "\n</urlset>" : "</urlset>");
  await writeFile(sitemapPath, sitemap, "utf8");
  process.stdout.write("Updated sitemap.xml with " + freshEntries.length + " new public URLs.\n");
} finally {
  await vite.close();
}
