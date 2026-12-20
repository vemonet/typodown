// Bundles the extension with esbuild:
//   - the extension host (Node, CommonJS, `vscode` left external)
//   - the webview (browser, ESM, with the Typodown editor + theme inlined)
import { cpSync, readFileSync } from "node:fs";
import esbuild from "esbuild";

const watch = process.argv.includes("--watch");
const production = process.argv.includes("--production");

const common = {
  bundle: true,
  minify: production,
  sourcemap: !production,
  logLevel: "info",
};

const host = {
  ...common,
  entryPoints: ["src/extension.ts"],
  outfile: "dist/extension.js",
  platform: "node",
  format: "cjs",
  target: "node18",
  external: ["vscode"],
};

// Muya, bundled in the library, holds a Unicode case folding table whose keys
// are bare characters. esbuild rejects those newer than its Unicode tables:
// quote them.
const quoteUnicodeKeys = {
  name: "quote-unicode-keys",
  setup(build) {
    build.onLoad({ filter: /[\\/]typodown[\\/]dist[\\/]index\.mjs$/ }, (args) => ({
      contents: readFileSync(args.path, "utf8").replace(/^(\s*)(\P{ASCII}+): "/gmu, '$1"$2": "'),
      loader: "js",
    }));
  },
};

const webview = {
  ...common,
  plugins: [quoteUnicodeKeys],
  entryPoints: ["src/webview/main.ts"],
  outfile: "dist/webview.js",
  platform: "browser",
  format: "esm",
  target: "es2020",
  // Import the theme stylesheet as a string so it can be injected inline, and
  // inline the small PNG icons Muya imports from its modules. The fonts are
  // those Muya's own HTML export embeds, which Typodown does not use.
  loader: { ".css": "text", ".png": "dataurl", ".woff2": "empty" },
};

// Fonts and icons referenced by the editor stylesheet (see webview/main.ts).
cpSync("../../packages/typodown/dist/assets", "dist/assets", { recursive: true });

if (watch) {
  const ctxs = await Promise.all([esbuild.context(host), esbuild.context(webview)]);
  await Promise.all(ctxs.map((c) => c.watch()));
  console.log("esbuild: watching...");
} else {
  await Promise.all([esbuild.build(host), esbuild.build(webview)]);
}
