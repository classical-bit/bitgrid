import { mkdirSync, readFileSync, writeFileSync, copyFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync, brotliCompressSync } from "node:zlib";
import { build } from "esbuild";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const srcPath = resolve(root, "src/bitgrid.js");
const dtsPath = resolve(root, "src/bitgrid.d.ts");
const distDir = resolve(root, "dist");
const MAX_GZIP_BYTES = 3072; // 3 KB hard budget

const pkg = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"));
const banner = `/*! bitgrid v${pkg.version} | MIT License | classical bit */`;

function toUMD(esmSource) {
  const body = esmSource
    .replace(/\bexport\s+function\s+createBitGrid\b/, "function createBitGrid")
    .replace(/\bexport\s+default\s+createBitGrid\s*;?/, "")
    .trim();

  return `(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else if (typeof define === "function" && define.amd) {
    define(factory);
  } else {
    root.BitGrid = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";
${body
  .split("\n")
  .map((line) => (line ? "  " + line : line))
  .join("\n")}
  return { createBitGrid };
});`;
}

function formatBytes(bytes) {
  return `${(bytes / 1024).toFixed(2)} KB (${bytes} B)`;
}

mkdirSync(distDir, { recursive: true });

const rawESM = readFileSync(srcPath, "utf8");
const rawUMD = toUMD(rawESM);

const esmBuild = await build({
  entryPoints: [srcPath],
  bundle: true,
  write: false,
  format: "esm",
  target: "esnext",
  minify: true,
  legalComments: "none",
});
const minESM = esmBuild.outputFiles[0].text;
const exportPattern = /export\{(\w+) as createBitGrid,\w+ as default\};?\s*$/;
if (!exportPattern.test(minESM)) {
  throw new Error("Unexpected esbuild export format; cannot wrap UMD bundle");
}
const minUMDBody = minESM.replace(exportPattern, "return{createBitGrid:$1};");
const minUMD = `((r,e)=>typeof module<"u"?module.exports=e:typeof define<"u"&&define.amd?define(()=>e):r.BitGrid=e)(globalThis,(()=>{${minUMDBody}})());`;

writeFileSync(resolve(distDir, "bitgrid.mjs"), `${banner}\n${rawESM}`);
writeFileSync(resolve(distDir, "bitgrid.min.mjs"), minESM);
writeFileSync(resolve(distDir, "bitgrid.umd.js"), `${banner}\n${rawUMD}\n`);
writeFileSync(resolve(distDir, "bitgrid.min.js"), minUMD);
copyFileSync(dtsPath, resolve(distDir, "bitgrid.d.ts"));

const bundles = [
  ["dist/bitgrid.min.mjs", minESM],
  ["dist/bitgrid.min.js", minUMD],
];

let failed = false;
console.log("bitgrid build complete:\n");
for (const [label, content] of bundles) {
  const buf = Buffer.from(content, "utf8");
  const gzipBytes = gzipSync(buf, { level: 9 }).length;
  const brotliBytes = brotliCompressSync(buf).length;
  const ok = gzipBytes <= MAX_GZIP_BYTES;
  if (!ok) failed = true;
  console.log(
    `  ${ok ? "PASS" : "FAIL"}  ${label}\n` +
      `        raw: ${formatBytes(buf.length)} | gzip: ${formatBytes(gzipBytes)} | brotli: ${formatBytes(brotliBytes)}`
  );
}

console.log(`\nBudget: ${formatBytes(MAX_GZIP_BYTES)} gzipped`);
if (failed) {
  console.error("\nError: bundle exceeds 3 KB gzipped budget!");
  process.exit(1);
}
