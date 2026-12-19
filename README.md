<div align="center">
<img src="packages/typodown/public/logo.png" alt="Typodown" width="120" />

# Typodown

**An open source markdown editor for VSCode, desktop, Android and the browser, built on [Muya](https://github.com/marktext/marktext/tree/develop/packages/muya), the [MarkText](https://www.marktext.cc) editor engine.**

[![Website](https://img.shields.io/badge/Website-Open-0ea5e9?logo=firefoxbrowser&logoColor=white)](https://typodown.app) [![npm](https://img.shields.io/npm/v/@vemonet/typodown?logo=npm)](https://www.npmjs.com/package/@vemonet/typodown) [![Install Extension](https://img.shields.io/badge/VSCode-Install_Extension-007ACC?logo=vscodium)](https://marketplace.visualstudio.com/items?itemName=vemonet.typodown) [![Get the app](https://img.shields.io/badge/Get%20the%20app-Desktop%20%26%20Phone-10b981?logo=tauri)](https://github.com/vemonet/typodown/releases/latest)

[![Tests and deployment](https://github.com/vemonet/typodown/actions/workflows/ci.yml/badge.svg)](https://github.com/vemonet/typodown/actions/workflows/ci.yml) [![Release](https://github.com/vemonet/typodown/actions/workflows/release.yml/badge.svg)](https://github.com/vemonet/typodown/actions/workflows/release.yml)

</div>

---

There is no preview pane: markdown is rendered directly in the text you are typing. The raw `#`, `**` or backticks only show up on the construct your caret is sitting on.

Try it on the [**website**](https://typodown.app), the whole page is one editable markdown document.

## Why?

[MarkText](https://www.marktext.cc) is a great open source markdown editor in the style of [Typora](https://typora.io), but it only exists as a desktop app, built on Electron. We wanted the same editor as a VSCode extension, an Android app, a web app (PWA), and a desktop app on the lighter [Tauri](https://tauri.app) framework.

So Typodown reuses [Muya](https://github.com/marktext/marktext/tree/develop/packages/muya), the MarkText editor engine, adds some improvements and applies a GitHub-like style.

| Form                 | Description                                                                             | Get it                                                                              |
| -------------------- | --------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| **VSCode extension** | Edit `.md` files with Typodown inside VSCode                                            | [Marketplace](https://marketplace.visualstudio.com/items?itemName=vemonet.typodown) |
| **Desktop app**      | Open a folder of `.md` files, with file explorer and graph view (Linux, macOS, Windows) | [Releases](https://github.com/vemonet/typodown/releases)                            |
| **Android app**      | Open `.md` files straight from your file storage app                                    | [Releases](https://github.com/vemonet/typodown/releases)                            |
| **Web app (PWA)**    | Edit a local folder in a Chromium-based browser                                         | [Typodown Vault](https://typodown.app/vault/)                                       |
| **npm package**      | Embed the editor in any web app, framework-agnostic                                     | [`@vemonet/typodown`](https://www.npmjs.com/package/@vemonet/typodown)              |

## Features

- Edit rendered markdown directly, with the raw syntax revealed under the cursor.
- GitHub Flavored Markdown with a GitHub-like style: GFM alerts (`> [!NOTE]`), `:::tip` directive containers, task lists, editable tables, footnotes, images, links, YAML front matter and raw HTML.
- LaTeX maths with KaTeX (`$...$` and `$$...$$`) and Mermaid diagrams.
- The usual shortcuts: <kbd>Ctrl/⌘</kbd>+<kbd>B</kbd> bold, <kbd>Ctrl/⌘</kbd>+<kbd>I</kbd> italic, <kbd>Ctrl/⌘</kbd>+<kbd>K</kbd> link, <kbd>Tab</kbd> / <kbd>⇧+Tab</kbd> indent, <kbd>Ctrl/⌘</kbd>+<kbd>Z</kbd> undo / redo.
- A floating toolbar, a document outline, find and replace, a raw markdown mode, and light, dark and custom themes.
- Table row and column tools on the cell you are editing.
- No telemetry, no remote server, your files stay where you put them.

## Development

See [CONTRIBUTING.md](CONTRIBUTING.md).
