// Writes this build's files into dist/sw.js after each build ("postbuild"), so the service worker saves all of them
// when it installs and any page opens offline later, not only the pages already visited.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PLACEHOLDER = "const BUILD_FILES = [];";

export function withBuildFiles(worker, files) {
  if (!worker.includes(PLACEHOLDER)) throw new Error(`sw.js has no "${PLACEHOLDER}" to fill in`);
  return worker.replace(PLACEHOLDER, () => `const BUILD_FILES = ${JSON.stringify(files)};`);
}

// The product page's 3D street film is one large file that only some browsers ever load (the rest play the drawn
// film), so it is not saved ahead of time. The service worker still keeps it the first time a browser fetches it.
const LOADED_ON_DEMAND = /^street3d-/;

export function buildFiles(names) {
  return names
    .filter((name) => /\.(js|css)$/.test(name) && !LOADED_ON_DEMAND.test(name))
    .sort()
    .map((name) => `/assets/${name}`);
}

function run() {
  const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../dist");
  const files = buildFiles(fs.readdirSync(path.join(dist, "assets")));
  const target = path.join(dist, "sw.js");
  fs.writeFileSync(target, withBuildFiles(fs.readFileSync(target, "utf8"), files));
  console.log(`sw.js: ${files.length} files saved for offline use`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) run();
