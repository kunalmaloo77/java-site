// Runs after `next build`: lists the prerendered pages and static files for the offline cache.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const version = readFileSync(".next/BUILD_ID", "utf8").trim();
const { routes } = JSON.parse(readFileSync(".next/prerender-manifest.json", "utf8"));
const pages = Object.keys(routes).filter((r) => r === "/" || r === "/interview" || /^\/modules\/[^[\]]+$/.test(r));
if (pages.length < 3) throw new Error(`build-sw: expected prerendered pages, found ${pages.join(", ") || "none"}`);

const staticDir = ".next/static";
const assets = readdirSync(staticDir, { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile() && !f.name.endsWith(".map"))
  .map((f) => `/_next/static/${path.relative(staticDir, path.join(f.parentPath, f.name)).split(path.sep).join("/")}`);
assets.push("/manifest.webmanifest", "/icon-192.png", "/icon-512.png");

const sw = readFileSync("scripts/sw.template.js", "utf8")
  .replace("__VERSION__", version)
  .replace("__PAGES__", JSON.stringify(pages))
  .replace("__ASSETS__", JSON.stringify(assets));
writeFileSync("public/sw.js", sw);
console.log(`build-sw: ${pages.length} pages, ${assets.length} assets`);
