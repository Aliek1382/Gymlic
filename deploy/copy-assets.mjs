// `next build` writes out/, but the two files beside it are ours, not Next's:
// .htaccess is what makes /join/<code> invite links work on Apache, and
// serve.json repeats that one rule for `npm run preview`.
//
// This was a `cp` in the build script until the first Windows deploy, where
// cmd.exe has no cp. The documented deploy path is Windows, so the copy has to
// run the same on both -- and a build that quietly finishes without .htaccess
// would ship a site whose invite links all 404.
import { copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";

// npm runs scripts from the directory holding package.json, so these are
// relative to the project root.
for (const name of [".htaccess", "serve.json"]) {
  copyFileSync(`deploy/${name}`, `out/${name}`);
}

// Only static app shells. API URLs and account data never enter this manifest.
const offlineRoutes = [
  ["/", "shared"],
  ["/dashboard/", "shared"],
  ["/messages/", "chat"],
  ["/classes/", "club"],
  ["/workout/", "athlete"],
  ["/nutrition/", "athlete"],
  ["/progress/", "athlete"],
  ["/questionnaires/", "athlete"],
  ["/athletes/", "trainer"],
  ["/athletes/offline/", "trainer"],
];
// Turbopack also lists dynamically imported chunks inside the entry chunks.
const staticAsset = /(?:\/_next\/)?(static\/(?:chunks|media)\/[\w./-]+\.(?:js|css|woff2))\b/g;
const references = new Map();
function assetsIn(file) {
  if (!references.has(file)) {
    const source = readFileSync(file, "utf8");
    references.set(file, [...source.matchAll(staticAsset)].map((match) => `/_next/${match[1]}`));
  }
  return references.get(file);
}

const shells = offlineRoutes.map(([route, audience]) => {
  const assets = new Set();
  const collect = (asset) => {
    if (assets.has(asset) || !existsSync(`out${asset}`)) return;
    assets.add(asset);
    if (/\.(js|css)$/.test(asset)) assetsIn(`out${asset}`).forEach(collect);
  };
  assetsIn(`out${route}index.html`).forEach(collect);
  assetsIn(`out${route}index.txt`).forEach(collect);
  return { route, audience, assets: [...assets] };
});
const worker = readFileSync("public/sw.js", "utf8");
writeFileSync("out/sw.js", `self.GYMLIC_OFFLINE_SHELLS = ${JSON.stringify(shells)};\n${worker}`);
