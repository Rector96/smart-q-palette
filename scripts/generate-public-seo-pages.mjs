import { readFile, writeFile, readdir } from "node:fs/promises";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

const outputDir = path.resolve("dist");
const template = await readFile(path.join(outputDir, "index.html"), "utf8");

const pages = [
  { file: "about.html", path: "/about", component: "/src/pages/About.tsx", title: "About Us – ROCKCBT", description: "Learn about ROCKCBT, Nigeria's AI-powered exam preparation platform for JAMB, WAEC, and NECO." },
  { file: "contact.html", path: "/contact", component: "/src/pages/Contact.tsx", title: "Contact Us – ROCKCBT", description: "Get in touch with ROCKCBT. Reach us via WhatsApp, email, or Instagram for support." },
  { file: "faq.html", path: "/faq", component: "/src/pages/FAQ.tsx", title: "FAQ – ROCKCBT", description: "Frequently asked questions about ROCKCBT. Learn about pricing, subjects, AI tutor, and more." },
  { file: "privacy.html", path: "/privacy", component: "/src/pages/Privacy.tsx", title: "Privacy Policy | ROCKCBT", description: "Learn how ROCKCBT collects, uses, protects and manages personal information and exam performance data." },
  { file: "terms.html", path: "/terms", component: "/src/pages/Terms.tsx", title: "Terms of Service | ROCKCBT", description: "Read the ROCKCBT terms of service, including account responsibilities, free exam sessions, lifetime access and acceptable use." },
];

function escapeAttribute(value) {
  return value.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

const vite = await createServer({
  configFile: path.resolve("vite.config.ts"),
  server: { middlewareMode: true },
  appType: "custom",
  logLevel: "error",
  // The prerenderer loads individual public pages, not the full client entry.
  // Disable Vite dependency discovery so its background scanner cannot race
  // with the short-lived middleware server shutting down.
  optimizeDeps: { noDiscovery: true, include: [], entries: [] },
  resolve: {
    alias: [{ find: /^react-router-dom$/, replacement: path.resolve("scripts/ssr-router-shim.mjs") }],
  },
});

try {
  for (const page of pages) {
    const module = await vite.ssrLoadModule(page.component);
    const Page = module.default;
    const renderedMarkup = renderToStaticMarkup(createElement(Page));

const assetFiles = await readdir(path.join(outputDir, "assets"));
const logoAsset = assetFiles.find((name) =>
  /^logo-[\w-]+\.(png|jpe?g|webp|svg)$/i.test(name)
);

if (!logoAsset) {
  throw new Error("Could not find the built ROCKCBT logo in dist/assets");
}

const rendered = renderedMarkup.replaceAll(
  "/src/assets/logo.png",
  "/assets/" + logoAsset
);

    const canonical = "https://rockcbt.com" + page.path;
    const title = escapeAttribute(page.title);
    const description = escapeAttribute(page.description);
    let html = template;

    html = html.replace(/<title>[\s\S]*?<\/title>/i, "<title>" + title + "</title>");
    html = html.replace(/<meta\s+name="description"\s+content="[^"]*"\s*\/?\s*>/i, '<meta name="description" content="' + description + '" />');
    html = html.replace(/<link\s+rel="canonical"\s+href="[^"]*"\s*\/?\s*>/i, '<link rel="canonical" href="' + canonical + '" />');
    html = html.replace(/<meta\s+property="og:url"\s+content="[^"]*"\s*\/?\s*>/i, '<meta property="og:url" content="' + canonical + '" />');
    html = html.replace(/<meta\s+property="og:title"\s+content="[^"]*"\s*\/?\s*>/i, '<meta property="og:title" content="' + title + '" />');
    html = html.replace(/<meta\s+property="og:description"\s+content="[^"]*"\s*\/?\s*>/i, '<meta property="og:description" content="' + description + '" />');
    html = html.replace(/<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?\s*>/i, '<meta name="twitter:title" content="' + title + '" />');
    html = html.replace(/<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/?\s*>/i, '<meta name="twitter:description" content="' + description + '" />');

    if (!/<meta\s+name="robots"/i.test(html)) {
      html = html.replace(/(<link\s+rel="canonical"[^>]*>)/i, '$1\n    <meta name="robots" content="index, follow" />');
    }

    html = html.replace(/\s*<!-- FAQ schema for Google rich results -->[\s\S]*?<\/script>/i, "");

    const root = '<div id="root"></div>';
    if (!html.includes(root)) {
      throw new Error("Could not find the React root in dist/index.html");
    }
    html = html.replace(root, '<div id="root">' + rendered + '</div>');

    await writeFile(path.join(outputDir, page.file), html, "utf8");
    process.stdout.write("Prerendered " + page.file + " for " + page.path + " (" + rendered.replace(/<[^>]*>/g, " ").trim().split(/\s+/).length + " text tokens)\n");
  }
} finally {
  await vite.close();
}
