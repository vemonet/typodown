// Markdown -> standalone HTML export.
//
// Rendering is Muya's (`renderToStaticHTML`, the same parser the editor uses,
// sanitized with DOMPurify), so the export recognises exactly what the editor
// does. It is synchronous, which means diagrams (mermaid, vega, plantuml) are
// exported as plain code blocks rather than rendered. Maths is exported as
// MathML, which browsers draw natively (KaTeX's HTML layer needs its fonts).
//
// The output is a single self-contained file: no external stylesheet, no script,
// no font download. Image `src` values are left exactly as authored, so relative
// paths keep working when the .html is saved next to the .md it came from.

import { renderToStaticHTML } from "@muyajs/core";

export interface ExportOptions {
  /** Document title: used for `<title>` and, when `heading` is unset, nothing
   * else. Defaults to "Untitled". */
  title?: string;
  /** Rewrite image destinations before emitting them. Left unset for a saved
   * .html file (relative paths are more useful there); the PDF path passes a
   * resolver so local images actually load in the print webview. */
  resolveImageSrc?: (src: string) => string;
}

/** Render markdown as a complete, self-contained HTML document. */
export function markdownToHtmlDocument(markdown: string, options: ExportOptions = {}): string {
  const title = options.title?.trim() || "Untitled";
  return [
    "<!doctype html>",
    '<html lang="en">',
    "<head>",
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${esc(title)}</title>`,
    `<style>${EXPORT_CSS}</style>`,
    "</head>",
    "<body>",
    `<article class="td-export">${markdownToHtml(markdown, options)}</article>`,
    "</body>",
    "</html>",
  ].join("\n");
}

/** Render markdown as an HTML fragment (no `<html>` wrapper, no stylesheet). */
export function markdownToHtml(markdown: string, options: ExportOptions = {}): string {
  // Front matter is metadata, not content: an exported document does not carry it.
  const html = renderToStaticHTML(stripFrontMatter(markdown), { footnote: true, math: true });
  const template = document.createElement("template");
  template.innerHTML = html;
  markAlerts(template.content);
  if (options.resolveImageSrc) rewriteImages(template.content, options.resolveImageSrc);
  return template.innerHTML;
}

/** Turn GFM alerts (`> [!NOTE]`), which Muya renders as plain blockquotes,
 * into titled `.td-alert` blocks. */
function markAlerts(root: DocumentFragment): void {
  for (const quote of root.querySelectorAll("blockquote")) {
    const first = quote.firstElementChild;
    const match = /^\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*/i.exec(first?.innerHTML ?? "");
    if (!first || !match) continue;
    const type = match[1].toLowerCase();
    first.innerHTML = first.innerHTML.slice(match[0].length);
    const title = document.createElement("p");
    title.className = "td-alert-title";
    title.textContent = type[0].toUpperCase() + type.slice(1);
    quote.prepend(title);
    quote.classList.add("td-alert", `td-alert-${type}`);
  }
}

/** Apply the host's image resolver to `<img src>`.
 *
 * Deliberately after sanitizing: hosts hand back custom-scheme URLs (Tauri's
 * `asset://`) that DOMPurify's URI allow-list drops. The values written here
 * come from trusted host code, not from the document. */
function rewriteImages(root: DocumentFragment, resolveImageSrc: (src: string) => string): void {
  for (const image of root.querySelectorAll("img[src]")) {
    const src = image.getAttribute("src");
    if (src === null) continue;
    try {
      image.setAttribute("src", resolveImageSrc(src));
    } catch {
      // A failing host resolver must not make the whole export fail.
    }
  }
}

function stripFrontMatter(markdown: string): string {
  // The block may be empty (`---\n---`), so the body is optional.
  const match = /^(?:---|\+\+\+)\r?\n(?:[\s\S]*?\r?\n)?(?:---|\+\+\+|\.\.\.)[ \t]*(?:\r?\n|$)/.exec(
    markdown,
  );
  return match ? markdown.slice(match[0].length) : markdown;
}

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

const EXPORT_CSS = `
:root { color-scheme: light; }
* { box-sizing: border-box; }
body {
  margin: 0;
  background: #ffffff;
  color: #1f2328;
  font-family: "Open Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif;
  font-size: 16px;
  line-height: 1.6;
}
.td-export { max-width: 46rem; margin: 0 auto; padding: 3rem 1.5rem 5rem; }
.td-export > :first-child { margin-top: 0; }

h1, h2, h3, h4, h5, h6 { margin: 1.6em 0 0.6em; line-height: 1.25; font-weight: 600; }
h1 { font-size: 2em; padding-bottom: 0.3em; border-bottom: 1px solid #d1d9e0; }
h2 { font-size: 1.5em; padding-bottom: 0.3em; border-bottom: 1px solid #d1d9e0; }
h3 { font-size: 1.25em; }
h4 { font-size: 1em; }
h5 { font-size: 0.875em; }
h6 { font-size: 0.85em; color: #59636e; }
p { margin: 0 0 1em; }
a { color: #0969da; text-decoration: none; }
a:hover { text-decoration: underline; }
strong { font-weight: 600; }
hr { height: 0; margin: 2em 0; border: 0; border-top: 1px solid #d1d9e0; }
img { max-width: 100%; height: auto; }

ul, ol { margin: 0 0 1em; padding-left: 2em; }
li { margin: 0.25em 0; }
li > ul, li > ol { margin: 0.25em 0 0; }
li:has(> input[type="checkbox"]) { list-style: none; margin-left: -1.4em; }
li > input[type="checkbox"] { margin-right: 0.4em; vertical-align: middle; }

blockquote {
  margin: 0 0 1em;
  padding: 0 1em;
  color: #59636e;
  border-left: 0.25em solid #d1d9e0;
}
blockquote > :last-child { margin-bottom: 0; }

code {
  padding: 0.2em 0.4em;
  border-radius: 6px;
  background: rgba(129, 139, 152, 0.12);
  color: #1f2328;
  font-family: ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace;
  font-size: 0.875em;
}
pre {
  margin: 0 0 1em;
  padding: 1em;
  overflow-x: auto;
  border-radius: 6px;
  background: #f6f8fa;
  line-height: 1.45;
}
pre > code { padding: 0; background: none; font-size: 0.85em; }
.katex-html { display: none; }
.katex-display { display: block; margin: 1em 0; text-align: center; }

table { margin: 0 0 1em; border-collapse: collapse; width: 100%; display: block; overflow-x: auto; }
th, td { padding: 0.4em 0.8em; border: 1px solid #d1d9e0; }
th { background: #e8ecf1; font-weight: 600; text-align: left; }
tbody tr:nth-child(2n) { background: #f6f8fa; }

.td-alert { padding: 0.6em 1em; color: inherit; }
.td-alert-title { font-weight: 600; margin-bottom: 0.3em; }
.td-alert-note { border-left-color: #0969da; }
.td-alert-note .td-alert-title { color: #0969da; }
.td-alert-tip { border-left-color: #1a7f37; }
.td-alert-tip .td-alert-title { color: #1a7f37; }
.td-alert-important { border-left-color: #8250df; }
.td-alert-important .td-alert-title { color: #8250df; }
.td-alert-warning { border-left-color: #9a6700; }
.td-alert-warning .td-alert-title { color: #9a6700; }
.td-alert-caution { border-left-color: #cf222e; }
.td-alert-caution .td-alert-title { color: #cf222e; }

.footnote-ref { font-size: 0.75em; }
.footnotes { margin-top: 3em; border-top: 1px solid #d1d9e0; font-size: 0.875em; color: #59636e; }
.footnote-backref { text-decoration: none; }

/* Prism tokens, GitHub light. */
.token.keyword, .token.operator, .token.atrule { color: #cf222e; }
.token.string, .token.char, .token.regex, .token.attr-value { color: #0a3069; }
.token.comment, .token.prolog, .token.doctype { color: #6e7781; font-style: italic; }
.token.number, .token.boolean, .token.constant, .token.property, .token.attr-name { color: #0550ae; }
.token.function, .token.class-name { color: #8250df; }
.token.variable { color: #953800; }
.token.tag, .token.selector { color: #116329; }

@media print {
  /* The page margin is the printer's job; the on-screen inset would double it. */
  .td-export { max-width: none; padding: 0; }
  a { color: inherit; text-decoration: underline; }
  pre, blockquote, table, .td-alert, img { break-inside: avoid; }
  h1, h2, h3, h4, h5, h6 { break-after: avoid; }
}
`;
