// Do the official / source links published in the content actually open?
// Read-only GET requests to public pages; no user data is sent. Usage: node 07-link-check.mjs [concurrency]
import { readFileSync, writeFileSync } from "node:fs";
import { recorder, pool } from "./lib.mjs";

const out = (n) => new URL(n, import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1").replace(/%20/g, " ");
const urls = JSON.parse(readFileSync(out("../results/06-urls.json"), "utf8"));
const CONC = Number(process.argv[2] || 10);
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36";

async function probe(url, attempt = 1) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 25000);
  const t0 = Date.now();
  try {
    const res = await fetch(url, { redirect: "follow", signal: ctl.signal, headers: { "User-Agent": UA, Accept: "text/html,application/xhtml+xml,application/pdf;q=0.9,*/*;q=0.8", "Accept-Language": "en-IN,en;q=0.9" } });
    const finalUrl = res.url;
    let snippet = "";
    try { snippet = (await res.text()).slice(0, 3000); } catch {}
    return { status: res.status, ms: Date.now() - t0, finalUrl, redirected: res.redirected, title: (snippet.match(/<title[^>]*>([^<]{0,120})/i) || [])[1]?.trim() || "", bytes: snippet.length };
  } catch (e) {
    if (attempt < 2) return probe(url, attempt + 1);
    const cause = e.cause?.code || e.cause?.message || e.name;
    return { status: 0, ms: Date.now() - t0, error: String(cause).slice(0, 80) };
  } finally { clearTimeout(timer); }
}

let done = 0;
const results = await pool(urls, CONC, async (u) => {
  const res = await probe(u.url);
  if (++done % 40 === 0) console.log(`${done}/${urls.length}`);
  return { ...u, ...res };
});

const host = (u) => { try { return new URL(u).hostname; } catch { return ""; } };
const ok = results.filter((x) => x.status >= 200 && x.status < 300);
const notFound = results.filter((x) => x.status === 404 || x.status === 410);
const blocked = results.filter((x) => [401, 403, 405, 406, 429].includes(x.status));
const serverErr = results.filter((x) => x.status >= 500);
const unreachable = results.filter((x) => x.status === 0);
const other = results.filter((x) => x.status >= 300 && x.status < 400 || (x.status >= 400 && x.status < 500 && !notFound.includes(x) && !blocked.includes(x)));
const movedHost = ok.filter((x) => x.redirected && host(x.finalUrl).replace(/^www\./, "") !== host(x.url).replace(/^www\./, ""));
const errorPage = ok.filter((x) => /404|not found|error|page.*unavailable/i.test(x.title));
const svcOf = (list) => [...new Set(list.flatMap((x) => x.usedBy.map((s) => s.split(":")[0])))];
const show = (list, n = 12) => list.slice(0, n).map((x) => `${x.usedBy[0]} ${x.url}${x.error ? ` (${x.error})` : ""}`).join(" | ") + (list.length > n ? ` … (+${list.length - n} more)` : "");

const r = recorder("link-check");
r.info("LNK-01", "Links", "Links checked", `${results.length} distinct links; opened normally: ${ok.length}; page not found: ${notFound.length}; refused automated request: ${blocked.length}; server error: ${serverErr.length}; no answer / connection failed: ${unreachable.length}; other: ${other.length}`);
r.check("LNK-02", "Links", "No published link leads to a 'page not found'", notFound.length === 0, `${notFound.length} links in ${svcOf(notFound).length} services: ${show(notFound, 25)}`);
r.check("LNK-03", "Links", "No published link answers with a server error", serverErr.length === 0, `${serverErr.length} links in ${svcOf(serverErr).length} services: ${show(serverErr, 15)}`);
r.info("LNK-04", "Links", "Links that gave no answer from this network (may work in a browser or from India-only networks — needs a manual look)", `${unreachable.length} links on ${new Set(unreachable.map((x) => host(x.url))).size} hosts in ${svcOf(unreachable).length} services: ${show(unreachable, 25)}`);
r.info("LNK-05", "Links", "Links that refuse automated requests (cannot be judged by a script)", `${blocked.length}: ${show(blocked, 15)}`);
r.info("LNK-06", "Links", "Links that now redirect to a different site", `${movedHost.length}: ${movedHost.slice(0, 15).map((x) => `${x.usedBy[0]} ${host(x.url)} → ${host(x.finalUrl)}`).join(" | ")}`);
r.info("LNK-07", "Links", "Links that open but whose page title looks like an error page", `${errorPage.length}: ${errorPage.slice(0, 12).map((x) => `${x.usedBy[0]} ${x.url} [${x.title}]`).join(" | ")}`);
r.info("LNK-08", "Links", "Other answers", `${other.length}: ${other.slice(0, 12).map((x) => `${x.status} ${x.usedBy[0]} ${x.url}`).join(" | ")}`);

writeFileSync(out("../results/07-link-rows.json"), JSON.stringify(results, null, 1));
r.save(out("../results/07-link-check.json"), { checked: results.length });
