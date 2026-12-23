import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const outputDir = path.resolve("dist");
const template = await readFile(path.join(outputDir, "index.html"), "utf8");
const pages = [
  { slug: "jamb-cbt-practice", exam: "JAMB", title: "JAMB CBT Practice Online | ROCKCBT", description: "Prepare for JAMB with online CBT-style practice on ROCKCBT. Choose available subjects and years, practise questions and review explanations.", heading: "JAMB CBT Practice Online", intro: "Prepare for the Joint Admissions and Matriculation Board (JAMB) examination with ROCKCBT. Practise in a computer-based test format, work through available past-question material and review explanations to understand your answers.", details: ["Choose JAMB practice by subject and available year.", "Set the number of questions you want to attempt, within the available question count.", "Use timed CBT or untimed practice modes where available.", "Review your result and explanations after completing a session."], tips: ["Practise consistently instead of cramming at the last minute.", "Review incorrect answers and revisit the topics behind them.", "Use a timer during mock practice to build exam-day pacing.", "Check the subject and year selection before starting each session."] },
  { slug: "waec-cbt-practice", exam: "WAEC", title: "WAEC CBT Practice Online | ROCKCBT", description: "Prepare for WAEC with ROCKCBT online exam practice. Check available subjects and years, practise in a CBT-style interface and review results.", heading: "WAEC Exam Practice Online", intro: "Use ROCKCBT to support your West African Examinations Council (WAEC) preparation. Select from the WAEC subjects and question sets currently available on the platform, practise in a CBT-style interface and use feedback to guide further study.", details: ["Choose WAEC and check the subjects and years currently available.", "Select a question count that the available set can support.", "Practise at your own pace or use a timed mode where available.", "Review your answers and explanations to identify topics that need more work."], tips: ["Build a revision timetable around your WAEC subjects.", "Practise questions after revising each topic.", "Keep notes on repeated mistakes and difficult concepts.", "Confirm that your selected subject and year have enough available questions before beginning."] },
  { slug: "neco-cbt-practice", exam: "NECO", title: "NECO CBT Practice Online | ROCKCBT", description: "Prepare for NECO with ROCKCBT online exam practice. Check available subjects and years, practise in a CBT-style interface and review results.", heading: "NECO CBT Practice Online", intro: "Prepare for the National Examinations Council (NECO) examinations with structured practice on ROCKCBT. Choose from the NECO subjects and question sets currently available, attempt questions in a CBT-style environment and review your performance.", details: ["Select NECO and check the subjects and years currently available.", "Choose a question count supported by the available questions.", "Use practice or timed exam modes where available.", "Review your result and explanations to plan your next revision session."], tips: ["Start with the topics you find most difficult.", "Mix topic revision with timed question practice.", "Review every incorrect answer before repeating a question set.", "Check the current availability for your chosen subject and year."] }
];

const escapeHtml = (value) => String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
const escapeXml = (value) => escapeHtml(value).replaceAll("'", "&apos;");
const replaceFirst = (source, pattern, replacement) => {
  if (!pattern.test(source)) throw new Error("Could not find expected HTML pattern: " + pattern);
  return source.replace(pattern, replacement);
};

for (const page of pages) {
  const canonical = "https://rockcbt.com/" + page.slug;
  const numbered = (items) => items.map((item, index) => "<li>" + (index + 1) + ". " + escapeHtml(item) + "</li>").join("");
  const bullets = (items) => items.map((item) => "<li>" + escapeHtml(item) + "</li>").join("");
  const markup = '<main><nav aria-label="Breadcrumb"><a href="/">Home</a> / ' + page.exam + ' practice</nav><article><p>ROCKCBT exam preparation</p><h1>' + escapeHtml(page.heading) + '</h1><p>' + escapeHtml(page.intro) + '</p><p><a href="/auth?redirect=%2Fselect-subjects">Start ' + page.exam + ' practice</a> · <a href="/blog/">Read study guides</a></p><section><h2>Choose your available questions</h2><p>ROCKCBT checks its question bank first. Where supported, it can request additional questions from the connected question provider. Availability varies by exam, subject and year.</p><h2>Practise at your pace</h2><p>Choose the question count you want to attempt from the available set. Timed exam options are available where supported by the selected mode.</p><h2>Learn from your results</h2><p>Use result feedback and available explanations to identify gaps and decide what to revise next.</p><h2>Clear availability information</h2><p>The platform does not invent missing questions. If a selected subject cannot provide your requested count, ROCKCBT will show an availability message. While ROCKCBT is using the provider sandbox, English and Mathematics can use only questions already stored in the ROCKCBT question bank.</p></section><section><h2>How to prepare with ROCKCBT</h2><ol>' + numbered(page.details) + '</ol></section><section><h2>Practical study tips for ' + page.exam + '</h2><ul>' + bullets(page.tips) + '</ul></section><section><h2>Explore other exam preparation</h2><p><a href="/jamb-cbt-practice">JAMB practice</a> · <a href="/waec-cbt-practice">WAEC practice</a> · <a href="/neco-cbt-practice">NECO practice</a> · <a href="/faq">FAQs</a></p></section><footer><a href="/">ROCKCBT Home</a> · <a href="/blog/">Learning Hub</a> · <a href="/contact">Contact</a></footer></article></main>';
  let html = template;
  html = replaceFirst(html, /<title>[\s\S]*?<\/title>/i, "<title>" + escapeHtml(page.title) + "</title>");
  html = replaceFirst(html, /<meta\s+name="description"\s+content="[^"]*"\s*\/?\s*>/i, '<meta name="description" content="' + escapeHtml(page.description) + '" />');
  html = replaceFirst(html, /<link\s+rel="canonical"\s+href="[^"]*"\s*\/?\s*>/i, '<link rel="canonical" href="' + canonical + '" />');
  html = replaceFirst(html, /<meta\s+property="og:url"\s+content="[^"]*"\s*\/?\s*>/i, '<meta property="og:url" content="' + canonical + '" />');
  html = replaceFirst(html, /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?\s*>/i, '<meta property="og:title" content="' + escapeHtml(page.title) + '" />');
  html = replaceFirst(html, /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?\s*>/i, '<meta property="og:description" content="' + escapeHtml(page.description) + '" />');
  html = replaceFirst(html, /<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?\s*>/i, '<meta name="twitter:title" content="' + escapeHtml(page.title) + '" />');
  html = replaceFirst(html, /<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/?\s*>/i, '<meta name="twitter:description" content="' + escapeHtml(page.description) + '" />');
  html = replaceFirst(html, /(<link\s+rel="canonical"[^>]*>)/i, '$1\n    <meta name="robots" content="index, follow" />');
  html = replaceFirst(html, /<div id="root"><\/div>/, '<div id="root">' + markup + '</div>');
  await mkdir(path.join(outputDir, page.slug), { recursive: true });
  await writeFile(path.join(outputDir, page.slug, "index.html"), html, "utf8");
  process.stdout.write("Generated crawlable " + page.exam + " landing page: /" + page.slug + "\n");
}

const homepageMarkup = '<main class="mx-auto max-w-5xl px-5 py-12"><section><p class="text-sm font-semibold text-primary">Online exam preparation for Nigerian students</p><h1 class="mt-3 text-4xl font-extrabold">Prepare for JAMB, WAEC and NECO with ROCKCBT</h1><p class="mt-5 max-w-3xl text-lg leading-8">Practise with available exam-style questions, choose your subject and question count, and review feedback to guide your revision. ROCKCBT checks its question bank first and requests additional questions only where the connected provider supports the selected subject.</p><p class="mt-5"><a href="/auth?redirect=%2Fselect-subjects">Create an account and start practising</a></p></section><section class="mt-10"><h2 class="text-2xl font-bold">Choose your exam</h2><ul class="mt-4 space-y-2"><li><a href="/jamb-cbt-practice">JAMB CBT practice and preparation</a></li><li><a href="/waec-cbt-practice">WAEC exam practice and preparation</a></li><li><a href="/neco-cbt-practice">NECO exam practice and preparation</a></li></ul></section><section class="mt-10"><h2 class="text-2xl font-bold">Practise with clarity</h2><p class="mt-3 leading-7">Select from the subjects, years and question counts currently available. Availability can vary by exam, subject and year. If the available questions cannot meet your requested count, ROCKCBT will show an availability message rather than create or present missing questions as real past questions.</p><p class="mt-3 leading-7">During the current provider sandbox period, English and Mathematics use questions already stored in the ROCKCBT question bank only. Other provider-supported subjects may use the sandbox integration when more questions are needed.</p></section><section class="mt-10"><h2 class="text-2xl font-bold">Study resources and support</h2><p class="mt-3 leading-7">Use practice sessions to review your understanding, revisit difficult topics and build confidence with a CBT-style interface. Read the <a href="/blog/">ROCKCBT Learning Hub</a> for study guides, visit the <a href="/faq">frequently asked questions</a>, or <a href="/contact">contact the ROCKCBT team</a> for help.</p></section></main>';
const homepagePath = path.join(outputDir, "index.html");
let homepageHtml = await readFile(homepagePath, "utf8");
homepageHtml = replaceFirst(homepageHtml, /<div id="root"><\/div>/, '<div id="root">' + homepageMarkup + '</div>');
await writeFile(homepagePath, homepageHtml, "utf8");
process.stdout.write("Added crawlable homepage content to dist/index.html.\n");

const sitemapPath = path.join(outputDir, "sitemap.xml");
let sitemap = await readFile(sitemapPath, "utf8");
for (const page of pages) {
  const url = "https://rockcbt.com/" + page.slug;
  if (!sitemap.includes("<loc>" + url + "</loc>")) {
    const entry = "  <url>\n    <loc>" + escapeXml(url) + "</loc>\n  </url>\n";
    sitemap = sitemap.replace("</urlset>", entry + "</urlset>");
  }
}
await writeFile(sitemapPath, sitemap, "utf8");
process.stdout.write("Added exam landing pages to sitemap.xml.\n");
