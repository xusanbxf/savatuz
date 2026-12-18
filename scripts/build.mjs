// Build step for Vercel (free): copies the static site into dist/ and
// pre-compiles index.html's <script type="text/babel"> blocks, so phones no
// longer download Babel (about 3 MB) and compile the whole app on every visit.
// index.html in the repo stays the editable source; only dist/ changes.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import * as esbuild from "esbuild";
import { createRequire } from "node:module";
const Babel = createRequire(import.meta.url)("@babel/standalone");

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const out = path.join(root, "dist");
// Server code (api, lib, supabase) and config stay out of the public site.
const SKIP = new Set(["node_modules", ".git", "dist", "api", "lib", "supabase", "scripts", ".vercel", "package.json", "package-lock.json", "vercel.json"]);

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out);
for (const name of fs.readdirSync(root)) {
  if (SKIP.has(name) || name.startsWith(".")) continue;
  fs.cpSync(path.join(root, name), path.join(out, name), { recursive: true });
}

const BABEL_TAG = /\s*<script src="https:\/\/unpkg\.com\/@babel\/standalone@[^"]+"[^>]*><\/script>/;
const BLOCK = /<script type="text\/babel">([\s\S]*?)<\/script>/g;

let html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const blocks = [...html.matchAll(BLOCK)].map((m) => m[1]);
if (!blocks.length || !BABEL_TAG.test(html)) throw new Error("index.html: babel blocks or babel script tag not found");

// Same transform the browser ran (Babel standalone's defaults for text/babel:
// presets react + env, its three default plugins), one block at a time, so
// the code behaves exactly as before; then joined in order and minified.
const parts = blocks.map((code, i) => Babel.transform(code, {
  filename: "app-" + (i + 1) + ".js",
  presets: ["react", "env"],
  plugins: ["transform-class-properties", "transform-object-rest-spread", "transform-flow-strip-types"],
}).code);
const res = await esbuild.transform(parts.join("\n;\n"), { loader: "js", minify: true, target: "es5", legalComments: "none", charset: "utf8" });
const hash = crypto.createHash("sha256").update(res.code).digest("hex").slice(0, 10);
fs.mkdirSync(path.join(out, "assets"), { recursive: true });
const file = `assets/app.${hash}.js`;
fs.writeFileSync(path.join(out, file), res.code);

let first = true;
html = html.replace(BLOCK, () => (first ? ((first = false), `<script src="/${file}"></script>`) : ""));
html = html.replace(BABEL_TAG, "");
// React from our own domain instead of unpkg (one less connection, long cache).
for (const [pkg, f] of [["react", "react.production.min.js"], ["react-dom", "react-dom.production.min.js"]]) {
  const src = fs.readFileSync(path.join(root, "node_modules", pkg, "umd", f));
  const h = crypto.createHash("sha256").update(src).digest("hex").slice(0, 10);
  const name = `assets/${f.replace(/\.js$/, "")}.${h}.js`;
  fs.writeFileSync(path.join(out, name), src);
  const url = new RegExp(`https://unpkg\\.com/${pkg}@[^/"]+/umd/${f.replace(/\./g, "\\.")}`, "g");
  if (!url.test(html)) throw new Error("index.html: " + pkg + " script tag not found");
  html = html.replace(url, "/" + name);
}
html = html.replace(/ crossorigin="anonymous"(?=><\/script>)/g, "").replace(/(<link rel="preload" href="\/assets\/[^"]+" as="script") crossorigin \/>/g, "$1 />");
fs.writeFileSync(path.join(out, "index.html"), html);
console.log(`built ${file} (${(res.code.length / 1024).toFixed(0)} KB from ${blocks.length} blocks)`);
