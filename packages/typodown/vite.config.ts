import { defineConfig } from "vite-plus";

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
    // ESM bundle. Muya stays an external dependency; its stylesheet is inlined
    // into dist/style.css, so the fonts and icons it points to are copied along.
    {
      entry: ["src/index.ts", "src/theme.css"],
      dts: {
        tsgo: true,
      },
      exports: true,
      copy: [{ from: "../../node_modules/@muyajs/core/lib/assets", to: "dist" }],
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
