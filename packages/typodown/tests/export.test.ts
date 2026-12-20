// @vitest-environment jsdom
import { describe, expect, test } from "vite-plus/test";
import { markdownToHtml, markdownToHtmlDocument } from "../src/export.ts";

describe("markdownToHtml", () => {
  test("renders GFM blocks", () => {
    const html = markdownToHtml("# Title\n\n- [x] done\n\n| a | b |\n| - | - |\n| 1 | 2 |\n");
    expect(html).toContain("<h1>Title</h1>");
    expect(html).toContain('type="checkbox"');
    expect(html).toContain("<table>");
  });

  test("drops front matter", () => {
    const html = markdownToHtml("---\ntitle: secret\n---\n\nBody\n");
    expect(html).not.toContain("secret");
    expect(html).toContain("<p>Body</p>");
  });

  test("turns GFM alerts into titled blocks", () => {
    const html = markdownToHtml("> [!WARNING]\n> Careful\n");
    expect(html).toContain('class="markdown-alert markdown-alert-warning"');
    expect(html).toMatch(/<p class="markdown-alert-title">.*Warning<\/p>/);
    expect(html).not.toContain("[!WARNING]");
  });

  test("leaves a plain blockquote alone", () => {
    expect(markdownToHtml("> Just a quote\n")).not.toContain("markdown-alert");
  });

  test("renders footnotes", () => {
    const html = markdownToHtml("Text[^1]\n\n[^1]: The note.\n");
    expect(html).toContain('class="footnote-ref"');
    expect(html).toContain('class="footnotes"');
  });

  test("applies the image resolver", () => {
    const html = markdownToHtml("![alt](pic.png)\n", { resolveImageSrc: (src) => `/base/${src}` });
    expect(html).toContain('src="/base/pic.png"');
  });

  test("strips scripts", () => {
    expect(markdownToHtml("<script>alert(1)</script>\n\nok\n")).not.toContain("<script");
  });
});

describe("markdownToHtmlDocument", () => {
  test("wraps the fragment in a standalone document with an escaped title", () => {
    const html = markdownToHtmlDocument("Hello\n", { title: "a <b> & c" });
    expect(html.startsWith("<!doctype html>")).toBe(true);
    expect(html).toContain("<title>a &lt;b&gt; &amp; c</title>");
    expect(html).toContain('<article class="td-export"><p>Hello</p>');
  });
});
