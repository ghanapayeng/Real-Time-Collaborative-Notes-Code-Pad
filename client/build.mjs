import { build } from "esbuild";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
process.chdir(fileURLToPath(new URL(".", import.meta.url)));
const result = await build({
  absWorkingDir: process.cwd(),
  entryPoints: ["main.jsx"],
  write: false,
  bundle: true,
  mainFields: ["main", "module"],
  minify: true,
  define: { "process.env.NODE_ENV": '"production"' },
  legalComments: "inline",
  target: "es2022",
});
const css = readFileSync("style.css", "utf8");
const script = result.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");
const licenses = [
  "vendor/marked/LICENSE.md",
  "vendor/dompurify/LICENSE",
  "vendor/highlight.js/LICENSE",
  "node_modules/lucide-react/LICENSE",
  "node_modules/fflate/LICENSE",
  "node_modules/react/LICENSE",
  "node_modules/react-dom/LICENSE",
  "node_modules/scheduler/LICENSE",
]
  .map((name) => name + "\n" + readFileSync(name, "utf8"))
  .join("\n")
  .replaceAll("<", "&lt;");
const html =
  '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>PymSpace · Shared pad</title><style>' +
  css +
  '</style><body><div id="root"></div><template>' +
  licenses +
  "</template><script>" +
  script +
  "</script></body></html>";
writeFileSync("index.html", html);
console.log(
  "Built standalone client/index.html",
  Buffer.byteLength(html),
  "bytes",
);
