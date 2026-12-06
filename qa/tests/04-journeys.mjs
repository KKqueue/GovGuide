// GovGuide user-journey load test.
// Simulates N users with distinct behaviours (finish everything, drop off early/midway, start and leave,
// several services, come back later, single and multiple subtasks, every status), then re-reads every
// user's checklists the way the profile page does and compares them with what that user did.
//
// Usage: node 04-journeys.mjs [base-url] [users] [concurrency] [label]
import { client, basic, RUN_ID, pool, latencyStats, adminUser } from "./lib.mjs";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const base = process.argv[2] || "http://localhost:8090";
const TOTAL = Number(process.argv[3] || 200);
const CONC = Number(process.argv[4] || 24);
const LABEL = process.argv[5] || `journeys-${TOTAL}`;
const c = client(base);
const resPath = (name) => fileURLToPath(new URL(`../results/${name}`, import.meta.url));

// Deterministic randomness so a run can be repeated.
function mulberry32(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const rngFor = (i) => mulberry32(0x9E3779B1 ^ (i * 2654435761));
const pick = (rnd, arr) => arr[Math.floor(rnd() * arr.length)];
const shuffle = (rnd, arr) => { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// ── Catalogue knowledge from the sweep: which services start, which count every item, which items open subtasks.
const sweep = JSON.parse(readFileSync(resPath("02-sweep-rows.json"), "utf8"));
const startable = sweep.filter(s => s.errors.length === 0).map(s => s.code);
const clean = new Set(sweep.filter(s => s.errors.length === 0 && s.progress === 100 && s.state === "READY_TO_APPLY" && s.itemsShown === s.totalAtStart).map(s => s.code));
const subtaskParents = sweep.filter(s => s.errors.length === 0 && (s.subtasks || []).some(x => x.child)).map(s => ({ code: s.code, items: s.subtasks.filter(x => x.child).map(x => x.item) }));
const multiParents = subtaskParents.filter(p => p.items.length >= 2);
console.log(`catalogue: ${startable.length} startable, ${clean.size} strictly verifiable, ${subtaskParents.length} with subtasks (${multiParents.length} with 2+)`);

// ── Persona mix
const MIX = [
  ["completer", 0.20], ["dropper_early", 0.15], ["dropper_mid", 0.15], ["starter_only", 0.10],
  ["multi_service", 0.15], ["returner", 0.10], ["subtask_single", 0.075], ["subtask_multi", 0.05], ["all_statuses", 0.025],
];
function personaFor(i) {
  const x = ((i * 617) % 1000) / 1000 + 0.0005; let acc = 0; // 617 is coprime with 1000, so any run size gets the full mix
  for (const [name, w] of MIX) { acc += w; if (x < acc) return name; }
  return "completer";
}

// ── Metrics
const lat = {}; const statusCounts = {}; const failures = []; const timeline = [];
let requests = 0, done = 0; const t0 = Date.now();
function track(kind, res, expectOk = true) {
  requests++;
  (lat[kind] = lat[kind] || []).push(res.ms);
  const key = `${kind}:${res.status}`; statusCounts[key] = (statusCounts[key] || 0) + 1;
  if (expectOk && !res.ok && failures.length < 60) failures.push(`${kind} -> ${res.status} ${res.error || JSON.stringify(res.body).slice(0, 100)}`);
  return res;
}
const unexpected = () => Object.entries(statusCounts).filter(([k]) => !/:200$/.test(k) && !/^sign_in:201$/.test(k) && !/^child_probe:404$/.test(k));

// ── User model
function newUser(i) {
  const name = `j${RUN_ID}u${String(i).padStart(5, "0")}`;
  return { i, name, auth: basic(name), persona: personaFor(i), rnd: rngFor(i), tasks: [], notes: {}, ok: true, problems: [] };
}
async function start(u, code) {
  const res = track("create_task", await c.createTask(u.auth, code));
  if (!res.ok) { u.ok = false; u.problems.push(`create ${code} ${res.status}`); return null; }
  const t = { taskId: res.data.taskId, code, states: { ...res.data.checklistStates }, items: Object.keys(res.data.checklistStates), child: false };
  u.tasks.push(t);
  return t;
}
async function tick(u, t, item, state, kind = "tick") {
  const res = track(kind, await c.patchItem(u.auth, t.taskId, item, state));
  if (res.ok) t.states[item] = state; else { u.ok = false; u.problems.push(`${kind} ${t.code}/${item} ${res.status}`); }
  return res;
}
// The one completion rule: items marked Not applicable are left out, Completed and Available both
// count as done, and the checklist is ready exactly when every counted item is done.
function expectedNumbers(t) {
  const live = t.items.filter(i => t.states[i] !== "NOT_APPLICABLE");
  const completed = live.filter(i => t.states[i] === "COMPLETED" || t.states[i] === "AVAILABLE").length;
  const ready = live.length > 0 && completed === live.length;
  return { total: live.length, completed, pct: live.length ? Math.round(completed * 100 / live.length) : 0, state: ready ? "READY_TO_APPLY" : "PREPARING_DOCUMENTS" };
}
// Read a checklist back and compare with what this user did.
function compare(u, t, d, phase) {
  const diffs = t.items.filter(i => d.checklistStates[i] !== t.states[i]);
  if (diffs.length || Object.keys(d.checklistStates).length !== t.items.length) { u.problems.push(`${phase}: ${t.code} stored statuses differ on ${diffs.length} items`); return false; }
  if (!t.child && clean.has(t.code)) {
    const e = expectedNumbers(t);
    if (d.totalItems !== e.total || d.completedItems !== e.completed || d.progressPercentage !== e.pct || d.state !== e.state) {
      u.problems.push(`${phase}: ${t.code} numbers ${d.completedItems}/${d.totalItems} ${d.progressPercentage}% ${d.state}, expected ${e.completed}/${e.total} ${e.pct}% ${e.state}`); return false;
    }
  }
  return true;
}
async function readBack(u, phase, kind = "read_back") {
  let good = true;
  for (const t of u.tasks) {
    const res = track(kind, await c.getTask(u.auth, t.taskId));
    if (!res.ok) { u.problems.push(`${phase}: read ${t.code} ${res.status}`); good = false; continue; }
    t.last = { pct: res.data.progressPercentage, state: res.data.state, total: res.data.totalItems, completed: res.data.completedItems };
    if (!compare(u, t, res.data, phase)) good = false;
  }
  if (!good) u.ok = false;
  return good;
}
const cleanList = [...clean];
const anyService = (u) => pick(u.rnd, startable);
const cleanService = (u, not = []) => { let s; do { s = pick(u.rnd, cleanList); } while (not.includes(s)); return s; };

// ── Journeys
const journeys = {
  async completer(u) {
    const t = await start(u, cleanService(u)); if (!t) return;
    for (const it of shuffle(u.rnd, t.items)) await tick(u, t, it, "COMPLETED");
    const chk = track("check_review", await c.checkReview(u.auth, t.taskId));
    if (chk.ok && !chk.data.reviewed && u.rnd() < 0.5) track("review", await c.review(u.auth, t.code, t.taskId, 1 + Math.floor(u.rnd() * 5), "Load-test review"));
    if (u.rnd() < 0.3) track("feedback", await c.feedback(u.auth, t.code, "SUGGESTION", "Load-test feedback"));
  },
  async dropper_early(u) {
    const t = await start(u, anyService(u)); if (!t) return;
    for (const it of shuffle(u.rnd, t.items).slice(0, 1 + Math.floor(u.rnd() * 2))) await tick(u, t, it, pick(u.rnd, ["COMPLETED", "AVAILABLE", "MISSING"]));
  },
  async dropper_mid(u) {
    const t = await start(u, anyService(u)); if (!t) return;
    for (const it of shuffle(u.rnd, t.items).slice(0, Math.max(1, Math.floor(t.items.length / 2)))) await tick(u, t, it, pick(u.rnd, ["COMPLETED", "COMPLETED", "IN_PROGRESS", "AVAILABLE"]));
  },
  async starter_only(u) { await start(u, anyService(u)); },
  async multi_service(u) {
    const a = cleanService(u), b = cleanService(u, [a]), d = cleanService(u, [a, b]);
    const full = await start(u, a); if (full) for (const it of full.items) await tick(u, full, it, "COMPLETED");
    const part = await start(u, b); if (part) for (const it of part.items.slice(0, Math.max(1, Math.floor(part.items.length / 2)))) await tick(u, part, it, "COMPLETED");
    await start(u, d);
    u.notes.dashboard = { expectCompleted: 1, expectInProgress: part && part.items.length > 1 ? 1 : 0, expectNotStarted: 1 };
  },
  async returner(u) { // first visit only; the return visit happens in phase 2
    const t = await start(u, cleanService(u)); if (!t) return;
    for (const it of t.items.slice(0, Math.max(1, Math.floor(t.items.length / 3)))) await tick(u, t, it, "COMPLETED");
    u.notes.returning = true;
  },
  async subtask_single(u) { await subtaskJourney(u, pick(u.rnd, subtaskParents), 1); },
  async subtask_multi(u) { const p = pick(u.rnd, multiParents); await subtaskJourney(u, p, Math.min(p.items.length, 2 + Math.floor(u.rnd() * 2))); },
  async all_statuses(u) {
    const t = await start(u, cleanService(u)); if (!t) return;
    const cycle = ["AVAILABLE", "IN_PROGRESS", "COMPLETED", "MISSING", "UPDATE_REQUIRED", "NOT_APPLICABLE", "NOT_REVIEWED"];
    for (let k = 0; k < t.items.length; k++) await tick(u, t, t.items[k], cycle[k % cycle.length]);
    for (const s of cycle) await tick(u, t, t.items[0], s); // one item through every status
    await tick(u, t, t.items[0], "COMPLETED");
  },
};
async function subtaskJourney(u, parentDef, count) {
  const parent = await start(u, parentDef.code); if (!parent) return;
  const chosen = shuffle(u.rnd, parentDef.items).slice(0, count);
  u.notes.subtasks = { wanted: count, created: 0, childCountable: 0, childReached100: 0, parentRolledUp: 0, linked: 0 };
  for (const item of chosen) {
    await tick(u, parent, item, "MISSING"); // the page offers the subtask link only for Missing / Update required / In progress
    const ch = track("open_subtask", await c.createChild(u.auth, parent.taskId, item));
    if (!ch.ok) { u.ok = false; u.problems.push(`subtask ${parentDef.code}/${item} ${ch.status}`); continue; }
    u.notes.subtasks.created++;
    const child = { taskId: ch.data.taskId, code: ch.data.serviceCode, states: { ...ch.data.checklistStates }, items: Object.keys(ch.data.checklistStates), child: true, parentItem: item };
    if (ch.data.parentTaskId !== parent.taskId || ch.data.rootTaskId !== parent.taskId) { u.ok = false; u.problems.push(`subtask link wrong for ${item}`); }
    u.tasks.push(child);
    if (ch.data.totalItems > 0) u.notes.subtasks.childCountable++;
    let last = null;
    for (const it of child.items) last = await tick(u, child, it, "COMPLETED", "tick_subtask");
    if (last?.ok && last.data.progressPercentage === 100) u.notes.subtasks.childReached100++;
  }
  const p = track("read_parent", await c.getTask(u.auth, parent.taskId));
  if (p.ok) {
    u.notes.subtasks.linked = Object.keys(p.data.childTaskIds).length;
    for (const item of chosen) {
      if (p.data.checklistStates[item] === "COMPLETED") { u.notes.subtasks.parentRolledUp++; parent.states[item] = "COMPLETED"; }
    }
    if (u.notes.subtasks.linked !== u.notes.subtasks.created) { u.ok = false; u.problems.push(`parent links ${u.notes.subtasks.linked} != created ${u.notes.subtasks.created}`); }
  }
}

// Sign in the way the site does since Phase 1: the password once, then the session token on every request.
async function signIn(u, what) {
  const s = track("sign_in", await c.startSession(basic(u.name)));
  if (!s.ok || !s.data?.token) { u.ok = false; u.problems.push(`${what} ${s.status}`); return false; }
  u.auth = `Bearer ${s.data.token}`;
  return true;
}

// ── Phase 1: everyone signs up and does their thing
async function phase1(u) {
  const reg = track("register", await c.register(u.name));
  if (!reg.ok) { u.ok = false; u.problems.push(`register ${reg.status}`); return; }
  if (!(await signIn(u, "sign in"))) return;
  await journeys[u.persona](u);
  await readBack(u, "same visit");
  done++;
  if (done % Math.max(50, Math.floor(TOTAL / 20)) === 0) {
    const sec = (Date.now() - t0) / 1000;
    timeline.push({ users: done, sec: +sec.toFixed(1), requests, rps: +(requests / sec).toFixed(1) });
    console.log(`[${sec.toFixed(0)}s] ${done}/${TOTAL} users, ${requests} requests, ${(requests / sec).toFixed(1)} req/s, users with problems: ${users.filter(x => !x.ok).length}`);
  }
}

// ── Phase 2: return visits and a full dashboard audit of every user
async function phase2(u) {
  if (!u.tasks.length) return;
  if (u.notes.returning) {
    if (!(await signIn(u, "return sign in"))) return;
    u.notes.resumedIntact = await readBack(u, "return visit", "read_back_later");
    const t = u.tasks[0];
    for (const it of t.items.filter(i => t.states[i] !== "COMPLETED")) await tick(u, t, it, "COMPLETED", "tick_later");
  }
  u.notes.auditOk = await readBack(u, "final audit", "dashboard_audit");
}

const users = Array.from({ length: TOTAL }, (_, i) => newUser(i));
console.log(`\n${LABEL}: ${TOTAL} users, ${CONC} at a time, against ${base}`);
await pool(users, CONC, phase1);
const p1sec = (Date.now() - t0) / 1000;
console.log(`phase 1 done in ${p1sec.toFixed(0)}s — starting return visits and dashboard audit`);
await pool(shuffle(mulberry32(7), users), CONC, phase2);
const totalSec = (Date.now() - t0) / 1000;

// ── Results
const by = (p) => users.filter(u => u.persona === p);
const allTasks = users.flatMap(u => u.tasks);
const roots = allTasks.filter(t => !t.child), kids = allTasks.filter(t => t.child);
const subUsers = users.filter(u => u.notes.subtasks);
const sum = (arr, f) => arr.reduce((a, x) => a + f(x), 0);
const dash = by("multi_service").map(u => {
  const r = u.tasks.filter(t => t.last);
  return { ok: r.filter(t => t.last.pct === 100).length === 1 && r.filter(t => t.last.pct === 0).length >= 1 && r.length === 3 };
});
const admin = await c.adminStats((await adminUser(c)).auth);
const expectedReady = roots.concat(kids).filter(t => t.last?.state === "READY_TO_APPLY").length;

const summary = {
  label: LABEL, base, users: TOTAL, concurrency: CONC, startedAt: new Date(t0).toISOString(),
  durationSec: +totalSec.toFixed(1), phase1Sec: +p1sec.toFixed(1), requests, requestsPerSec: +(requests / totalSec).toFixed(1),
  personas: Object.fromEntries(MIX.map(([p]) => [p, { users: by(p).length, clean: by(p).filter(u => u.ok).length }])),
  usersClean: users.filter(u => u.ok).length, usersWithProblems: users.filter(u => !u.ok).length,
  problemSamples: users.filter(u => !u.ok).slice(0, 25).map(u => `${u.persona} ${u.name}: ${u.problems.slice(0, 2).join("; ")}`),
  checklists: {
    started: roots.length, servicesCovered: new Set(roots.map(t => t.code)).size,
    finished100: roots.filter(t => t.last?.pct === 100).length,
    partial: roots.filter(t => t.last && t.last.pct > 0 && t.last.pct < 100).length,
    untouchedOrZero: roots.filter(t => t.last && t.last.pct === 0).length,
    readyToApply: roots.filter(t => t.last?.state === "READY_TO_APPLY").length,
  },
  completers: { users: by("completer").length, reached100: by("completer").filter(u => u.tasks[0]?.last?.pct === 100).length },
  dropOffs: { users: by("dropper_early").length + by("dropper_mid").length + by("starter_only").length, storedExactly: [...by("dropper_early"), ...by("dropper_mid"), ...by("starter_only")].filter(u => u.ok).length },
  returners: { users: by("returner").length, stateIntactOnReturn: by("returner").filter(u => u.notes.resumedIntact).length, finishedAfterReturn: by("returner").filter(u => u.tasks[0]?.last?.pct === 100).length },
  dashboards: { multiServiceUsers: dash.length, showOneDoneOnePartialOneNew: dash.filter(d => d.ok).length, usersAudited: users.filter(u => u.notes.auditOk !== undefined).length, auditsMatching: users.filter(u => u.notes.auditOk).length },
  subtasks: {
    usersSingle: by("subtask_single").length, usersMultiple: by("subtask_multi").length,
    wanted: sum(subUsers, u => u.notes.subtasks.wanted), created: sum(subUsers, u => u.notes.subtasks.created),
    linkedOnParent: sum(subUsers, u => u.notes.subtasks.linked),
    openedWithCountableItems: sum(subUsers, u => u.notes.subtasks.childCountable),
    reached100: sum(subUsers, u => u.notes.subtasks.childReached100),
    rolledUpToParent: sum(subUsers, u => u.notes.subtasks.parentRolledUp),
  },
  admin: admin.ok ? { totalUsers: admin.data.totalUsers, totalTasks: admin.data.totalTasks, completedTasks: admin.data.completedTasks, harnessTasks: allTasks.length, harnessReadyShownToUsers: expectedReady, totalFeedback: admin.data.totalFeedback, totalReviews: admin.data.totalReviews } : { error: admin.status },
  statusCounts, unexpectedResponses: Object.fromEntries(unexpected()), failureSamples: failures.slice(0, 30),
  latencyMs: Object.fromEntries(Object.entries(lat).map(([k, v]) => [k, latencyStats(v)])),
  latencyAllMs: latencyStats(Object.values(lat).flat()),
  timeline,
};
writeFileSync(resPath(`04-${LABEL}.json`), JSON.stringify(summary, null, 1));
const { latencyMs, statusCounts: sc, timeline: tl, ...brief } = summary;
console.log(JSON.stringify(brief, null, 1));
console.log("latency by request type (ms):");
for (const [k, v] of Object.entries(summary.latencyMs)) console.log(`  ${k.padEnd(18)} n=${String(v.count).padStart(6)} avg=${v.avg} p50=${v.p50} p95=${v.p95} p99=${v.p99} max=${v.max}`);
