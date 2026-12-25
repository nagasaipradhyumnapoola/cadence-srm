/** Copies the PDF reader's worker, fonts and image decoders to apps/web/public/pdfjs. Runs before dev and build. */
import { cpSync, mkdirSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const webRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "apps", "web");
const source = dirname(createRequire(join(webRoot, "package.json")).resolve("pdfjs-dist/package.json"));
const target = join(webRoot, "public", "pdfjs");

rmSync(target, { recursive: true, force: true });
mkdirSync(target, { recursive: true });
cpSync(join(source, "legacy", "build", "pdf.worker.min.mjs"), join(target, "pdf.worker.min.mjs"));
for (const folder of ["wasm", "cmaps", "standard_fonts"]) cpSync(join(source, folder), join(target, folder), { recursive: true });
