import { mkdirSync, readFileSync, writeFileSync, copyFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync, brotliCompressSync } from "node:zlib";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const srcPath = resolve(root, "src/bitgrid.js");
const dtsPath = resolve(root, "src/bitgrid.d.ts");
const distDir = resolve(root, "dist");
const MAX_GZIP_BYTES = 3072; // 3 KB hard budget

const pkg = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"));
const banner = `/*! bitgrid v${pkg.version} | MIT */`;

/**
 * Minimal lexer-based JS minifier (zero dependencies).
 * Strips comments and redundant whitespace while preserving strings,
 * template literals, and regex literals.
 */
function minifyJS(code) {
  let out = "";
  let i = 0;
  const len = code.length;
  let lastSig = "";

  const isIdent = (ch) => /[a-zA-Z0-9_$]/.test(ch);
  const canStartRegex = () =>
    !lastSig || "([{:;,=!?&|+-*%^~<>".includes(lastSig) ||
    /(?:return|throw|case|in|of|typeof|void|delete|new|else|do)$/.test(
      out.slice(-8)
    );

  function readQuoted(quote) {
    let s = code[i++];
    while (i < len) {
      const ch = code[i++];
      s += ch;
      if (ch === "\\" && i < len) s += code[i++];
      else if (ch === quote) break;
    }
    return s;
  }

  function readRegex() {
    let s = code[i++];
    let inClass = false;
    while (i < len) {
      const ch = code[i++];
      s += ch;
      if (ch === "\\" && i < len) s += code[i++];
      else if (ch === "[") inClass = true;
      else if (ch === "]") inClass = false;
      else if (ch === "/" && !inClass) break;
    }
    while (i < len && /[a-z]/i.test(code[i])) s += code[i++];
    return s;
  }

  function readTemplate() {
    let s = code[i++]; // opening backtick
    while (i < len) {
      const ch = code[i];
      if (ch === "\\" && i + 1 < len) {
        s += ch + code[i + 1];
        i += 2;
      } else if (ch === "`") {
        s += code[i++];
        break;
      } else if (ch === "$" && code[i + 1] === "{") {
        s += "${";
        i += 2;
        let depth = 1;
        while (i < len && depth > 0) {
          const c = code[i];
          if (c === "'" || c === '"') s += readQuoted(c);
          else if (c === "`") s += readTemplate();
          else if (c === "{") {
            depth++;
            s += code[i++];
          } else if (c === "}") {
            depth--;
            s += code[i++];
          } else {
            s += code[i++];
          }
        }
      } else {
        s += code[i++];
      }
    }
    return s;
  }

  while (i < len) {
    const ch = code[i];
    const next = code[i + 1];

    // Line comment
    if (ch === "/" && next === "/") {
      i += 2;
      while (i < len && code[i] !== "\n") i++;
      continue;
    }
    // Block comment
    if (ch === "/" && next === "*") {
      i += 2;
      while (i < len && !(code[i] === "*" && code[i + 1] === "/")) i++;
      i += 2;
      continue;
    }
    // Strings / template / regex
    if (ch === "'" || ch === '"') {
      out += readQuoted(ch);
      lastSig = ch;
      continue;
    }
    if (ch === "`") {
      out += readTemplate();
      lastSig = "`";
      continue;
    }
    if (ch === "/" && canStartRegex()) {
      out += readRegex();
      lastSig = "/";
      continue;
    }
    // Whitespace
    if (/\s/.test(ch)) {
      let hadNewline = false;
      while (i < len && /\s/.test(code[i])) {
        if (code[i] === "\n") hadNewline = true;
        i++;
      }
      const prev = out[out.length - 1] || "";
      const upcoming = code[i] || "";
      if (!prev || !upcoming) continue;
      if (isIdent(prev) && isIdent(upcoming)) {
        out += " ";
      } else if ((prev === "+" && upcoming === "+") || (prev === "-" && upcoming === "-")) {
        out += " ";
      } else if (hadNewline && !";{},()[]".includes(prev) && !";{},()[]".includes(upcoming) && !"=?:.&|+-*/<>".includes(upcoming) && !"=?:.&|+-*/<>".includes(prev)) {
        out += "\n";
      }
      continue;
    }

    out += code[i++];
    lastSig = ch;
  }

  return out.trim();
}

function toUMD(esmSource) {
  const body = esmSource
    .replace(/\bexport\s+function\s+createBitGrid\b/, "function createBitGrid")
    .replace(/\bexport\s+default\s+createBitGrid\s*;?/, "")
    .trim();

  return `((r,e)=>typeof module<"u"?module.exports=e:typeof define<"u"&&define.amd?define(()=>e):r.BitGrid=e)(globalThis,(()=>{${body};return{createBitGrid}})())`;
}

function fmtBytes(n) {
  return `${(n / 1024).toFixed(2)} KB (${n} B)`;
}

mkdirSync(distDir, { recursive: true });

const rawESM = readFileSync(srcPath, "utf8");
const rawUMD = toUMD(rawESM);
const minESM = `${minifyJS(rawESM)}\n`;
const minUMD = `${minifyJS(rawUMD)}\n`;

writeFileSync(resolve(distDir, "bitgrid.mjs"), `${banner}\n${rawESM}`);
writeFileSync(resolve(distDir, "bitgrid.min.mjs"), minESM);
writeFileSync(resolve(distDir, "bitgrid.umd.js"), `${banner}\n${rawUMD}\n`);
writeFileSync(resolve(distDir, "bitgrid.min.js"), minUMD);
copyFileSync(dtsPath, resolve(distDir, "bitgrid.d.ts"));

const files = [
  ["dist/bitgrid.min.mjs", minESM],
  ["dist/bitgrid.min.js", minUMD],
];

let failed = false;
console.log("bitgrid build complete:\n");
for (const [label, content] of files) {
  const buf = Buffer.from(content, "utf8");
  const gz = gzipSync(buf, { level: 9 }).length;
  const br = brotliCompressSync(buf).length;
  const ok = gz <= MAX_GZIP_BYTES;
  if (!ok) failed = true;
  console.log(
    `  ${ok ? "PASS" : "FAIL"}  ${label}\n` +
      `        raw: ${fmtBytes(buf.length)} | gzip: ${fmtBytes(gz)} | brotli: ${fmtBytes(br)}`
  );
}

console.log(`\nBudget: ${fmtBytes(MAX_GZIP_BYTES)} gzipped`);
if (failed) {
  console.error("\nError: bundle exceeds 3 KB gzipped budget!");
  process.exit(1);
}
