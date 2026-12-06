// Writes one real page per service after each build ("postbuild"): dist/service/<code>.html, which Cloudflare
// Pages serves at /service/<code>. Link previews (WhatsApp, X, Facebook) and search engines that do not run the
// app still get that service's own title, description, address and a readable summary. The app starts on it as
// on any page and draws over the summary. If the content folder is not available it writes nothing, and every
// service address gets the app's shared page as before.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SITE_URL = "https://govguide.pages.dev";
const SITE_NAME = "Government Guide";

// Service files hold some text as a plain string and some as { en: ... }.
const text = (value) => (typeof value === "string" ? value : value?.en || "");

export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

// A function replacement, so a "$" in service text is never read as a pattern.
function replaceOnce(html, pattern, replacement, what) {
  if (!pattern.test(html)) throw new Error(`index.html has no ${what} to set for the service pages`);
  return html.replace(pattern, () => replacement);
}

function list(title, items) {
  return items.length ? `<h2>${title}</h2><ul>${items.map((item) => `<li>${item}</li>`).join("")}</ul>` : "";
}

export function servicePage(template, service) {
  const address = `${SITE_URL}/service/${service.serviceCode.toLowerCase()}`;
  const name = text(service.name) || service.serviceCode;
  const title = `${name} — ${SITE_NAME}`;
  // Same wording the app sets once it starts (pages/ServiceDetail.jsx).
  const description = text(service.description)
    || `Complete requirements, fees, and documents needed for ${name}, with links to the official sources.`;
  const authority = text(service.authority);

  const structured = {
    "@context": "https://schema.org",
    "@type": "GovernmentService",
    name,
    description,
    url: address,
    ...(authority && { provider: { "@type": "GovernmentOrganization", name: authority } }),
    areaServed: { "@type": "Country", name: "India" },
  };
  const claims = (items) => (items || []).map((item) => text(item?.claim)).filter(Boolean).map(escapeHtml);
  const summary = [
    `<h1>${escapeHtml(name)}</h1>`,
    `<p>${escapeHtml(description)}</p>`,
    authority && `<p>${escapeHtml(authority)}</p>`,
    list("What you need", claims(service.requirements)),
    list("Fees", claims(service.fees)),
    list("Processing time", claims([service.processingTime])),
    list("Official sources", (service.sources || [])
      .filter((source) => /^https?:\/\//.test(source.url || ""))
      .map((source) => `<a href="${escapeHtml(source.url)}" rel="noopener">${escapeHtml(text(source.title) || source.url)}</a>`)),
  ].filter(Boolean).join("");

  let html = replaceOnce(template, /<title>[^<]*<\/title>/, `<title>${escapeHtml(title)}</title>`, "<title>");
  for (const [attribute, key, value] of [
    ["name", "description", description],
    ["property", "og:title", title],
    ["property", "og:description", description],
    ["name", "twitter:title", title],
    ["name", "twitter:description", description],
  ]) {
    html = replaceOnce(html, new RegExp(`<meta ${attribute}="${key}" content="[^"]*"`), `<meta ${attribute}="${key}" content="${escapeHtml(value)}"`, key);
  }
  html = replaceOnce(html, /<\/head>/, [
    // The app keeps these two up to date (src/App.jsx) once it starts.
    `<link rel="canonical" href="${address}" />`,
    `<meta property="og:url" content="${address}" />`,
    `<script type="application/ld+json">${JSON.stringify(structured).replace(/</g, "\\u003c")}</script>`,
    "</head>",
  ].join("\n"), "</head>");
  return replaceOnce(html, /<div id="root"><\/div>/, `<div id="root"><main>${summary}</main></div>`, `<div id="root">`);
}

function run() {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const contentDir = path.resolve(here, "../../content/services");
  const dist = path.resolve(here, "../dist");
  let files;
  try {
    files = fs.readdirSync(contentDir).filter((name) => name.endsWith(".json")).sort();
  } catch (error) {
    console.warn(`service pages not written (${error.message})`);
    return;
  }
  const template = fs.readFileSync(path.join(dist, "index.html"), "utf8");
  fs.mkdirSync(path.join(dist, "service"), { recursive: true });
  let written = 0;
  for (const file of files) {
    const service = JSON.parse(fs.readFileSync(path.join(contentDir, file), "utf8"));
    if (!service.serviceCode) continue;
    fs.writeFileSync(path.join(dist, "service", `${service.serviceCode.toLowerCase()}.html`), servicePage(template, service));
    written++;
  }
  console.log(`service pages: ${written}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) run();
