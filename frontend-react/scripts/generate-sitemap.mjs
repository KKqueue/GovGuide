// Writes public/sitemap.xml from the published service files, so search engines can find every
// service page. Runs before each build ("prebuild"). If the content folder is not available it
// leaves the committed sitemap as it is rather than failing the build.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SITE_URL = "https://govguide.pages.dev";
const here = path.dirname(fileURLToPath(import.meta.url));
const contentDir = path.resolve(here, "../../content/services");
const target = path.resolve(here, "../public/sitemap.xml");

try {
  const pages = [{ loc: `${SITE_URL}/` }, { loc: `${SITE_URL}/services` }];
  for (const file of fs.readdirSync(contentDir).filter((name) => name.endsWith(".json")).sort()) {
    const service = JSON.parse(fs.readFileSync(path.join(contentDir, file), "utf8"));
    if (!service.serviceCode) continue;
    const checked = service.review?.lastVerifiedDate;
    pages.push({
      // Same address the site's own links use.
      loc: `${SITE_URL}/service/${service.serviceCode.toLowerCase()}`,
      lastmod: /^\d{4}-\d{2}-\d{2}$/.test(checked || "") ? checked : null,
    });
  }
  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...pages.map((page) => `  <url><loc>${page.loc}</loc>${page.lastmod ? `<lastmod>${page.lastmod}</lastmod>` : ""}</url>`),
    "</urlset>",
    "",
  ].join("\n");
  fs.writeFileSync(target, xml);
  console.log(`sitemap.xml: ${pages.length} pages`);
} catch (error) {
  console.warn(`sitemap.xml left unchanged (${error.message})`);
}
