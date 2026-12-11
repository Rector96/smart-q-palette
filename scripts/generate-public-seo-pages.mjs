import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const outputDir = path.resolve("dist");
const template = await readFile(path.join(outputDir, "index.html"), "utf8");

const pages = [
  {
    file: "about.html",
    path: "/about",
    title: "About Us – ROCKCBT",
    description: "Learn about ROCKCBT, Nigeria's AI-powered exam preparation platform for JAMB, WAEC, and NECO.",
  },
  {
    file: "contact.html",
    path: "/contact",
    title: "Contact Us – ROCKCBT",
    description: "Get in touch with ROCKCBT. Reach us via WhatsApp, email, or Instagram for support.",
  },
  {
    file: "faq.html",
    path: "/faq",
    title: "FAQ – ROCKCBT",
    description: "Frequently asked questions about ROCKCBT. Learn about pricing, subjects, AI tutor, and more.",
  },
  {
    file: "privacy.html",
    path: "/privacy",
    title: "Privacy Policy | ROCKCBT",
    description: "Learn how ROCKCBT collects, uses, protects and manages personal information and exam performance data.",
  },
  {
    file: "terms.html",
    path: "/terms",
    title: "Terms of Service | ROCKCBT",
    description: "Read the ROCKCBT terms of service, including account responsibilities, free exam sessions, lifetime access and acceptable use.",
  },
];

function escapeAttribute(value) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

for (const page of pages) {
  const canonical = \`https://rockcbt.com\${page.path}\`;
  const title = escapeAttribute(page.title);
  const description = escapeAttribute(page.description);
  let html = template;

  html = html.replace(/<title>[\\s\\S]*?<\\/title>/i, \`<title>\${title}</title>\`);
  html = html.replace(
    /<meta\\s+name="description"\\s+content="[^"]*"\\s*\\/?\\s*>/i,
    \`<meta name="description" content="\${description}" />\`,
  );
  html = html.replace(
    /<link\\s+rel="canonical"\\s+href="[^"]*"\\s*\\/?\\s*>/i,
    \`<link rel="canonical" href="\${canonical}" />\`,
  );
  html = html.replace(
    /<meta\\s+property="og:url"\\s+content="[^"]*"\\s*\\/?\\s*>/i,
    \`<meta property="og:url" content="\${canonical}" />\`,
  );
  html = html.replace(
    /<meta\\s+property="og:title"\\s+content="[^"]*"\\s*\\/?\\s*>/i,
    \`<meta property="og:title" content="\${title}" />\`,
  );
  html = html.replace(
    /<meta\\s+property="og:description"\\s+content="[^"]*"\\s*\\/?\\s*>/i,
    \`<meta property="og:description" content="\${description}" />\`,
  );
  html = html.replace(
    /<meta\\s+name="twitter:title"\\s+content="[^"]*"\\s*\\/?\\s*>/i,
    \`<meta name="twitter:title" content="\${title}" />\`,
  );
  html = html.replace(
    /<meta\\s+name="twitter:description"\\s+content="[^"]*"\\s*\\/?\\s*>/i,
    \`<meta name="twitter:description" content="\${description}" />\`,
  );

  if (!/<meta\\s+name="robots"/i.test(html)) {
    html = html.replace(
      /(<link\\s+rel="canonical"[^>]*>)/i,
      '$1\\n    <meta name="robots" content="index, follow" />',
    );
  }

  // The homepage's FAQ structured data describes its own quick-FAQ section.
  // Do not copy that schema onto unrelated public pages.
  html = html.replace(
    /\\s*<!-- FAQ schema for Google rich results -->[\\s\\S]*?<\\/script>/i,
    "",
  );

  await writeFile(path.join(outputDir, page.file), html, "utf8");
  process.stdout.write(\`Generated \${page.file} for \${page.path}\\n\`);
}
