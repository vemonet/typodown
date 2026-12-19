# Typodown

An open source markdown editor inside VSCode, built on [Muya](https://github.com/marktext/marktext/tree/develop/packages/muya), the [MarkText](https://www.marktext.cc) editor engine.

Typodown renders markdown inline as you type, so there is no split preview to keep in sync. Put your caret on a heading, **bold term**, [link](/) or `code span` and the raw markdown shows up for that construct only.

MarkText only exists as a desktop app: this extension brings the same editor to VSCode, with some improvements and a GitHub-like style.

**[⚡️ Live demo →](https://typodown.app)**

## Features

- Edit the rendered markdown directly, with the raw syntax revealed under the cursor.
- GitHub Flavored Markdown: GFM alerts (`> [!NOTE]`), `:::tip` directive containers, checkbox lists, editable tables, footnotes, images, links, YAML front matter and raw HTML.
- LaTeX maths with KaTeX (inline `$...$` and block `$$...$$`) and Mermaid diagrams.
- The usual shortcuts: <kbd>Ctrl/⌘</kbd>+<kbd>B</kbd> bold, <kbd>Ctrl/⌘</kbd>+<kbd>I</kbd> italic, <kbd>Ctrl/⌘</kbd>+<kbd>K</kbd> link, <kbd>Tab</kbd> / <kbd>Shift+Tab</kbd> indent, <kbd>Ctrl/⌘</kbd>+<kbd>Z</kbd> undo / redo.
- A floating toolbar, a document outline, find and replace, and a raw markdown mode (<kbd>Ctrl/⌘</kbd>+<kbd>/</kbd>).
- Follows your VSCode color theme by default, or pin it to a GitHub-like light or dark theme.
- Built on the [`@vemonet/typodown`](https://www.npmjs.com/package/@vemonet/typodown) library.

## Usage

Open any `.md` file, then launch the editor from:

- the **Open with Typodown** button in the editor title bar,
- the explorer **right-click** context menu, or
- the command palette (**Typodown: Open with Typodown** / **Open with Typodown to the Side**).

The text file stays the only source of truth, so Typodown works alongside VSCode's text editor, source control and undo/redo.

To make it the default editor for Markdown, run **View: Reopen Editor With... → Configure default editor for `*.md`**.

## Settings

| Setting          | Default  | Description                                                                  |
| ---------------- | -------- | ---------------------------------------------------------------------------- |
| `typodown.theme` | `editor` | Color theme: `editor` (follow the current VSCode theme), `light`, or `dark`. |
