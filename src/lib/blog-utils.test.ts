import { describe, expect, it } from "vitest";
import { estimateReadingTime, extractTableOfContents, slugifyHeading } from "./blog-utils";

describe("blog content utilities", () => {
  it("estimates a minimum one-minute reading time", () => {
    expect(estimateReadingTime("")).toBe(1);
  });

  it("estimates reading time from words rather than markdown syntax", () => {
    const content = Array.from({ length: 440 }, () => "student").join(" ");
    expect(estimateReadingTime(`# Heading\n\n${content}`)).toBe(2);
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
});
