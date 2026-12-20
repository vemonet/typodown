import { createRequire } from "node:module";
import { dirname } from "node:path";
import { defineConfig } from "vite-plus";

// Muya's `lib` folder, wherever npm installed it (hoisted to the root or not).
const muyaLib = dirname(createRequire(import.meta.url).resolve("@muyajs/core/lib/core.css"));

// Muya imports its icons and fonts as files, for the bundler of an application
// to turn into URLs. Keep those imports, pointed at the copies in dist/assets.
const muyaAssets = {
  name: "muya-assets",
  resolveId(source: string) {
    const asset = /\/(assets\/(?:icons|fonts)\/[^/]+)$/.exec(source);
    return asset ? { id: `./${asset[1]}`, external: true } : null;
  },
};

export default defineConfig({
  base: process.env.DEMO_BASE ?? "/",
  server: {
    port: 5183,
    strictPort: true,
  },
  build: {
    outDir: "dist-demo",
    emptyOutDir: true,
  },
  pack: [
    // ESM bundle. Muya is a devDependency, so it is bundled in, with the chunks
    // it loads on demand (code languages, diagrams). Its stylesheet is inlined
    // into dist/style.css, and the fonts and icons both point to are copied along.
    {
      entry: ["src/index.ts", "src/theme.css"],
      dts: { generator: "tsgo" },
      exports: true,
      // For browsers: keeps Node's `require` out of the code bundled from Muya.
      platform: "browser",
      fixedExtension: true,
      // Muya's types are bundled too, with those of its dependencies they use.
      // The declarations of fast-diff are CommonJS, which cannot be bundled.
      // Nothing in the exported types uses them: declared free of side effects,
      // its import is dropped, where a bare `import "fast-diff"` would be left.
      deps: { onlyBundle: false, dts: { neverBundle: ["fast-diff"] } },
      inputOptions: { treeshake: { moduleSideEffects: (id) => id !== "fast-diff" } },
      plugins: [muyaAssets],
      copy: [{ from: `${muyaLib}/assets`, to: "dist" }],
    },
  ],
  lint: {
    options: {
      typeAware: true,
      typeCheck: true,
    },
  },
  fmt: {},
});
