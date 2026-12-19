/**
 * @vemonet/typodown
 * A WYSIWYG markdown editor for the web with a GitHub-like style, built on
 * Muya, the MarkText editor engine.
 *
 * @example
 * ```typescript
 * // Import the stylesheet once in your app:
 * import "@vemonet/typodown/style.css";
 *
 * // Then mount an editor:
 * import { createTypodown } from "@vemonet/typodown";
 * const editor = createTypodown(document.getElementById("app")!, {
 *   value: "# Hello\n\nType **markdown** here.",
 *   theme: "auto",
 * });
 * ```
 */

export { Typodown, createTypodown } from "./editor.ts";
export type { BuiltInTheme, Theme, TypodownOptions } from "./editor.ts";
export { markdownToHtml, markdownToHtmlDocument } from "./export.ts";
export type { ExportOptions } from "./export.ts";
export type { ToolbarMode, ToolbarSave } from "./toolbar.ts";
