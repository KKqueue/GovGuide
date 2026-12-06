// Read-only audit of the service content files (no server needed).
// Usage: node 06-content-audit.mjs [content-dir] [frontend-src-dir]
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { recorder } from "./lib.mjs";

const dir = process.argv[2] || fileURLToPath(new URL("../../content/services", import.meta.url));
const fe = process.argv[3] || fileURLToPath(new URL("../../frontend-react/src", import.meta.url));
const out = (n) => new URL(n, import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1").replace(/%20/g, " ");
const r = recorder("content-audit");
const TODAY = new Date();
const days = (d) => Math.round((TODAY - new Date(d)) / 86400000);
const list = (a, n = 12) => a.slice(0, n).join(", ") + (a.length > n ? ` … (+${a.length - n} more)` : "");
const tally = (arr) => arr.reduce((m, x) => ((m[x] = (m[x] || 0) + 1), m), {});

const files = readdirSync(dir).filter((f) => f.endsWith(".json"));
const svcs = [];
const parseErrors = [];
for (const f of files) {
  try { svcs.push({ file: f, j: JSON.parse(readFileSync(join(dir, f), "utf8")) }); }
  catch (e) { parseErrors.push(`${f}: ${e.message}`); }
}
r.check("CNT-01", "Content", "Every content file is valid JSON", parseErrors.length === 0, `${svcs.length}/${files.length} parsed. ${list(parseErrors, 5)}`);

const codes = svcs.map((s) => s.j.serviceCode);
const dupCodes = Object.entries(tally(codes)).filter(([, n]) => n > 1).map(([c]) => c);
r.check("CNT-02", "Content", "Service codes are unique", dupCodes.length === 0, `${new Set(codes).size} distinct codes. ${list(dupCodes)}`);

// Schema variants
const STANDARD = ["officialLinks", "eligibility", "processInformation", "output", "limitations", "review"];
const odd = svcs.filter((s) => STANDARD.some((k) => !(k in s.j)));
r.check("CNT-03", "Content", "Every service uses the standard record layout", odd.length === 0,
  `${odd.length} use a different layout (missing ${STANDARD.join("/")}): ${list(odd.map((s) => s.j.serviceCode), 20)}`);

r.info("CNT-04", "Content", "Publication status of the records",
  `status: ${JSON.stringify(tally(svcs.map((s) => s.j.status)))}; publicationReadiness: ${JSON.stringify(tally(svcs.map((s) => s.j.publicationReadiness)))}`);

// Sources
const allSources = svcs.flatMap((s) => (s.j.sources || []).map((x) => ({ svc: s.j.serviceCode, ...x })));
r.info("CNT-05", "Sources", "Sources by category / verification / access",
  `${allSources.length} sources. category ${JSON.stringify(tally(allSources.map((x) => x.sourceCategory)))}; verification ${JSON.stringify(tally(allSources.map((x) => x.verificationStatus)))}; access ${JSON.stringify(tally(allSources.map((x) => x.accessStatus)))}`);
const noSources = svcs.filter((s) => !(s.j.sources || []).length).map((s) => s.j.serviceCode);
r.check("CNT-06", "Sources", "Every service lists at least one source", noSources.length === 0, list(noSources));
const notVerified = allSources.filter((x) => x.verificationStatus !== "VERIFIED");
r.check("CNT-07", "Sources", "Every listed source is marked verified", notVerified.length === 0,
  `${notVerified.length}/${allSources.length} not VERIFIED in ${new Set(notVerified.map((x) => x.svc)).size} services: ${list([...new Set(notVerified.map((x) => `${x.svc}(${x.verificationStatus})`))], 10)}`);
const notAccessible = allSources.filter((x) => x.accessStatus && x.accessStatus !== "ACCESSIBLE");
r.check("CNT-08", "Sources", "Every listed source was accessible when checked", notAccessible.length === 0,
  `${notAccessible.length} not ACCESSIBLE: ${list([...new Set(notAccessible.map((x) => `${x.svc}(${x.accessStatus})`))], 10)}`);
const badUrl = allSources.filter((x) => !/^https:\/\//.test(x.url || ""));
r.check("CNT-09", "Sources", "Every source link is an https address", badUrl.length === 0,
  `${badUrl.length} missing or not https: ${list(badUrl.map((x) => `${x.svc}:${x.url || "(none)"}`), 8)}`);
const host = (u) => { try { return new URL(u).hostname.toLowerCase(); } catch { return ""; } };
const isGov = (h) => /(\.gov\.in|\.nic\.in|\.gov|\.ac\.in|\.res\.in)$/.test(h) || /(^|\.)(india\.gov\.in|uidai\.gov\.in)$/.test(h);
const nonGov = allSources.filter((x) => x.url && !isGov(host(x.url)));
r.info("CNT-10", "Sources", "Source links that are not on a government domain (.gov.in / .nic.in)",
  `${nonGov.length}/${allSources.length} sources, ${new Set(nonGov.map((x) => host(x.url))).size} hosts: ${list([...new Set(nonGov.map((x) => host(x.url)))], 30)}`);
const noDate = allSources.filter((x) => !x.checkedAt);
const ages = allSources.filter((x) => x.checkedAt).map((x) => days(x.checkedAt));
const future = allSources.filter((x) => x.checkedAt && days(x.checkedAt) < 0);
r.check("CNT-11", "Sources", "Every source has a 'checked on' date", noDate.length === 0,
  `${noDate.length} sources without a date in ${new Set(noDate.map((x) => x.svc)).size} services: ${list([...new Set(noDate.map((x) => x.svc))], 12)}`);
r.info("CNT-12", "Sources", "Age of the source checks (days before 2026-12-06)",
  `oldest ${Math.max(...ages)} days, newest ${Math.min(...ages)} days, older than 90 days: ${ages.filter((a) => a > 90).length}, dated in the future: ${future.length}`);

// Dangling references
const dangling = [];
const undefinedConditions = [];
const badFields = [];
for (const { j } of svcs) {
  const srcCodes = new Set((j.sources || []).map((x) => x.sourceCode));
  const condCodes = new Set([...(j.conditions || []), ...((j.eligibility || {}).verifiedConditions || [])].map((c) => c.conditionCode));
  const walk = (o, path) => {
    if (!o || typeof o !== "object") return;
    if (Array.isArray(o)) return o.forEach((x, i) => walk(x, `${path}[${i}]`));
    if (Array.isArray(o.sourceRefs)) for (const ref of o.sourceRefs) if (!srcCodes.has(ref)) dangling.push(`${j.serviceCode}:${ref}`);
    for (const [k, v] of Object.entries(o)) if (k !== "sources") walk(v, `${path}.${k}`);
  };
  walk(j, "");
  for (const req of j.requirements || []) {
    const refs = [...((req.appliesWhen || {}).all || []), ...((req.appliesWhen || {}).any || [])];
    for (const c of refs) if (typeof c === "string" && !condCodes.has(c)) undefinedConditions.push(`${j.serviceCode}:${req.requirementCode}→${c}`);
  }
  for (const c of j.conditions || []) if (c.field && !/^(applicant|workflow)\./.test(c.field)) badFields.push(`${j.serviceCode}:${c.field}`);
}
r.check("CNT-13", "References", "Every claim's source reference points to a source listed in the same file", dangling.length === 0,
  `${dangling.length} dangling references in ${new Set(dangling.map((d) => d.split(":")[0])).size} services: ${list([...new Set(dangling)], 8)}`);
r.check("CNT-14", "References", "Every requirement's condition is defined in the same file", undefinedConditions.length === 0,
  `${undefinedConditions.length} undefined: ${list(undefinedConditions, 8)}`);
r.check("CNT-15", "References", "Every condition uses a field the checklist engine accepts (applicant.* / workflow.*)", badFields.length === 0,
  `${badFields.length} conditions in ${new Set(badFields.map((d) => d.split(":")[0])).size} services use other fields (the server answers 400 when it meets one): ${list([...new Set(badFields.map((d) => d.split(":")[0]))], 25)}`);

// Requirements
const allReqs = svcs.flatMap((s) => (s.j.requirements || []).map((x) => ({ svc: s.j.serviceCode, ...x })));
r.info("CNT-16", "Requirements", "Requirements by evidence status",
  `${allReqs.length} requirements. ${JSON.stringify(tally(allReqs.map((x) => x.evidenceStatus || "(none)")))}; kind ${JSON.stringify(tally(allReqs.map((x) => x.kind)))}; blocking ${JSON.stringify(tally(allReqs.map((x) => String(x.blocking))))}`);
const reqUnverified = allReqs.filter((x) => x.evidenceStatus !== "VERIFIED");
r.check("CNT-17", "Requirements", "Every requirement shown to users is marked VERIFIED (the home page says '100% source-verified')", reqUnverified.length === 0,
  `${reqUnverified.length}/${allReqs.length} are not VERIFIED, in ${new Set(reqUnverified.map((x) => x.svc)).size} services: ${list([...new Set(reqUnverified.map((x) => `${x.svc}(${x.evidenceStatus || "none"})`))], 12)}`);
const reqNoSrc = allReqs.filter((x) => !(x.sourceRefs || []).length);
r.check("CNT-18", "Requirements", "Every requirement cites at least one source", reqNoSrc.length === 0,
  `${reqNoSrc.length} without a source reference in ${new Set(reqNoSrc.map((x) => x.svc)).size} services: ${list([...new Set(reqNoSrc.map((x) => x.svc))], 12)}`);
const reqNoClaim = allReqs.filter((x) => !x.claim || !String(x.claim).trim());
r.check("CNT-19", "Requirements", "Every requirement has an explanation text", reqNoClaim.length === 0, `${reqNoClaim.length} empty: ${list(reqNoClaim.map((x) => x.requirementCode), 8)}`);
const dupReq = svcs.flatMap((s) => Object.entries(tally((s.j.requirements || []).map((x) => x.requirementCode))).filter(([, n]) => n > 1).map(([c]) => `${s.j.serviceCode}:${c}`));
r.check("CNT-20", "Requirements", "No requirement code is repeated inside a service", dupReq.length === 0, list(dupReq));
const mandNonBlocking = allReqs.filter((x) => x.kind === "MANDATORY" && x.blocking === false);
const optBlocking = allReqs.filter((x) => x.kind !== "MANDATORY" && x.blocking === true);
r.check("CNT-21", "Requirements", "'Required' items block readiness and 'Optional' items do not", mandNonBlocking.length + optBlocking.length === 0,
  `${mandNonBlocking.length} Required-but-not-blocking (${list([...new Set(mandNonBlocking.map((x) => x.svc))], 8)}); ${optBlocking.length} Optional-but-blocking (${list([...new Set(optBlocking.map((x) => x.svc))], 8)})`);
const noBlocking = svcs.filter((s) => !(s.j.requirements || []).some((x) => x.blocking)).map((s) => s.j.serviceCode);
r.check("CNT-22", "Requirements", "Every service has at least one blocking requirement (otherwise it can never show 'Ready to apply')", noBlocking.length === 0, list(noBlocking, 20));
const fewReqs = svcs.filter((s) => (s.j.requirements || []).length < 2).map((s) => `${s.j.serviceCode}(${(s.j.requirements || []).length})`);
r.info("CNT-23", "Requirements", "Services with fewer than 2 requirements", list(fewReqs, 20) || "none");

// Fees and timing
const allFees = svcs.flatMap((s) => (Array.isArray(s.j.fees) ? s.j.fees : []).map((x) => ({ svc: s.j.serviceCode, ...x })));
r.info("CNT-24", "Fees", "Fees by status", `${allFees.length} fee entries. ${JSON.stringify(tally(allFees.map((x) => x.status || "(none)")))}; amount missing: ${allFees.filter((x) => x.amount == null).length}; negative: ${allFees.filter((x) => x.amount < 0).length}`);
const noFees = svcs.filter((s) => !Array.isArray(s.j.fees) || s.j.fees.length === 0).map((s) => s.j.serviceCode);
r.check("CNT-25", "Fees", "Every service states its fee (or that it is free)", noFees.length === 0, `${noFees.length} without any fee entry (page shows 'Varies'): ${list(noFees, 20)}`);
const feeUnverified = allFees.filter((x) => x.status !== "VERIFIED");
r.check("CNT-26", "Fees", "Every fee is marked VERIFIED", feeUnverified.length === 0,
  `${feeUnverified.length}/${allFees.length} not VERIFIED in ${new Set(feeUnverified.map((x) => x.svc)).size} services: ${list([...new Set(feeUnverified.map((x) => `${x.svc}(${x.status || "none"})`))], 10)}`);
const noTime = svcs.filter((s) => !s.j.processingTime).map((s) => s.j.serviceCode);
const timeNoMax = svcs.filter((s) => s.j.processingTime && typeof s.j.processingTime === "object" && !s.j.processingTime.maximumDuration && !s.j.processingTime.summary).map((s) => s.j.serviceCode);
r.check("CNT-27", "Timing", "Every service states a processing time", noTime.length === 0, `${noTime.length} without processing time (page shows 'Unavailable'): ${list(noTime, 20)}`);
r.info("CNT-28", "Timing", "Services whose processing time has no number (page shows the first 80 characters of a sentence instead)", `${timeNoMax.length}: ${list(timeNoMax, 20)}`);
const ptStatus = tally(svcs.filter((s) => s.j.processingTime && typeof s.j.processingTime === "object").map((s) => s.j.processingTime.status || "(none)"));
r.info("CNT-29", "Timing", "Processing times by status", JSON.stringify(ptStatus));

// Links and review dates
const noApp = svcs.filter((s) => !(s.j.officialLinks || {}).application).map((s) => s.j.serviceCode);
r.check("CNT-30", "Links", "Every service has an official 'apply here' link", noApp.length === 0, `${noApp.length} without one (no button on the page and none on the completion banner): ${list(noApp, 30)}`);
const allLinks = svcs.flatMap((s) => Object.entries(s.j.officialLinks || {}).filter(([, v]) => typeof v === "string").map(([k, v]) => ({ svc: s.j.serviceCode, k, url: v })));
const linkNonGov = allLinks.filter((x) => !isGov(host(x.url)));
const linkNotHttps = allLinks.filter((x) => !/^https:\/\//.test(x.url));
r.check("CNT-31", "Links", "Every official link is an https address", linkNotHttps.length === 0, `${linkNotHttps.length}: ${list(linkNotHttps.map((x) => `${x.svc}:${x.url}`), 8)}`);
r.info("CNT-32", "Links", "Official links that are not on a government domain", `${linkNonGov.length}/${allLinks.length}: ${list([...new Set(linkNonGov.map((x) => host(x.url)))], 30)}`);
const noReview = svcs.filter((s) => !(s.j.review || {}).lastVerifiedDate).map((s) => s.j.serviceCode);
r.check("CNT-33", "Review", "Every service has a 'last verified' date (shown on the page as 'Last checked')", noReview.length === 0, `${noReview.length} without one (page shows '—'): ${list(noReview, 20)}`);
const revAges = svcs.filter((s) => (s.j.review || {}).lastVerifiedDate).map((s) => days(s.j.review.lastVerifiedDate));
r.info("CNT-34", "Review", "Age of the 'last verified' dates", `oldest ${Math.max(...revAges)} days, newest ${Math.min(...revAges)} days, by date ${JSON.stringify(tally(svcs.filter((s) => (s.j.review || {}).lastVerifiedDate).map((s) => s.j.review.lastVerifiedDate)))}`);
const stale = svcs.filter((s) => (s.j.review || {}).lastVerifiedDate && days(s.j.review.lastVerifiedDate) > 90)
  .map((s) => `${s.j.serviceCode} (${days(s.j.review.lastVerifiedDate)} days)`);
r.check("CNT-34A", "Review", "Every record was verified in the last 90 days", stale.length === 0, `${stale.length} older than 90 days: ${list(stale, 40)}`);

// Text hygiene
const placeholder = [];
for (const { j } of svcs) {
  const text = JSON.stringify(j);
  const m = text.match(/\b(TODO|TBD|FIXME|lorem ipsum|example\.com|PLACEHOLDER|XXX+)\b/i);
  if (m) placeholder.push(`${j.serviceCode}:${m[0]}`);
}
r.check("CNT-35", "Text", "No placeholder text (TODO / TBD / example.com) in any record", placeholder.length === 0, list(placeholder, 12));
const noDesc = svcs.filter((s) => !(typeof s.j.description === "string" ? s.j.description : (s.j.description || {}).en)).map((s) => s.j.serviceCode);
const noName = svcs.filter((s) => !(typeof s.j.name === "string" ? s.j.name : (s.j.name || {}).en)).map((s) => s.j.serviceCode);
r.check("CNT-36", "Text", "Every service has an English name and description", noDesc.length + noName.length === 0, `no name: ${list(noName)}; no description: ${list(noDesc)}`);
r.info("CNT-37", "Text", "Categories and jurisdictions", `${JSON.stringify(tally(svcs.map((s) => s.j.category)))}; ${JSON.stringify(tally(svcs.map((s) => s.j.jurisdiction)))}`);

// Hindi coverage (front-end tables)
try {
  const hiSrc = readFileSync(join(fe, "i18n", "serviceNames.js"), "utf8");
  const block = (name) => { const i = hiSrc.indexOf(`export const ${name}`); if (i < 0) return ""; const j = hiSrc.indexOf("\n};", i); return hiSrc.slice(i, j); };
  const keysOf = (name) => new Set([...block(name).matchAll(/^\s*["']?([A-Z0-9_]+)["']?\s*:/gm)].map((m) => m[1]));
  const names = keysOf("SERVICE_NAMES_HI");
  const missingHi = codes.filter((c) => !names.has(c));
  r.check("CNT-38", "Hindi", "Every service has a Hindi name", missingHi.length === 0, `${codes.length - missingHi.length}/${codes.length} have one. Missing: ${list(missingHi, 20)}`);
  const exported = [...hiSrc.matchAll(/export const ([A-Z_]+)/g)].map((m) => m[1]);
  const cover = exported.map((n) => `${n}: ${[...keysOf(n)].filter((k) => codes.includes(k)).length}/${codes.length}`);
  r.info("CNT-39", "Hindi", "Hindi tables in the front end and how many services each covers", cover.join("; "));
  const orphan = [...names].filter((k) => !codes.includes(k));
  r.info("CNT-40", "Hindi", "Hindi names for service codes that do not exist", `${orphan.length}: ${list(orphan, 15)}`);
} catch (e) { r.warn?.("CNT-38", "Hindi", "Could not read the Hindi name table", e.message); }

// URL inventory for the link check
const urls = new Map();
for (const x of allSources) if (x.url) urls.set(x.url, [...(urls.get(x.url) || []), `${x.svc}:source`]);
for (const x of allLinks) urls.set(x.url, [...(urls.get(x.url) || []), `${x.svc}:${x.k}`]);
writeFileSync(out("../results/06-urls.json"), JSON.stringify([...urls].map(([url, usedBy]) => ({ url, usedBy })), null, 1));
r.info("CNT-41", "Links", "Distinct links across all records", `${urls.size} distinct URLs on ${new Set([...urls.keys()].map(host)).size} hosts (saved for the link check)`);

r.save(out("../results/06-content-audit.json"), { dir, files: files.length });
