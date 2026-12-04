import { translateJapanese } from "./src/i18n/index.js";
import { build, context } from "esbuild";

const options = {
  entryPoints: { editor: "src/editor.jsx", index: "public/index.html" },
  jsx: "automatic",
  define: { "process.env.NODE_ENV": JSON.stringify(process.argv.includes("--serve") ? "development" : "production") },
  loader: { ".html": "copy" },
  outdir: "dist",
  bundle: true,
  target: "es2022",
  format: "iife",
  legalComments: "eof",
};
if (process.argv.includes("--serve")) {
  const ctx = await context(options);
  await ctx.watch();
  const { port } = await ctx.serve({ host: "127.0.0.1", port: 5173, servedir: "dist" });
  console.log(translateJapanese("app.devServer", { url: "http://127.0.0.1:" + port }));
} else {
  await build(options);
}
