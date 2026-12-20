import { describe, expect, it } from "vitest";
import { estimateReadingTime, extractTableOfContents, formatPlainTextArticleMarkdown, slugifyHeading } from "./blog-utils";

describe("blog content utilities", () => {
  it("estimates a minimum one-minute reading time", () => {
    expect(estimateReadingTime("")).toBe(1);
  });

  it("estimates reading time from words rather than markdown syntax", () => {
    const content = Array.from({ length: 440 }, () => "student").join(" ");
    expect(estimateReadingTime(`# Heading\n\n${content}`)).toBe(2);
  });

  it("estimates reading time from visible HTML-only article text", () => {
    const content = Array.from({ length: 440 }, () => "student").join(" ");
    expect(estimateReadingTime(`<article><p>${content}</p></article>`)).toBe(2);
  });

  it("does not count HTML attributes, including quoted greater-than signs", () => {
    const hiddenAttributeWords = Array.from({ length: 220 }, () => "hidden").join(" ");
    const html =
      `<p title="not visible > ${hiddenAttributeWords}">` +
      `<strong data-label="also hidden > ${hiddenAttributeWords}">Visible text</strong> ` +
      "<em>with formatting</em></p>";

    expect(estimateReadingTime(html)).toBe(1);
  });

  it("creates stable, URL-friendly heading identifiers", () => {
    expect(slugifyHeading("  JAMB: English & Comprehension! ")).toBe("jamb-english-comprehension");
  });

  it("extracts h2 and h3 headings and handles duplicate labels", () => {
    expect(extractTableOfContents("## Getting started\n### First steps\n## Getting started")).toEqual([
      { id: "getting-started", text: "Getting started", level: 2 },
      { id: "first-steps", text: "First steps", level: 3 },
      { id: "getting-started-2", text: "Getting started", level: 2 },
    ]);
  });

  it("ignores h1, h4, and fenced code headings", () => {
    expect(extractTableOfContents("# Title\n#### Deep\n```md\n## Not a heading\n```")).toEqual([]);
  });

  it("extracts rendered setext and nested Markdown headings with unique IDs", () => {
    expect(
      extractTableOfContents(
        "Repeated\n--------\n\n> ### **Repeated**\n\n## Repeated\n\nRepeated\n--------",
      ),
    ).toEqual([
      { id: "repeated", text: "Repeated", level: 2 },
      { id: "repeated-2", text: "Repeated", level: 3 },
      { id: "repeated-3", text: "Repeated", level: 2 },
      { id: "repeated-4", text: "Repeated", level: 2 },
    ]);
  });

  it("formats pasted plain-text JAMB section headings and paragraph spacing", () => {
    const source = [
      "Quick facts: 2027 UTME dates and fees",
      "ePIN sales: December 3, 2026 to January 15, 2027",
      "Registration period: December 7, 2026 to January 17, 2027",
      "Step 1: Create your JAMB profile code",
      "Your profile code is the key to everything else.",
    ].join("\n");

    const formatted = formatPlainTextArticleMarkdown(source);
    expect(formatted).toContain("## Quick facts: 2027 UTME dates and fees");
    expect(formatted).toContain("## Step 1: Create your JAMB profile code");
    expect(formatted).toContain("ePIN sales: December 3, 2026 to January 15, 2027\n\nRegistration period:");
    expect(extractTableOfContents(formatted).map((item) => item.text)).toEqual([
      "Quick facts: 2027 UTME dates and fees",
      "Step 1: Create your JAMB profile code",
    ]);
  });
});
