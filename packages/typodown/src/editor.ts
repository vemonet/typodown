// Typodown: a wrapper around Muya, the MarkText editor engine
// (https://github.com/marktext/marktext), with a GitHub-like style.
//
// Muya owns parsing, rendering, selection, history and the markdown round
// trip. This file only:
//   - registers the few Muya UI plugins we want (table tools, code language
//     picker, emoji picker, image tools), leaving out the per-paragraph front
//     button, its menu, the quick-insert menu and the selection toolbar;
//   - maps the Typodown options and themes onto Muya;
//   - adds the chrome Muya has no UI for: formatting toolbar, outline panel,
//     find & replace bar and a raw markdown source mode.

import {
  CodeBlockLanguageSelector,
  EmojiSelector,
  ImageEditTool,
  ImageResizeBar,
  ImageToolBar,
  Muya,
  PreviewToolBar,
  SelectionType,
  TableColumnToolbar,
  TableDragBar,
  TableRowColumMenu,
} from "@muyajs/core";
import { createOutline, type OutlineHandle, type OutlineHeading } from "./outline.ts";
import { createPrefs } from "./prefs.ts";
import { createSearch, type SearchHandle } from "./search.ts";
import { patchTableTools, pinTableTools, type TableToolsHandle } from "./table-tools.ts";
import { AlertPicker } from "./alert-picker.ts";
import { recolorInlineSvg, renderInlineSvg } from "./inline-svg.ts";
import {
  createToolbar,
  type ToolbarAction,
  type ToolbarHandle,
  type ToolbarMode,
  type ToolbarSave,
} from "./toolbar.ts";

/** Themes bundled with Typodown. `light` and `dark` are the GitHub themes. */
export type BuiltInTheme =
  | "auto"
  | "light"
  | "dark"
  | "dracula"
  | "nord"
  | "solarized-light"
  | "solarized-dark";

/** A bundled theme name, or a custom name styled through `data-td-theme`. */
export type Theme = BuiltInTheme | (string & Record<never, never>);

export interface TypodownOptions {
  /** Initial markdown content. */
  value?: string;
  /** Colour theme. Defaults to "auto" (follows the OS preference). */
  theme?: Theme;
  /** Placeholder shown while the document is empty. */
  placeholder?: string;
  /** Enable the browser's native spellcheck. Defaults to false. */
  spellcheck?: boolean;
  /** Open a link's URL when it is Ctrl/Cmd-clicked. Defaults to
   * `window.open(url, "_blank")`; hosts where that is blocked (Tauri, VS Code
   * webviews) route it to their own opener. */
  openLink?: (url: string) => void;
  /** Resolve image destinations before loading them, e.g. to translate paths
   * relative to the open markdown file. Defaults to using them as written. */
  resolveImageSrc?: (src: string) => string;
  /** Called with the markdown whenever the user changes the content. */
  onChange?: (value: string) => void;
  /** Render raw HTML blocks and tags. Defaults to true. */
  html?: boolean;
  /** Show a Save button in the toolbar, for hosts that do not auto-save. */
  save?: ToolbarSave;
  /** Visibility of the formatting toolbar: "shown" (default), "auto" (visible
   * on small screens only) or "hidden". A floating button toggles it. */
  toolbar?: ToolbarMode;
  /** Provide the document outline panel. Defaults to true. */
  outline?: boolean;
  /** Spaces per indent level. Defaults to 4. */
  tabSize?: number;
  /** Remember whether the toolbar and outline are open in localStorage. Pass a
   * string to use it as the storage key. Defaults to false. */
  persist?: boolean | string;
}

// Muya plugins are registered once on the class and apply to every instance.
// The table tools are the only block controls kept; everything else here is
// either invisible until needed (emoji / language pickers) or required to edit
// a construct Muya renders as a widget (images, HTML and math blocks).
let pluginsRegistered = false;
function registerPlugins(): void {
  if (pluginsRegistered) return;
  pluginsRegistered = true;
  patchTableTools();
  Muya.use(TableColumnToolbar);
  Muya.use(TableDragBar);
  Muya.use(TableRowColumMenu);
  Muya.use(CodeBlockLanguageSelector);
  Muya.use(EmojiSelector);
  Muya.use(AlertPicker);
  Muya.use(ImageEditTool);
  Muya.use(ImageToolBar);
  Muya.use(ImageResizeBar);
  Muya.use(PreviewToolBar);
}

// Muya's theme variables, and the alert colours for the alert kind picker.
// The floating tools live in <body>, outside the `.typodown` wrapper, so the
// resolved values are copied onto each of them.
const MUYA_VARS = [
  "--theme-color",
  "--highlight-color",
  "--selection-color",
  "--editor-color",
  "--editor-color-80",
  "--editor-color-50",
  "--editor-color-30",
  "--editor-color-10",
  "--editor-color-04",
  "--editor-bg-color",
  "--delete-color",
  "--icon-color",
  "--code-block-bg-color",
  "--table-border-color",
  "--input-bg-color",
  "--button-font-color",
  "--button-bg-color",
  "--button-border",
  "--button-bg-color-hover",
  "--button-border-hover",
  "--float-bg-color",
  "--float-hover-color",
  "--float-border-color",
  "--float-shadow",
  "--td-note",
  "--td-tip",
  "--td-important",
  "--td-warning",
  "--td-caution",
];

const IS_MAC = /Mac|iPhone|iPad/i.test(
  (typeof navigator !== "undefined" && (navigator.platform || navigator.userAgent)) || "",
);

// Ctrl/Cmd + key -> Muya inline format. Muya only binds these inside its
// selection toolbar plugin, which is not loaded.
const FORMAT_KEYS: Record<string, string> = {
  b: "strong",
  i: "em",
  u: "u",
  e: "inline_code",
  k: "link",
};
const FORMAT_SHIFT_KEYS: Record<string, string> = {
  s: "del",
  h: "mark",
  m: "inline_math",
};

// `:::kind`, `:::kind Title` (VitePress) or `:::kind[Title]` (Docusaurus), and
// the alert colour each directive kind is drawn with.
const DIRECTIVE_OPEN =
  /^:::(note|info|tip|important|warning|caution|danger)(?:[ \t]*\[([^\]]+)\]|[ \t]+(.+?))?[ \t]*$/i;
const DIRECTIVE_ALERT: Record<string, string> = {
  note: "note",
  info: "note",
  tip: "tip",
  important: "important",
  warning: "warning",
  caution: "caution",
  danger: "caution",
};

function normalizeTabSize(size: number | undefined): number {
  return Number.isFinite(size) ? Math.max(1, Math.min(8, Math.round(size!))) : 4;
}

/** The private methods Muya's text selection writes the DOM selection with. */
interface SelectionWriter {
  _select(node: Node, offset: number, endNode?: Node, endOffset?: number): void;
  _setFocus(node: Node, offset: number): void;
}

/** A markdown editor built on Muya, with a GitHub-like style. */
export class Typodown {
  readonly wrapper: HTMLElement;
  /** The underlying Muya instance, for anything this wrapper does not cover. */
  readonly muya: Muya;
  private readonly scroller: HTMLElement;
  private readonly source: HTMLTextAreaElement;
  private readonly floats: HTMLElement[];
  private readonly tableTools: TableToolsHandle;
  private readonly toolbar: ToolbarHandle;
  private readonly outline?: OutlineHandle;
  private readonly search: SearchHandle;
  private readonly onChange?: (value: string) => void;
  private readonly openLink: (url: string) => void;
  private readonly colorScheme = window.matchMedia("(prefers-color-scheme: dark)");
  /** The markdown as given by the host, returned verbatim until the user
   * edits: Muya normalises markdown on output, and an untouched document must
   * not come back changed. Null once edited. */
  private pristine: string | null;
  /** True while content is replaced programmatically, to mute `onChange`. */
  private silent = false;
  private rawMarkdown = false;

  constructor(parent: HTMLElement, options: TypodownOptions = {}) {
    this.onChange = options.onChange;
    this.openLink =
      options.openLink ?? ((url) => window.open(url, "_blank", "noopener,noreferrer"));
    this.pristine = options.value ?? "";

    // -- DOM: wrapper > scroller > Muya's contenteditable + source textarea --
    this.wrapper = document.createElement("div");
    this.wrapper.className = "typodown";
    this.wrapper.dataset.tdTheme = options.theme ?? "auto";
    this.scroller = document.createElement("div");
    this.scroller.className = "td-scroller";
    const mount = document.createElement("div");
    this.source = document.createElement("textarea");
    this.source.className = "td-source";
    this.source.spellcheck = false;
    this.source.hidden = true;
    this.scroller.append(mount, this.source);
    this.wrapper.appendChild(this.scroller);
    parent.appendChild(this.wrapper);
    if (options.placeholder) {
      this.wrapper.style.setProperty("--td-placeholder", JSON.stringify(options.placeholder));
    }

    // -- Muya ---------------------------------------------------------------
    registerPlugins();
    const bodyBefore = new Set(document.body.children);
    this.muya = new Muya(mount, {
      markdown: this.pristine,
      tabSize: normalizeTabSize(options.tabSize),
      spellcheckEnabled: options.spellcheck ?? false,
      disableHtml: options.html === false,
      footnote: true,
      githubAlerts: true,
      hideQuickInsertHint: true,
      hideLinkPopup: true,
      mermaidTheme: this.isDark() ? "dark" : "default",
      // Given a writer, Muya confirms the copy on a code block's copy button.
      // The writer is Muya's own copy, which needs no clipboard permission.
      clipboardWriteText: (text) => {
        const { clipboard } = this.muya.editor;
        clipboard.copy("copyCodeContent" as Parameters<typeof clipboard.copy>[0], text);
        return Promise.resolve(true);
      },
    });
    renderInlineSvg(this.muya);
    this.installImageResolver(options.resolveImageSrc);
    this.keepCaretHandle();
    this.muya.init({ focus: false }); // focusing is the host's call
    // Everything Muya just appended to <body> is one of its floating tools.
    this.floats = Array.from(document.body.children).filter(
      (el): el is HTMLElement => el instanceof HTMLElement && !bodyBefore.has(el),
    );
    for (const float of this.floats) float.classList.add("typodown-float");
    this.tableTools = pinTableTools(this.muya, this.scroller);

    // -- chrome: search, outline, toolbar -----------------------------------
    const prefs = options.persist
      ? createPrefs(typeof options.persist === "string" ? options.persist : "typodown")
      : undefined;
    this.search = createSearch(this.wrapper, this.muya, () => this.focus());
    this.outline =
      options.outline === false
        ? undefined
        : createOutline(this.wrapper, this.scroller, () => this.headings(), prefs);
    this.toolbar = createToolbar(this.wrapper, {
      mode: options.toolbar ?? "shown",
      prefs,
      focus: () => this.focus(),
      blur: () => (document.activeElement as HTMLElement | null)?.blur(),
      history: { undo: () => this.muya.undo(), redo: () => this.muya.redo() },
      actions: this.formatActions(),
      save: options.save,
      openSearch: () => this.search.open(),
      rawMarkdown: { toggle: () => this.toggleRawMarkdown(), isRaw: () => this.rawMarkdown },
      toggleOutline: this.outline ? () => this.outline!.toggle() : undefined,
    });

    // -- events ---------------------------------------------------------------
    this.muya.on("json-change", this.handleChange);
    this.muya.domNode.addEventListener("keydown", this.handleKeydown);
    this.muya.domNode.addEventListener("mousedown", this.handleMousedown, true);
    this.wrapper.addEventListener("keydown", this.handleWrapperKeydown);
    this.source.addEventListener("input", this.handleSourceInput);
    this.colorScheme.addEventListener("change", this.syncTheme);
    this.syncTheme();
    this.syncEmpty();
    this.syncCallouts();
  }

  // ---- content ---------------------------------------------------------------

  /** The current markdown. */
  getValue(): string {
    if (this.rawMarkdown) return this.source.value;
    return this.pristine ?? this.muya.getMarkdown();
  }

  /** Replace the whole document. Does not call `onChange`. */
  setValue(value: string): void {
    this.pristine = value;
    if (this.rawMarkdown) {
      this.source.value = value;
      this.fitSource();
      this.afterChange();
      return;
    }
    this.silent = true;
    this.muya.setContent(value);
    this.silent = false;
    this.afterChange();
  }

  /** A user edit landed in Muya. */
  private readonly handleChange = (): void => {
    if (this.silent) return;
    this.pristine = null;
    this.afterChange();
    this.onChange?.(this.muya.getMarkdown());
  };

  /** Refresh everything derived from the content. */
  private afterChange(): void {
    this.syncEmpty();
    this.syncCallouts();
    this.tableTools.sync();
    this.outline?.refresh();
    this.search.refresh();
    this.toolbar.refresh();
  }

  /** Flag an empty document so the stylesheet can show the placeholder. */
  private syncEmpty(): void {
    this.wrapper.classList.toggle("td-empty", this.getValue().trim() === "");
  }

  /** Tag the blocks of `:::tip` directive containers, which Muya has no block
   * for, so the stylesheet can draw them as callouts. A directive is an opening
   * `:::kind` line, any content, and a closing `:::` line: all in one
   * paragraph, or spread over sibling blocks. */
  private syncCallouts(): void {
    const root = this.muya.domNode;
    for (const el of root.querySelectorAll<HTMLElement>("[data-td-directive]")) {
      for (const key of [
        "tdDirective",
        "tdDirectiveOpen",
        "tdDirectiveClose",
        "tdDirectiveTitle",
      ]) {
        delete el.dataset[key];
      }
    }
    for (const open of root.querySelectorAll<HTMLElement>("p.mu-paragraph")) {
      if (open.dataset.tdDirective) continue; // inside a container found earlier
      const text = open.textContent ?? "";
      if (!text.startsWith(":::")) continue;
      const lines = text.split("\n");
      const match = DIRECTIVE_OPEN.exec(lines[0]!);
      if (!match) continue;
      // Collect the blocks up to the paragraph whose last line closes it.
      const blocks: HTMLElement[] = [];
      let close: HTMLElement | null = null;
      for (let el: Element | null = open; el && !close; el = el.nextElementSibling) {
        if (!(el instanceof HTMLElement)) continue;
        blocks.push(el);
        const closes = el.matches("p.mu-paragraph") && /(^|\n):::\s*$/.test(el.textContent ?? "");
        if (closes && (el !== open || lines.length > 1)) close = el;
      }
      if (!close) continue;
      const kind = match[1]!.toLowerCase();
      for (const block of blocks) block.dataset.tdDirective = DIRECTIVE_ALERT[kind];
      open.dataset.tdDirectiveOpen = "";
      open.dataset.tdDirectiveTitle =
        (match[2] ?? match[3] ?? "").trim() || kind[0]!.toUpperCase() + kind.slice(1);
      close.dataset.tdDirectiveClose = "";
    }
  }

  // ---- options that can change after creation ----------------------------------

  setTabSize(size: number): void {
    this.muya.options.tabSize = normalizeTabSize(size);
  }

  setTheme(theme: Theme): void {
    this.wrapper.dataset.tdTheme = theme;
    this.syncTheme();
  }

  /** Whether the resolved theme has a dark background. */
  private isDark(): boolean {
    const rgb = getComputedStyle(this.wrapper).backgroundColor.match(/[\d.]+/g);
    if (!rgb || rgb.length < 3) return false;
    const [r, g, b] = rgb.map(Number) as [number, number, number];
    return 0.299 * r + 0.587 * g + 0.114 * b < 128;
  }

  /** Push the resolved theme to what lives outside the wrapper's CSS scope:
   * Muya's floating tools in <body>, the mermaid theme, and the text colour
   * baked into inline SVG images. */
  private readonly syncTheme = (): void => {
    const style = getComputedStyle(this.wrapper);
    for (const float of this.floats ?? []) {
      for (const name of MUYA_VARS) float.style.setProperty(name, style.getPropertyValue(name));
      float.style.fontFamily = style.fontFamily;
    }
    if (!this.muya) return;
    this.muya.options.mermaidTheme = this.isDark() ? "dark" : "default";
    recolorInlineSvg(this.muya.domNode);
  };

  // ---- raw markdown source mode --------------------------------------------------

  /** Swap the rendered editor for a plain textarea holding the markdown. */
  setRawMarkdown(raw: boolean): void {
    if (raw === this.rawMarkdown) return;
    if (raw) {
      this.source.value = this.getValue();
      this.rawMarkdown = true;
    } else {
      this.rawMarkdown = false;
      this.setValue(this.source.value);
    }
    this.muya.domNode.hidden = raw;
    this.source.hidden = !raw;
    this.wrapper.toggleAttribute("data-td-raw", raw);
    if (raw) this.fitSource();
    this.toolbar.refresh();
    this.focus();
  }

  toggleRawMarkdown(): void {
    this.setRawMarkdown(!this.rawMarkdown);
  }

  isRawMarkdown(): boolean {
    return this.rawMarkdown;
  }

  private readonly handleSourceInput = (): void => {
    this.fitSource();
    this.syncEmpty();
    this.toolbar.refresh();
    this.onChange?.(this.source.value);
  };

  /** Grow the textarea to its content so the page (or wrapper) scrolls, not
   * the textarea itself. */
  private fitSource(): void {
    this.source.style.height = "auto";
    this.source.style.height = `${this.source.scrollHeight}px`;
  }

  // ---- keyboard and mouse ----------------------------------------------------------

  /** Shortcuts while the caret is in the rendered editor. */
  private readonly handleKeydown = (event: KeyboardEvent): void => {
    if (!(IS_MAC ? event.metaKey : event.ctrlKey) || event.altKey) return;
    const key = event.key.toLowerCase();
    if (key === "z" || key === "y") {
      event.preventDefault();
      // Kept from the host: a VS Code webview forwards the shortcut to the
      // workbench, which undoes in its own history of the file too, then sends
      // that text back, which rebuilds the document and empties Muya's history.
      event.stopPropagation();
      if (key === "y" || event.shiftKey) this.muya.redo();
      else this.muya.undo();
      return;
    }
    if (key === "a" && !event.shiftKey) {
      event.preventDefault();
      // Kept from the host too: a VS Code webview forwards the shortcut to the
      // workbench, which answers with its own select all of the document.
      event.stopPropagation();
      this.selectAll();
      return;
    }
    const format = (event.shiftKey ? FORMAT_SHIFT_KEYS : FORMAT_KEYS)[key];
    if (format) {
      event.preventDefault();
      this.format(format);
    }
  };

  /** Select all. In a code-like block (code, front matter, math, diagram
   * source) Muya's own steps apply: the block first, then the document.
   * Anywhere else the whole document is taken at once, where Muya would start
   * with the paragraph or the table cell. */
  private selectAll(): void {
    const node = document.getSelection()?.anchorNode;
    const element = node instanceof Element ? node : node?.parentElement;
    const first = this.muya.editor.scrollPage?.firstContentInDescendant();
    const last = this.muya.editor.scrollPage?.lastContentInDescendant();
    if (element?.closest("pre") || !first || !last) return this.muya.selectAll();
    this.muya.setSelection({
      kind: SelectionType.TEXT,
      anchor: { path: first.path, offset: 0 },
      focus: { path: last.path, offset: last.text.length },
    });
  }

  /** Shortcuts that work from anywhere in the editor, source mode included. */
  private readonly handleWrapperKeydown = (event: KeyboardEvent): void => {
    if (!(IS_MAC ? event.metaKey : event.ctrlKey) || event.altKey) return;
    // Undo in a text field (the markdown source, the search) is the browser's:
    // kept from the host for the same reason as in `handleKeydown`.
    const field =
      event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLInputElement;
    if (field && /^[zy]$/i.test(event.key)) event.stopPropagation();
    if (event.shiftKey) return;
    if (event.key === "f") {
      event.preventDefault();
      if (this.rawMarkdown) this.setRawMarkdown(false);
      this.search.open();
    } else if (event.key === "/") {
      event.preventDefault();
      this.toggleRawMarkdown();
    }
  };

  /** Ctrl/Cmd-click opens links; a plain click just places the caret. Handled
   * on mousedown: placing the caret swaps the rendered link for its source. */
  private readonly handleMousedown = (event: MouseEvent): void => {
    if (!(IS_MAC ? event.metaKey : event.ctrlKey)) return;
    const target = event.target instanceof Element ? event.target : null;
    // Muya renders a markdown link as a span carrying the `href`.
    const href = target?.closest("[href]")?.getAttribute("href");
    if (!href) return;
    event.preventDefault();
    event.stopPropagation();
    this.openLink(href);
  };

  /** Toggle an inline format on the selection. */
  private format(type: string): void {
    this.muya.format(type);
  }

  private formatActions(): ToolbarAction[] {
    const fmt = (type: string) => () => this.format(type);
    return [
      { label: "Bold", icon: "bold", run: fmt("strong"), shortcut: "Mod-b" },
      { label: "Italic", icon: "italic", run: fmt("em"), shortcut: "Mod-i" },
      { label: "Strikethrough", icon: "strikethrough", run: fmt("del"), shortcut: "Mod-Shift-s" },
      { label: "Inline code", icon: "code", run: fmt("inline_code"), shortcut: "Mod-e" },
      { label: "Link", icon: "link", run: fmt("link"), shortcut: "Mod-k" },
    ];
  }

  // ---- images ------------------------------------------------------------------------

  /** Load images from the host-resolved URL. Muya turns a local path into a
   * `file://` URL, which a browser cannot load: the path is taken back from it
   * and handed to the host. Muya keeps one table of loaded images for all its
   * renders, so the sources are translated on their way into it. */
  private installImageResolver(resolve: (src: string) => string = (src) => src): void {
    const { images } = this.muya.editor.inlineEngine.renderer;
    const hostSrc = (src: string): string =>
      resolve(src.replace(/^file:\/\/(\/(?=[a-z]:\/))?/i, ""));
    const get = images.get.bind(images);
    const request = images.request.bind(images);
    images.get = (src) => get(hostSrc(src));
    images.request = (src, detectContentType) => request(hostSrc(src), detectContentType);
  }

  // ---- touch ---------------------------------------------------------------------------

  /** Keep the caret handle of a touch screen after a tap. Muya rewrites the DOM
   * selection one frame after every click, even to where it already is, and
   * clearing it dismisses the handle Android shows under the caret, with the
   * magnifier that comes up while dragging it. A selection that is already in
   * place is left alone. */
  private keepCaretHandle(): void {
    const text = (this.muya.editor.selection as unknown as { _text: SelectionWriter })._text;
    const select = text._select.bind(text);
    const setFocus = text._setFocus.bind(text);
    // Muya clamps an offset to the node it is in before using it.
    const clamp = (node: Node, offset: number): number =>
      Math.min(offset, node instanceof Text ? node.length : node.childNodes.length);
    // Muya sets the anchor first, as a collapsed selection, then extends it to the focus.
    text._select = (node, offset, endNode, endOffset) => {
      const selection = document.getSelection();
      const inPlace =
        !endNode &&
        selection?.anchorNode === node &&
        selection.anchorOffset === clamp(node, offset);
      if (!inPlace) select(node, offset, endNode, endOffset);
    };
    text._setFocus = (node, offset) => {
      const selection = document.getSelection();
      if (selection?.focusNode !== node || selection.focusOffset !== clamp(node, offset)) {
        setFocus(node, offset);
      }
    };
  }

  // ---- navigation ------------------------------------------------------------------------

  /** Top-level headings with the element each one renders to (for the outline). */
  private headings(): OutlineHeading[] {
    const els = this.muya.domNode.querySelectorAll<HTMLElement>(
      ".mu-container > :is(h1, h2, h3, h4, h5, h6)",
    );
    return this.muya.getTOC().flatMap((item, i) => {
      const el = els[i];
      return el && item.content ? [{ level: item.lvl, text: item.content, el }] : [];
    });
  }

  /** Highlight every occurrence of `query` (empty clears the highlights). */
  highlightMatches(query: string, caseSensitive = false): void {
    if (this.rawMarkdown) return;
    this.muya.search(query, { isCaseSensitive: caseSensitive });
  }

  /** Scroll to and highlight the text at a position in the markdown source
   * (1-indexed line, 0-indexed column), e.g. a host's search result. Muya has
   * no source positions, so the text is located by counting its occurrences. */
  selectRange(line: number, column: number, length: number): void {
    if (this.rawMarkdown) this.setRawMarkdown(false);
    const lines = this.getValue().split("\n");
    const text = lines[line - 1]?.slice(column, column + length);
    if (!text) return;
    const before = lines.slice(0, line - 1).join("\n") + "\n" + lines[line - 1]!.slice(0, column);
    const nth = before.split(text).length - 1;
    const found = this.muya.search(text, { isCaseSensitive: true });
    if (found.matches.length === 0) return;
    this.muya.search(text, {
      isCaseSensitive: true,
      highlightIndex: Math.min(nth, found.matches.length - 1),
    });
    this.muya.domNode
      .querySelector(".mu-highlight")
      ?.scrollIntoView({ block: "center", behavior: "smooth" });
  }

  focus(): void {
    if (this.rawMarkdown) this.source.focus();
    else this.muya.focus();
  }

  destroy(): void {
    this.silent = true; // an edit still queued in Muya must not reach onChange
    this.colorScheme.removeEventListener("change", this.syncTheme);
    this.toolbar.destroy();
    this.outline?.destroy();
    this.search.destroy();
    this.tableTools.destroy();
    this.muya.destroy();
    this.wrapper.remove();
  }
}

/** Mount a Typodown editor into `parent`. */
export function createTypodown(parent: HTMLElement, options?: TypodownOptions): Typodown {
  return new Typodown(parent, options);
}
