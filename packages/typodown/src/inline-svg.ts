// Inline SVG rendering, which Muya has no support for: it is added by rewriting
// the inline tokens of a block on their way to Muya's renderer.

import type { Muya } from "@muyajs/core";

/** The parts of a Muya inline token touched here. */
interface InlineToken {
  type: string;
  raw: string;
  tag?: string;
  closeTag?: string;
  attrs?: Record<string, string | null>;
  children?: InlineToken[];
}
type Tokenizer = (this: unknown, ...args: unknown[]) => InlineToken[];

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

/** Muya renders the children of an inline `<svg>` as source text, so nothing
 * is drawn. Turn its token into a `span` instead, holding the source for
 * editing and carrying the drawing as a CSS image (`--td-svg`): the stylesheet
 * shows the image while the caret is elsewhere, and the source once it is on
 * the SVG. An SVG used as an image runs no script and loads nothing. */
export function renderInlineSvg(muya: Muya): void {
  const engine = muya.editor.inlineEngine as unknown as { _tokenizer: Tokenizer };
  const tokenizer = engine._tokenizer;
  const rewrite = (tokens: InlineToken[]): void => {
    for (const token of tokens) {
      if (token.type !== "html_tag" || token.tag !== "svg" || !token.closeTag) {
        rewrite(token.children ?? []);
        continue;
      }
      const width = svgLength(token.attrs?.width);
      const height = svgLength(token.attrs?.height);
      let style = `--td-svg:${svgImage(token.raw, muya.domNode)}`;
      if (width) style += `;--td-svg-w:${width}`;
      if (height) style += `;--td-svg-h:${height}`;
      token.tag = "span";
      token.attrs = { class: "td-inline-svg", style, "data-raw": token.raw };
    }
  };
  engine._tokenizer = function (...args) {
    const tokens = tokenizer.apply(this, args);
    rewrite(tokens);
    return tokens;
  };
}
