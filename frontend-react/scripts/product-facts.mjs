// Real numbers and a few real facts for the product page (/), read from the content files when the site is built
// or served, so nothing on that page is typed in by hand. New states merged into content/states show up at the next
// build with no code change. Only counts, names, amounts and web addresses reach the page: the researchers' quotes
// and evidence stay on the server. If the content folder cannot be read, the page gets null and hides these parts.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { INDIAN_STATES } from "../src/i18n/states.js";
import { getServiceNameHi } from "../src/i18n/serviceNames.js";
import { getRequirementNameHi } from "../src/i18n/requirementNames.js";

const here = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_CONTENT_DIR = path.resolve(here, "../../content");

// The services the page shows working. Chosen for being familiar; every fact shown is read from their files.
export const HERO_SERVICE = "PASSPORT_FRESH_ORDINARY";
export const STATE_SERVICE = "CASTE_CERTIFICATE";

const OFFICIAL_HOST = /(^|\.)(gov\.in|nic\.in)$/i;

const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
const text = (value) => (typeof value === "string" ? value : value?.en || "");
const hostOf = (url) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
};

const EXPAND = { POI: "proof of identity", POA: "proof of address", DOB: "date of birth", NOC: "no objection certificate" };
const KEEP_UPPER = new Set(["PAN", "OTP", "ID", "PSK", "SC", "ST", "OBC"]);

// PASSPORT_REQ_PROOF_OF_DOB -> "Proof of date of birth"
export function requirementLabel(code) {
  const words = code.replace(/^.*?_REQ_/, "").split("_").filter(Boolean).map((word) => {
    const upper = word.toUpperCase();
    if (EXPAND[upper]) return EXPAND[upper];
    if (KEEP_UPPER.has(upper)) return upper;
    return word.toLowerCase();
  });
  const label = words.join(" ");
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function factCount(version) {
  return (version.apply || []).length + (version.fees || []).length + (version.office ? 1 : 0) + (version.timeLimit ? 1 : 0);
}

function heroShowcase(service) {
  if (!service) return null;
  const sources = new Map((service.sources || []).map((source) => [source.sourceCode, source]));
  const hostFor = (refs) => hostOf(sources.get((refs || [])[0])?.url || "") || hostOf(service.sources?.[0]?.url || "");
  const fee = (service.fees || []).filter((f) => f.amount != null && f.category === "GOVERNMENT_FEE").sort((a, b) => a.amount - b.amount)[0];
  const time = service.processingTime;
  const documents = (service.requirements || [])
    .filter((r) => r.kind === "MANDATORY" && !/FEE|APPOINTMENT|VERIFICATION|FORM/.test(r.requirementCode))
    .slice(0, 4)
    .map((r) => ({ code: r.requirementCode, en: requirementLabel(r.requirementCode), hi: getRequirementNameHi(r.requirementCode) || null, host: hostFor(r.sourceRefs) }));
  return {
    code: service.serviceCode,
    name: { en: text(service.name), hi: getServiceNameHi(service.serviceCode) || null },
    fee: fee ? { amount: fee.amount, host: hostFor(fee.sourceRefs) } : null,
    time: time?.maximumDuration ? { max: time.maximumDuration, unit: time.unit, host: hostFor(time.sourceRefs) } : null,
    documents,
    checkedOn: service.review?.lastVerifiedDate || null,
    application: hostOf(service.officialLinks?.application || ""),
    sourceHosts: [...new Set((service.sources || []).map((s) => hostOf(s.url || "")).filter((h) => h && OFFICIAL_HOST.test(h)))],
  };
}

function stateShowcase(states, service) {
  if (!service) return null;
  const serviceCode = service.serviceCode;
  const byState = {};
  for (const state of states) {
    const version = state.services[serviceCode];
    if (!version) continue;
    const fees = (version.fees || []).filter((f) => typeof f.amount === "number");
    byState[state.stateCode] = {
      localName: version.localName ? { en: version.localName, hi: version.localNameHi || null } : null,
      fee: fees.length ? { amount: Math.max(...fees.map((f) => f.amount)), host: hostOf(fees[0].sourceUrl) } : null,
      days: version.timeLimit?.days ?? null,
      office: version.office ? { en: version.office.text, hi: version.office.textHi || null, host: hostOf(version.office.sourceUrl) } : null,
      apply: (version.apply || []).filter((a) => a.mode === "ONLINE").map((a) => hostOf(a.url || a.sourceUrl)).filter(Boolean)[0] || null,
    };
  }
  return Object.keys(byState).length
    ? { code: serviceCode, name: { en: text(service.name), hi: getServiceNameHi(serviceCode) || null }, byState }
    : null;
}

export function readProductFacts(contentDir = DEFAULT_CONTENT_DIR) {
  const servicesDir = path.join(contentDir, "services");
  const statesDir = path.join(contentDir, "states");
  const services = fs.readdirSync(servicesDir).filter((f) => f.endsWith(".json")).map((f) => readJson(path.join(servicesDir, f)))
    .filter((s) => s.serviceCode);

  const pages = new Set();
  const hostUse = new Map();
  for (const service of services) {
    for (const source of service.sources || []) {
      const host = hostOf(source.url || "");
      if (!host || !OFFICIAL_HOST.test(host)) continue;
      pages.add(source.url);
      hostUse.set(host, (hostUse.get(host) || 0) + 1);
    }
  }

  let states = [];
  try {
    states = fs.readdirSync(statesDir).filter((f) => /^[A-Z]{2}\.json$/.test(f)).sort().map((f) => readJson(path.join(statesDir, f)));
  } catch {
    states = [];
  }
  const stateRun = services.filter((s) => s.jurisdiction === "STATE").length;
  const checked = states.map((state) => {
    const versions = Object.values(state.services || {});
    const known = INDIAN_STATES.find((s) => s.code === state.stateCode);
    return {
      code: state.stateCode,
      name: { en: state.name?.en || known?.en || state.stateCode, hi: state.name?.hi || known?.hi || null },
      services: versions.length,
      facts: versions.reduce((sum, v) => sum + factCount(v), 0),
      checkedOn: state.checkedOn || null,
    };
  });
  for (const state of states) {
    for (const version of Object.values(state.services || {})) {
      for (const item of [...(version.apply || []), ...(version.fees || []), version.office, version.timeLimit]) {
        const host = hostOf(item?.sourceUrl || "");
        if (host && OFFICIAL_HOST.test(host)) hostUse.set(host, (hostUse.get(host) || 0) + 1);
      }
    }
  }

  const hosts = [...hostUse.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([host]) => host);
  return {
    services: services.length,
    sources: { pages: pages.size, hosts: hosts.length, sample: hosts.slice(0, 36) },
    states: {
      all: INDIAN_STATES.length,
      checked,
      stateRun,
      versions: checked.reduce((sum, s) => sum + s.services, 0),
      possible: stateRun * checked.length,
      facts: checked.reduce((sum, s) => sum + s.facts, 0),
      checkedOn: checked.map((s) => s.checkedOn).filter(Boolean).sort().pop() || null,
    },
    hero: heroShowcase(services.find((s) => s.serviceCode === HERO_SERVICE)),
    stateExample: stateShowcase(states, services.find((s) => s.serviceCode === STATE_SERVICE)),
  };
}

// Serves the facts to the app as `import facts from "virtual:product-facts"`.
export function productFacts(contentDir = DEFAULT_CONTENT_DIR) {
  const id = "virtual:product-facts";
  return {
    name: "govguide-product-facts",
    resolveId: (source) => (source === id ? "\0" + id : null),
    load(resolved) {
      if (resolved !== "\0" + id) return null;
      let facts = null;
      try {
        facts = readProductFacts(contentDir);
      } catch (error) {
        this.warn(`product page facts not read (${error.message})`);
      }
      return `export default ${JSON.stringify(facts)};`;
    },
  };
}
