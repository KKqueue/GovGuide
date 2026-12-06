// Shared helpers for the GovGuide QA scripts. Node 18+ (built-in fetch), no dependencies.
import { randomBytes } from "node:crypto";
import { writeFileSync, appendFileSync, mkdirSync, existsSync, readFileSync } from "node:fs";
import { dirname } from "node:path";

// Output and scratch folders are not in git; create them so every suite can write straight into them.
for (const folder of ["../results/", "../run/"]) mkdirSync(new URL(folder, import.meta.url), { recursive: true });

export const RUN_ID = Date.now().toString(36);

// Throwaway password for local test accounts only; never used outside localhost.
export const TEST_PASSWORD = "Qa" + randomBytes(6).toString("hex") + "9x";

export function basic(username, password = TEST_PASSWORD) {
  return "Basic " + Buffer.from(`${username}:${password}`).toString("base64");
}

export function client(base) {
  const API = `${base}/api/v1`;

  async function call(method, path, { auth, body, headers, raw } = {}) {
    const h = { ...(headers || {}) };
    if (auth) h.Authorization = auth;
    if (body !== undefined && !raw) h["Content-Type"] = "application/json";
    const started = performance.now();
    let res, text;
    try {
      res = await fetch(`${API}${path}`, {
        method,
        headers: h,
        body: body === undefined ? undefined : raw ? body : JSON.stringify(body),
      });
      text = await res.text();
    } catch (e) {
      return { status: 0, ok: false, error: String(e.cause?.code || e.message), ms: performance.now() - started, headers: new Headers(), body: null, data: null };
    }
    let json = null;
    try { json = JSON.parse(text); } catch { /* not JSON */ }
    return {
      status: res.status,
      ok: res.ok,
      ms: performance.now() - started,
      headers: res.headers,
      body: json ?? text,
      data: json && json.data !== undefined ? json.data : json,
    };
  }

  return {
    API,
    call,
    health: () => call("GET", "/health"),
    services: () => call("GET", "/services"),
    service: (code) => call("GET", `/services/${code}`),
    register: (username, password = TEST_PASSWORD, opts) => call("POST", "/auth/register", { body: { username, password }, ...opts }),
    verify: (auth, opts) => call("GET", "/auth/verify", { auth, ...opts }),
    // Sign in with the password once; the answer's token is what the site then sends on every request.
    startSession: (auth, opts) => call("POST", "/auth/session", { auth, ...opts }),
    createTask: (auth, serviceCode, context, opts) =>
      call("POST", "/tasks", { auth, body: { serviceCode, context: context ?? { "workflow.selectedServiceRoute": serviceCode } }, ...opts }),
    getTask: (auth, taskId, opts) => call("GET", `/tasks/${taskId}`, { auth, ...opts }),
    getParent: (auth, taskId, opts) => call("GET", `/tasks/${taskId}/parent`, { auth, ...opts }),
    patchItem: (auth, taskId, itemId, state, opts) =>
      call("PATCH", `/tasks/${taskId}/checklist-items/${itemId}`, { auth, body: { state }, ...opts }),
    createChild: (auth, parentTaskId, checklistItemId, dependencyCode, opts) =>
      call("POST", `/tasks/${parentTaskId}/children`, { auth, body: dependencyCode ? { checklistItemId, dependencyCode } : { checklistItemId }, ...opts }),
    taskApplication: (auth, taskId, opts) => call("GET", `/tasks/${taskId}/application`, { auth, ...opts }),
    feedback: (auth, serviceCode, type, message, opts) => call("POST", "/feedback", { auth, body: { serviceCode, type, message }, ...opts }),
    review: (auth, serviceCode, taskId, rating, message, opts) => call("POST", "/reviews", { auth, body: { serviceCode, taskId, rating, message }, ...opts }),
    checkReview: (auth, taskId, opts) => call("GET", `/reviews/check/${taskId}`, { auth, ...opts }),
    adminStats: (auth, opts) => call("GET", "/admin/stats", { auth, ...opts }),
    adminUsers: (auth, opts) => call("GET", "/admin/users", { auth, ...opts }),
    adminFeedback: (auth, opts) => call("GET", "/admin/feedback", { auth, ...opts }),
    adminReviews: (auth, opts) => call("GET", "/admin/reviews", { auth, ...opts }),
  };
}

// The one account the local test servers name as an admin (--app.admin.usernames=qaadmin). Its
// throwaway password is kept in run/qa-admin.json so later runs and restarted servers can sign in.
export async function adminUser(c) {
  const file = new URL("../run/qa-admin.json", import.meta.url);
  const saved = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : { username: "qaadmin", password: TEST_PASSWORD };
  if (!existsSync(file)) writeFileSync(file, JSON.stringify(saved));
  await c.register(saved.username, saved.password); // 200 the first time on a server, 409 after that
  return { name: saved.username, auth: basic(saved.username, saved.password) };
}

// Collects PASS / FAIL / INFO results so every script reports the same way.
export function recorder(suite) {
  const results = [];
  function add(id, area, title, status, detail = "") {
    results.push({ id, area, title, status, detail: String(detail) });
    console.log(`[${status}] ${id} ${title}${detail ? " — " + detail : ""}`);
  }
  return {
    results,
    check(id, area, title, condition, detail = "") { add(id, area, title, condition ? "PASS" : "FAIL", detail); return !!condition; },
    info(id, area, title, detail = "") { add(id, area, title, "INFO", detail); },
    warn(id, area, title, detail = "") { add(id, area, title, "WARN", detail); },
    summary() {
      const count = (s) => results.filter(r => r.status === s).length;
      return { suite, total: results.length, pass: count("PASS"), fail: count("FAIL"), warn: count("WARN"), info: count("INFO") };
    },
    save(file, extra = {}) {
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, JSON.stringify({ ...this.summary(), generatedAt: new Date().toISOString(), ...extra, results }, null, 2));
      console.log(`\nSaved ${file}`);
      console.log(JSON.stringify(this.summary()));
      // In CI: list the failures on the run's summary page and fail the step. QA_BLOCKING (comma-separated
      // check ids) limits which failures fail the step; the others are only reported.
      const failures = results.filter((x) => x.status === "FAIL");
      if (process.env.GITHUB_STEP_SUMMARY) {
        const s = this.summary();
        const rows = failures.map((x) => `| ${x.id} | ${x.title} | ${x.detail.replace(/[|\r\n]+/g, " ").slice(0, 400)} |`);
        appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### ${suite}: ${s.pass} passed, ${s.fail} failed\n\n`
          + (rows.length ? `| Check | What | Detail |\n|---|---|---|\n${rows.join("\n")}\n\n` : ""));
      }
      const blocking = process.env.QA_BLOCKING?.split(",").map((id) => id.trim()).filter(Boolean);
      if (failures.some((x) => !blocking || blocking.includes(x.id))) process.exitCode = 1;
    },
  };
}

export function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

export function latencyStats(values) {
  const s = [...values].sort((a, b) => a - b);
  const sum = s.reduce((a, b) => a + b, 0);
  return {
    count: s.length,
    avg: s.length ? +(sum / s.length).toFixed(1) : 0,
    p50: +percentile(s, 50).toFixed(1),
    p95: +percentile(s, 95).toFixed(1),
    p99: +percentile(s, 99).toFixed(1),
    max: s.length ? +s[s.length - 1].toFixed(1) : 0,
  };
}

// Runs async jobs with a fixed number of workers.
export async function pool(items, concurrency, worker) {
  let next = 0;
  const out = new Array(items.length);
  async function run() {
    while (true) {
      const i = next++;
      if (i >= items.length) return;
      out[i] = await worker(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, run));
  return out;
}

export const sleep = (ms) => new Promise(r => setTimeout(r, ms));
