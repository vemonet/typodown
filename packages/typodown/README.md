# 🖋️ Typodown

[![npm](https://img.shields.io/npm/v/@vemonet/typodown.svg)](https://www.npmjs.com/package/@vemonet/typodown)
[![license](https://img.shields.io/npm/l/@vemonet/typodown.svg)](https://github.com/vemonet/typodown/blob/main/LICENSE)

An embeddable markdown editor for the web, built on [Muya](https://github.com/marktext/marktext/tree/develop/packages/muya), the [MarkText](https://marktext.me) editor engine.

There is no separate preview pane: you edit the rendered document. Move the caret into a heading, bold run, code span or link and its raw markers (`#`, `**`, `` ` ``) show up for that construct only.

MarkText is a great open source markdown editor in the style of [Typora](https://typora.io), but it only exists as a desktop app, built on Electron. Typodown reuses its editor engine to bring the same editor to a VSCode extension, an Android app, a web app and a Tauri desktop app, and this package is the editor they all share.

On top of Muya it adds some improvements and applies a GitHub-like style:

- GitHub-like rendering, with light, dark and a few other themes, or your own.
- Controls only where they are needed: the row and column tools of the table cell holding the caret.
- GFM alerts and `:::tip` directive containers drawn as callouts, with a completion list of the alert kinds when typing `> [!`.
- An optional floating toolbar, a document outline, find and replace, and a raw markdown mode.
- Export to HTML.

**[⚡️ Live demo →](https://typodown.app)**

## Features

- Edit the rendered markdown directly, no preview to keep in sync.
- Only the construct holding the caret shows its raw syntax, everything else stays rendered.
- GitHub Flavored Markdown, with syntax highlighting, GFM alerts (`> [!NOTE]`), `:::tip` directive containers, checkbox lists, editable tables, footnotes, front matter, mermaid diagrams, and LaTeX maths (inline `$...$` and block `$$...$$`, rendered with [KaTeX](https://katex.org)).
- The usual shortcuts: <kbd>Ctrl/⌘</kbd>+<kbd>B</kbd> bold, <kbd>Ctrl/⌘</kbd>+<kbd>I</kbd> italic, <kbd>Ctrl/⌘</kbd>+<kbd>K</kbd> link, <kbd>Ctrl/⌘</kbd>+<kbd>E</kbd> inline code, <kbd>Ctrl/⌘</kbd>+<kbd>F</kbd> find, <kbd>Ctrl/⌘</kbd>+<kbd>/</kbd> raw markdown, <kbd>Tab</kbd> / <kbd>Shift+Tab</kbd> indent / outdent, <kbd>Ctrl/⌘</kbd>+<kbd>Z</kbd> undo / redo.
- <kbd>Ctrl/⌘</kbd>+click opens a link. <kbd>Ctrl/⌘</kbd>+<kbd>A</kbd> in a code block selects that block, and the document on a second press.
- In a table, the column toolbar (align, insert, delete) and the row handle (insert, remove, drag) show for the cell holding the caret. <kbd>Tab</kbd> moves to the next cell, <kbd>Ctrl/⌘</kbd>+<kbd>Enter</kbd> adds a row.

## Install

```sh
npm i --save @vemonet/typodown
```

## Usage

```ts
import { createTypodown } from "@vemonet/typodown";
import "@vemonet/typodown/style.css";

const editor = createTypodown(document.getElementById("editor")!, {
  value: "# Hello",
  theme: "auto",
  placeholder: "Write some markdown...",
  tabSize: 4, // spaces per indent level (Tab / Shift+Tab), defaults to 4
  onChange: (markdown) => console.log(markdown),
});

editor.getValue(); // read the current markdown
editor.setValue("new **content**");
editor.setTheme("dark");
editor.focus();
editor.destroy();
```

### Themes

Typodown includes `light` (GitHub Light), `dark` (GitHub Dark), `dracula`,
`nord`, `solarized-light`, and `solarized-dark`. `auto` switches between the
GitHub themes using the operating-system preference. A theme can be changed at
any time without recreating the editor:

```ts
editor.setTheme("dracula");
```

To provide a custom theme, pass any name and define its CSS variables on the
editor's `data-td-theme` attribute. Variables omitted here keep the default
GitHub Light value. Syntax variables are optional too.

```ts
editor.setTheme("rose-pine");
```

```css
.typodown[data-td-theme="rose-pine"] {
  --td-bg: #191724;
  --td-fg: #e0def4;
  --td-muted: #908caa;
  --td-faint: #6e6a86;
  --td-border: #403d52;
  --td-border-muted: #26233a;
  --td-heading-border: #403d52;
  --td-link: #c4a7e7;
  --td-code-bg: rgba(110, 106, 134, 0.2);
  --td-code-fg: #e0def4;
  --td-block-bg: #1f1d2e;
  --td-code-block-bg: #1f1d2e;
  --td-table-header-bg: #26233a;
  --td-table-alt-bg: #1f1d2e;
  --td-selection: rgba(196, 167, 231, 0.3);
}
```

The stylesheet pulls in Muya's own (fonts and icons included, shipped under `dist/assets`). Muya's CSS is not scoped: it sets a few rules on `:root`, `html` and `body`, so check your page after importing it.

### Options

| Option            | Type                            | Default       | Description                                                                                                                            |
| ----------------- | ------------------------------- | ------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `value`           | `string`                        | `""`          | Initial markdown content.                                                                                                              |
| `theme`           | `Theme`                         | `"auto"`      | Bundled theme name or a custom `data-td-theme` name. `auto` follows the OS preference.                                                 |
| `placeholder`     | `string`                        | `""`          | Shown while the document is empty.                                                                                                     |
| `spellcheck`      | `boolean`                       | `false`       | Enable the browser's native spellcheck.                                                                                                |
| `html`            | `boolean`                       | `true`        | Render raw HTML blocks and tags.                                                                                                       |
| `tabSize`         | `number`                        | `4`           | Spaces per indent level (1 to 8). Also settable later with `editor.setTabSize(n)`.                                                     |
| `toolbar`         | `"auto" \| "shown" \| "hidden"` | `"auto"`      | Floating formatting toolbar. `auto` starts visible on small screens and hidden on large ones; a floating button toggles it either way. |
| `outline`         | `boolean`                       | `true`        | Floating document outline, toggled from the toolbar.                                                                                   |
| `persist`         | `boolean \| string`             | `false`       | Remember the toolbar and outline state in `localStorage`. A string sets the storage key prefix.                                        |
| `save`            | `ToolbarSave`                   |               | Adds a Save button to the toolbar: `{ run, isDirty? }`.                                                                                |
| `onChange`        | `(value: string) => void`       |               | Called with the markdown after each user edit. Not called by `setValue`.                                                               |
| `openLink`        | `(url: string) => void`         | `window.open` | Called on <kbd>Ctrl/⌘</kbd>+click on a link. Provide it where `window.open` is blocked (e.g. VSCode webviews, Tauri).                  |
| `resolveImageSrc` | `(src: string) => string`       |               | Map an image destination to a loadable URL, e.g. to resolve paths relative to the file being edited.                                   |

### Methods

`getValue()`, `setValue(markdown)`, `setTheme(theme)`, `setTabSize(n)`, `setRawMarkdown(on)`, `toggleRawMarkdown()`, `isRawMarkdown()`, `highlightMatches(query, caseSensitive)`, `selectRange(line, column, length)`, `focus()`, `destroy()`.

`editor.muya` is the underlying Muya instance and `editor.wrapper` the root element, for anything the wrapper does not cover.

`markdownToHtml(markdown)` and `markdownToHtmlDocument(markdown, { title })` export a document as an HTML fragment or a standalone page.

## How it works

[Muya](https://github.com/marktext/marktext/tree/develop/packages/muya) owns the document: it parses the markdown into a block tree, renders each block as editable DOM, and serializes the tree back to markdown. Typodown mounts it with the plugins needed to edit tables, images, code block languages and emoji, restyles it, and adds the chrome around it.

Things to know:

- Muya writes markdown in its own normalized style (list markers, table padding, emphasis markers). `getValue()` returns your markdown verbatim until the first edit, and Muya's serialization from then on.
- `:::note` / `:::tip Title` / `:::danger[Title]` directive containers are drawn as callouts by the wrapper (Muya has no block for them): their marker lines show while the caret is in them. GFM alerts (`> [!NOTE]`) are Muya blocks.
- An inline `<svg>...</svg>` is drawn as an image, so its scripts do not run and `currentColor` takes the text colour. Its source shows while the caret is on it.
- Not rendered: single-line `$$...$$` block maths.
- `@muyajs/core` is a build of the MarkText `develop` branch (see [`scripts/setup-muya.sh`](../../scripts/setup-muya.sh)), not a published release. It is bundled into the package, so there is no dependency to install: the code languages and diagrams it loads on demand are separate files in `dist`, and its icons and fonts are in `dist/assets`.
