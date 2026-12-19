// Patches applied to Muya at runtime (@muyajs/core 0.2.0, pinned):
//   - a workaround for a bug of its inline lexer, to remove once a release
//     with a fixed lexer is published;
//   - inline SVG rendering, which Muya has no support for.

import type { Muya } from "@muyajs/core";

type Exec = (this: RegExp, text: string) => RegExpExecArray | null;

// oxlint-disable-next-line typescript/unbound-method -- only ever invoked through .call
const nativeExec: Exec = RegExp.prototype.exec;

/** Index of the first ")" in `text` that closes nothing, or -1. */
function unbalancedParen(text: string): number {
  let level = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "\\") i++;
    else if (text[i] === "(") level++;
    else if (text[i] === ")" && --level < 0) return i;
  }
  return -1;
}

/** Muya's link and image rules run to the last ")" of the paragraph, and the
 * lexer trims the match afterwards. The priority check added in 0.2.0 reads the
 * untrimmed length, so a link followed by any later ")" (a second link, an
 * image, a parenthesis) stays raw text. Trim inside the rule instead. */
const linkExec: Exec = function (text) {
  const match = nativeExec.call(this, text);
  if (!match) return match;
  const end = unbalancedParen(match[4]);
  if (end === -1) return match;
  match[0] = match[0].slice(0, match[0].length - (match[4].length - end));
  const src = match[4].slice(0, end);
  const slashes = /\\+$/.exec(src)?.[0] ?? "";
  match[4] = src.slice(0, src.length - slashes.length);
  match[5] = slashes;
  return match;
};

/** A bare URL swallows the ")" closing the link it sits in and the punctuation
 * after it, which trips the same priority check. End it at the first
 * unbalanced ")" and drop trailing punctuation, as GFM autolinks do. */
const autoLinkExec: Exec = function (text) {
  const match = nativeExec.call(this, text);
  if (!match || match[3]) return match; // emails are fine
  const paren = unbalancedParen(match[0]);
  const url = (paren === -1 ? match[0] : match[0].slice(0, paren)).replace(/[?!.,:*_~]+$/, "");
  match[0] = match[match[1] ? 1 : 2] = url;
  return match;
};

/** The corrected `exec` for one of Muya's inline rules, told by its source. */
function ruleFix(source: string): Exec | undefined {
  if (source.startsWith("^(\\[)(") || source.startsWith("^(!\\[)(")) return linkExec;
  if (source.startsWith("^(?:(www\\.")) return autoLinkExec;
  return undefined;
}

let fixed = false;

/** Give Muya's link, image and autolink rules a corrected `exec`. The rules
 * are private to Muya, so they are caught on their way through
 * `RegExp.prototype.exec` while the lexer runs once over a probe text. The
 * rules are shared by every editor, so this runs once per page. */
export function fixLinkRules(muya: Muya): void {
  if (fixed) return;
  fixed = true;
  RegExp.prototype.exec = function (text) {
    const fix = ruleFix(this.source);
    if (fix) this.exec = fix;
    return (fix ?? nativeExec).call(this, text);
  };
  try {
    const probe = { text: "[a](b) ![c](d) www.e.fg", blockName: "paragraph.content" };
    muya.editor.inlineRenderer.tokenizer(probe as never, []);
  } finally {
    RegExp.prototype.exec = nativeExec;
  }
}

// ---- inline SVG ---------------------------------------------------------------

/** The parts of a snabbdom vnode touched here. */
interface VNode {
  sel?: string;
  data?: { ns?: string; style?: Record<string, string>; [key: string]: unknown };
  children?: (VNode | string)[];
}
interface HtmlTagOptions {
  token: { tag: string; raw: string; attrs: Record<string, string | null> };
}
type HtmlTag = (this: unknown, options: HtmlTagOptions) => VNode[];

/** Drop the SVG namespace snabbdom gave a vnode and its descendants. */
function toHtmlNamespace(vnode: VNode): void {
  delete vnode.data?.ns;
  for (const child of vnode.children ?? []) if (typeof child !== "string") toHtmlNamespace(child);
}

/** A CSS length for an SVG `width` / `height` attribute, if it has one. */
function svgLength(value: string | null | undefined): string | undefined {
  if (!value) return undefined;
  return /^[\d.]+$/.test(value)
    ? `${value}px`
    : /^[\d.]+(px|em|rem|%)$/.test(value)
      ? value
      : undefined;
}

/** The CSS image drawing an SVG source. An image has no access to the page:
 * give it the namespace it needs to stand alone, and the text colour of
 * `host` where it asks for `currentColor`. */
function svgImage(source: string, host: Element): string {
  if (/currentColor/i.test(source)) {
    source = source.replace(/currentColor/gi, getComputedStyle(host).color);
  }
  if (!/\sxmlns=/.test(source)) {
    source = source.replace(/^<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  return `url("data:image/svg+xml,${encodeURIComponent(source)}")`;
}

/** Redraw the inline SVGs under `root` after its text colour changed. */
export function recolorInlineSvg(root: HTMLElement): void {
  for (const svg of root.querySelectorAll<HTMLElement>(".td-inline-svg")) {
    if (svg.dataset.raw) svg.style.setProperty("--td-svg", svgImage(svg.dataset.raw, root));
  }
}

/** Muya renders inline HTML one element at a time and its children as source
 * text, so an inline `<svg>` comes out as an empty box. Render it as a `span`
 * instead, holding the source for editing and carrying the drawing as a CSS
 * image (`--td-svg`): the stylesheet shows the image while the caret is
 * elsewhere, and the source once it is on the SVG. An SVG used as an image
 * runs no script and loads nothing. */
export function renderInlineSvg(muya: Muya): void {
  const renderer = muya.editor.inlineRenderer.renderer as unknown as { htmlTag: HtmlTag };
  const htmlTag = renderer.htmlTag;
  renderer.htmlTag = function (options) {
    const vnodes = htmlTag.call(this, options);
    const { tag, raw, attrs } = options.token;
    const svg = tag === "svg" ? vnodes.find((vnode) => vnode.sel?.startsWith("svg.")) : undefined;
    if (!svg) return vnodes;

    svg.sel = `span.td-inline-svg${svg.sel!.slice(3)}`;
    toHtmlNamespace(svg);
    svg.data ??= {};
    svg.data.style = { "--td-svg": svgImage(raw, muya.domNode) };
    const width = svgLength(attrs.width);
    const height = svgLength(attrs.height);
    if (width) svg.data.style["--td-svg-w"] = width;
    if (height) svg.data.style["--td-svg-h"] = height;
    return vnodes;
  };
}
