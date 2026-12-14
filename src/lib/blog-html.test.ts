import { describe, expect, it } from "vitest";
import { isRichBlogHtml, sanitizeBlogHtml } from "@/lib/blog-html";

describe("rich blog HTML", () => {
  it("recognizes HTML articles while leaving Markdown detection alone", () => {
    expect(isRichBlogHtml("<h2>Registration steps</h2><p>Start here.</p>")).toBe(true);
    expect(isRichBlogHtml("## Registration steps\nStart here.")).toBe(false);
  });

  it("preserves tables, formatting, image captions and heading anchors", () => {
    const html = sanitizeBlogHtml(
      '<h2>Fees at a glance</h2><table><tbody><tr><th>Item</th><th>Fee</th></tr><tr><td>Form</td><td><strong>₦5,000</strong></td></tr></tbody></table><figure><img src="https://cdn.example.com/guide.png" alt="Guide"><figcaption>Registration guide</figcaption></figure>',
    );
    expect(html).toContain('<h2 id="fees-at-a-glance">Fees at a glance</h2>');
    expect(html).toContain("<table");
    expect(html).toContain("<th");
    expect(html).toContain("<strong>₦5,000</strong>");
    expect(html).toContain('src="https://cdn.example.com/guide.png"');
    expect(html).toContain("<figcaption>Registration guide</figcaption>");
  });

  it("removes executable markup, event handlers and unsafe image or link URLs", () => {
    const html = sanitizeBlogHtml(
      '<p onclick="alert(1)">Safe text <script>alert(2)</script><a href="javascript:alert(3)">link</a><img src="data:image/png;base64,AAAA" onerror="alert(4)"></p>',
    );
    expect(html).toContain("Safe text");
    expect(html).not.toContain("<script");
    expect(html).not.toContain("onclick");
    expect(html).not.toContain("javascript:");
    expect(html).not.toContain("data:image");
    expect(html).not.toContain("onerror");
  });
});
