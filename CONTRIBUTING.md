# 🛠️ Development

[![CI](https://github.com/vemonet/typodown/actions/workflows/ci.yml/badge.svg)](https://github.com/vemonet/typodown/actions/workflows/ci.yml) [![Release](https://github.com/vemonet/typodown/actions/workflows/release.yml/badge.svg)](https://github.com/vemonet/typodown/actions/workflows/release.yml)

> [!IMPORTANT]
> Requires [Vite+](https://viteplus.dev/guide/) and git installed.

Build Muya, then install the dependencies. The editor engine is built from the
MarkText sources, which the script clones into `.tmp/marktext`:

```sh
./scripts/setup-muya.sh
vp i
```

Lint:

```sh
vp check --fix
```

Check everything is ready:

```sh
vp run ready
```

Run the tests

```sh
vp test
```

Build the monorepo:

```sh
vp run build
```

Build just the lib:

```sh
vp run @vemonet/typodown#build
```

## ⚡️ Demo website

Run dev server:

```sh
vp run dev
```

Build website:

```sh
vp run demo:build
```

## 🧩 VSCode extension

Start the VSCode extension dev host using <kbd>F5</kbd> in VSCode.

Build and install extension in your local VSCode:

```sh
vp run vsx:install
```

## 💻 Desktop and smartphone app

Built with [Tauri v2](https://v2.tauri.app/).

Start in dev:

```sh
vp run app:dev
```

Build desktop app:

```sh
vp run app:build
```

Build Android `.apk` (for sideloading / direct install):

```sh
vp run app:apk
```

Then copy it somewhere handy:

```sh
cp apps/typodown-app/src-tauri/gen/android/app/build/outputs/apk/universal/release/app-universal-release.apk ~/typodown.apk
```

Build Android `.aab` (Android App Bundle, required by the Play Store):

```sh
vp run app:aab
```

## 🏗️ How it works

### One library, four surfaces

All the editing and rendering lives in one package. The four things you can
install are thin hosts around it:

| Path                                                           | What it is                                                                                                                        |
| -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| [`packages/typodown`](packages/typodown)                       | The editor library, published to npm as `@vemonet/typodown`. All editing and rendering logic is here.                             |
| [`packages/typodown/index.html`](packages/typodown/index.html) | The demo site and landing page ([typodown.app](https://typodown.app)), also the fastest way to try a change.                      |
| [`apps/typodown-app`](apps/typodown-app)                       | Desktop + Android app: a [Tauri v2](https://v2.tauri.app/) shell around a SolidJS frontend.                                       |
| [`apps/typodown-pwa`](apps/typodown-pwa)                       | The same SolidJS frontend built for the browser. Its entry point is one re-export of the app's, so there is no second UI to keep. |
| [`apps/typodown-vsx`](apps/typodown-vsx)                       | VSCode extension: an extension-host half and a webview half talking over a typed message protocol.                                |

If you are fixing how markdown looks or behaves, it is almost certainly in
`packages/typodown/src` and not in an app.

### The core idea

There is no preview pane and no separate rendered document: you edit the
rendered markdown. The editor engine is [Muya](https://github.com/marktext/marktext/tree/develop/packages/muya)
(`@muyajs/core`, the MarkText editor). Muya parses markdown into a block tree,
renders each block as editable DOM, owns the caret, selection, history and
clipboard, and serializes the tree back to markdown.

MarkText only exists as a desktop app on Electron. Typodown reuses its engine
to ship the same editor as a VSCode extension, an Android app, a PWA and a
Tauri desktop app.

The library is a wrapper around Muya. It:

- decides which Muya plugins are loaded: the table tools, the image tools, the
  language and emoji pickers, and not the button Muya shows beside each block;
- restyles everything to a GitHub-like look in
  [`theme.css`](packages/typodown/src/theme.css);
- adds its own chrome: toolbar, outline, find and replace, raw markdown mode;
- adds a few behaviours on top: GFM alerts and `:::` directive containers drawn
  as callouts, the table tools shown for the cell holding the caret, select all
  scoped to the code block first, floating tools kept inside the editor, inline SVG drawn as an image, a
  completion list of the alert kinds.

```mermaid
flowchart TD
    md["Markdown text"]
    muya(["Muya<br/>parse, render, edit"])
    dom["Editable DOM<br/>.mu-editor"]
    wrap(["Typodown<br/>theme, toolbar, outline, search"])
    out["getValue() / onChange"]

    md --> muya --> dom
    wrap --> dom
    muya --> out
```

Things that are easy to trip over:

- Muya applies edits to its document state one animation frame late, so
  `muya.getMarkdown()` lags a keystroke by a frame, and nothing is flushed in a
  hidden tab. `onChange` fires from Muya's `json-change` event, after the flush.
- Muya serializes markdown in its own normalized style. `getValue()` returns the
  host's markdown verbatim until the first user edit (`pristine` in `editor.ts`)
  so opening a file never rewrites it.
- Muya's floating tools are appended to `<body>`, outside the `.typodown`
  wrapper. The editor tags them `typodown-float` and copies the theme variables
  onto them.
- Muya's stylesheet is global (`:root`, `html`, `body`). Overrides in
  `theme.css` are scoped to `.typodown` and `.typodown-float`.
- `@muyajs/core` is a build of the MarkText `develop` branch: npm cannot
  install a package from a subfolder of a git repository, and Muya is not
  published between its releases.
  [`scripts/setup-muya.sh`](scripts/setup-muya.sh) clones MarkText into
  `.tmp/marktext` at the commit it names and builds Muya into `.tmp/muya`, the
  folder the library depends on. Neither is committed, so the script runs
  before `vp i`, in CI too. To move to a newer Muya, change the commit in the
  script, then run `vp run muya:build` and `vp i`. To build a local change,
  commit or edit it in `.tmp/marktext` and run `vp run muya:build HEAD`.
- Muya is a devDependency: `vp pack` bundles it into `dist`, so the published
  package has no dependency. The chunks Muya loads on demand come along as
  files next to `index.mjs`, and its imports of icons and fonts are kept,
  pointed at `dist/assets`, for the bundler of the application. Muya's types
  are bundled into `index.d.mts` too, which should import nothing: check it
  when bumping Muya.
- The wrapper reaches into Muya's internals in
  [`inline-svg.ts`](packages/typodown/src/inline-svg.ts),
  [`table-tools.ts`](packages/typodown/src/table-tools.ts),
  [`alert-picker.ts`](packages/typodown/src/alert-picker.ts), and the image
  resolver and caret handle guard of `editor.ts`: re-check those when bumping
  Muya.

### The rest of the library

| File                                                       | Role                                                                                                                           |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| [`editor.ts`](packages/typodown/src/editor.ts)             | The `Typodown` class: mounts Muya, wires the shortcuts, themes, raw mode and the chrome. This is the public API surface.       |
| [`inline-svg.ts`](packages/typodown/src/inline-svg.ts)     | Draws inline `<svg>` as an image, by rewriting Muya's inline tokens.                                                           |
| [`alert-picker.ts`](packages/typodown/src/alert-picker.ts) | Completion list of the GFM alert kinds, a Muya UI plugin.                                                                      |
| [`table-tools.ts`](packages/typodown/src/table-tools.ts)   | Keeps Muya's table column toolbar and row handle on the cell holding the caret.                                                |
| [`export.ts`](packages/typodown/src/export.ts)             | Markdown to standalone HTML (used by the app's export-to-HTML/PDF), through Muya's static renderer (sanitized with DOMPurify). |
| [`theme.css`](packages/typodown/src/theme.css)             | Every colour is a `--td-*` variable scoped to `.typodown[data-td-theme="..."]`, mapped onto Muya's own variables.              |
| `toolbar.ts`, `outline.ts`, `search.ts`                    | The floating UI (formatting toolbar, heading outline, find/replace). Plain DOM, no framework, themed by the same variables.    |
| `prefs.ts`                                                 | localStorage-backed UI preferences.                                                                                            |

Raw mode (<kbd>Ctrl</kbd>/<kbd>⌘</kbd>+<kbd>/</kbd>) hides Muya and shows the
markdown in a plain textarea; leaving it loads the text back into Muya.

### How the hosts embed it

Every host does the same thing: `createTypodown(element, options)`. A few options
only exist because embedders differ in what the web platform gives them, and they
are the usual source of "works on the website, broken in the app" bugs:

- `openLink` - `window.open` is a no-op in a Tauri webview; links have to go
  through the opener plugin to reach the system browser.
- `resolveImageSrc` - a relative image path means nothing until you know which
  file is open, so the host resolves it.

Beyond that:

- **VSCode**: [`extension.ts`](apps/typodown-vsx/src/extension.ts) registers a
  `CustomTextEditorProvider` and drives the webview
  ([`webview/main.ts`](apps/typodown-vsx/src/webview/main.ts)) over the typed
  messages in [`protocol.ts`](apps/typodown-vsx/src/protocol.ts). Both halves
  guard against echoing their own edits back at each other.
- **Desktop / Android / PWA**: [`vault.ts`](apps/typodown-app/src/lib/vault.ts)
  holds the open-folder state, and [`tauri.ts`](apps/typodown-app/src/lib/tauri.ts)
  is the seam that makes one frontend serve three targets: it branches on
  `IS_TAURI` between Tauri's filesystem commands and the browser's File System
  Access API. [`graph.ts`](apps/typodown-app/src/lib/graph.ts) derives the link
  graph from the files alone, with pure builders kept testable without Tauri.

## 🏷️ Release

> [!IMPORTANT]
> You must add these repo secrets or the Android build job fails:
>
> - `ANDROID_KEYSTORE_BASE64`: your upload keystore `typodown.jks`, base64-encoded (`base64 -i ~/.keystores/typodown.jks | pbcopy`)
> - `ANDROID_KEYSTORE_PASSWORD`
> - `ANDROID_KEY_ALIAS` (`typodown`)
>
> For Play Store publishing (optional; the release still succeeds without it):
>
> - `PLAY_SERVICE_ACCOUNT_JSON`: the full JSON key of a Google Play service account (see [Publish to Google Play](#-publish-to-google-play) below)
>
> For VSCode extension publishing (optional; each marketplace is skipped when its token is missing, see [Publish the VSCode extension](#-publish-the-vscode-extension) below):
>
> - `VSCE_PAT`: Azure DevOps personal access token for the VSCode Marketplace
> - `OVSX_PAT`: Open VSX access token
>
> The npm package needs **no secret**: it is published with [trusted publishing](#-publish-to-npm) (OIDC).

```sh
vp run release
```

> [!NOTE]
> `vp run release` only checks, bumps, tags and pushes. Nothing is published from your machine: pushing the tag triggers the GitHub Actions workflow ([`release.yml`](.github/workflows/release.yml)), which publishes the npm package, publishes the VSCode extension to the VSCode Marketplace and Open VSX, builds the platform artefacts (desktop app, Android `.apk` + `.aab`, unsigned iOS `.ipa`), attaches the desktop bundles, `.apk`, `.ipa` and `.vsix` to the GitHub release.

You can trigger the release workflow manually (`workflow_dispatch`) for a **dry run**: it builds every artefact and uploads them to the workflow run (no GitHub release, no npm publish, no marketplace publish, no Play Store upload).

### 📦 Publish to npm

`@vemonet/typodown` is published by the _Publish to npm_ job using npm [trusted publishing](https://docs.npmjs.com/trusted-publishers): the job trades its GitHub Actions OIDC token for a short-lived publish credential. There is no `NPM_TOKEN` secret to create or rotate, and npm records [provenance](https://docs.npmjs.com/generating-provenance-statements) automatically.

One-time setup, on the package's page on npmjs.com under _Settings > Trusted publisher_:

| Field            | Value                                                            |
| ---------------- | ---------------------------------------------------------------- |
| Publisher        | GitHub Actions                                                   |
| Repository       | `vemonet/typodown`                                               |
| Workflow file    | `release.yml`                                                    |
| Environment name | _leave empty_ (the job declares no environment)                  |
| Allowed actions  | _Allow npm publish_ only (the workflow does not stage publishes) |

> [!WARNING]
> The workflow file name is part of the credential match, so renaming `release.yml` breaks publishing until the trusted publisher is updated. Same for moving the repo.
>
> If you fill in _Environment name_, you must also add a matching `environment:` to the _Publish to npm_ job, otherwise the OIDC claims will not match and the publish fails to authenticate.

Trusted publishing needs npm >= 11.5.1, which is why the job upgrades npm before publishing: an older npm silently falls back to token auth and fails.

### 🧩 Publish the VSCode extension

The _Build & publish VSCode extension_ job packages the `.vsix` with `vsce` (the same `vsx:build` task you can run locally) and pushes it to both marketplaces. Neither supports OIDC, so unlike npm both need a token secret. Each publish step is skipped when its secret is missing, so the release still succeeds for forks or before the marketplaces are set up.

1. `VSCE_PAT` for the [VSCode Marketplace](https://marketplace.visualstudio.com/manage). On [dev.azure.com](https://dev.azure.com), in the organisation tied to the `vemonet` publisher: _User settings > Personal access tokens > New Token_, with _Organization: All accessible organizations_ and _Scopes: Custom defined > Marketplace > Manage_.
2. `OVSX_PAT` for [Open VSX](https://open-vsx.org). Log in with GitHub, then _Settings > Access Tokens > Generate New Token_. The `vemonet` namespace must exist and the [publisher agreement](https://open-vsx.org/user-settings/extensions) must be signed first.

> [!IMPORTANT]
> An Azure DevOps PAT expires (1 year maximum), so `VSCE_PAT` is the one credential in this setup that does need rotating. A release that fails only on the Marketplace step, with everything else green, is usually an expired PAT.

Both marketplaces reject a version that is already published, so the job checks the extension's version against the tag before uploading anything.

### 🍎 iOS `.ipa` (unsigned)

There is no Apple Developer account behind this repo, so the iOS job builds with `--no-sign`: it generates the Xcode project with `tauri ios init` (`gen/apple` is not committed, unlike `gen/android`, because generating it needs Xcode), archives with `--archive-only` to skip the export step that demands a signing identity, then packages the archive's app bundle as an `.ipa` by hand.

That `.ipa` cannot be installed by double-clicking, it has to be re-signed first, e.g. with [Sideloadly](https://sideloadly.io) or [AltStore](https://altstore.io), or by opening the project in Xcode and running it on a connected device with a free personal team. The job is `continue-on-error`, so an iOS failure never blocks a release.

To ship a properly installable build you need a paid Apple Developer account, and then either `--export-method release-testing` with a certificate + provisioning profile in secrets (devices listed in the profile), or `--export-method app-store-connect` with an App Store Connect API key for TestFlight.

### 🖋️ Sign `.apk`

One time setup: init Android Studio, enable NDK and CLI in Settings > Android SDK

```sh
export JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home"
export PATH="$JAVA_HOME/bin:$PATH"
```

To sign the Android `.apk`, generate a keystore:

```sh
mkdir -p ~/.keystores
keytool -genkey -v -keystore ~/.keystores/typodown.jks -keyalg RSA -keysize 2048 -validity 10000 -alias typodown
```

Create `apps/typodown-app/src-tauri/gen/android/keystore.properties`:

```sh
storeFile=/Users/you/.keystores/typodown.jks
storePassword=password
keyPassword=password
keyAlias=typodown
```

### ▶️ Publish to Google Play

The Play Store distributes the `.aab` (Android App Bundle). The release workflow signs it with the upload keystore and uploads it to the internal testing track via the Play Developer API; you then promote it to production from the Play Console. One-time setup:

1. Create the app in the [Play Console](https://play.google.com/console/), using the package name `io.github.vemonet.typodown` (it must match `bundle.identifier` in [`tauri.conf.json`](apps/typodown-app/src-tauri/tauri.conf.json)).
2. Do the first upload manually: the Play Developer API cannot create an app or its first release. Build a bundle locally (`vp run app:aab`) and upload `app-universal-release.aab` under _Testing > Internal testing > Create new release_, then complete the store listing, content rating, data-safety and target-audience forms until the app is in a releasable state. Later releases are automated.
3. Enrol in [Play App Signing](https://support.google.com/googleplay/android-developer/answer/9842756) (the default for new apps). You upload bundles signed with the _upload key_ (our `typodown.jks`), and Google re-signs them with the managed _app signing key_. Keep `typodown.jks` safe, it is how the workflow authenticates uploads.
4. Create a service account for CI:
   - In [Google Cloud Console](https://console.cloud.google.com/) create a service account and a JSON key for it.
   - In the Play Console under _Users and permissions > Invite new users_, add the service account email and grant it access to this app with the _Release to testing tracks_ (and _Manage production releases_ if you later automate promotion) permissions.
   - Add the JSON key file's contents as the `PLAY_SERVICE_ACCOUNT_JSON` repo secret.

**Versioning**: Play requires a unique, increasing `versionCode` for every upload. Tauri derives it from the `version` in [`tauri.conf.json`](apps/typodown-app/src-tauri/tauri.conf.json) as `major * 1000000 + minor * 1000 + patch` (so `0.1.0` -> `1000`, `0.1.1` -> `1001`). The workflow syncs that `version` to the release tag automatically, so just make sure each release tag is a higher semver than the last.

**Releasing**: Tag a release as usual (`vp run release`). Once the workflow finishes the new build appears on the internal track in the Play Console: open the release there and promote it to production (or to a closed/open testing track) when you are ready to ship. To change the default track the workflow targets, edit the `track:` field in the _Publish to Google Play_ step of [`release.yml`](.github/workflows/release.yml).
