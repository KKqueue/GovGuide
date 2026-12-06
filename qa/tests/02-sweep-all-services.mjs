// Sweep of every service in the catalogue: can a user actually finish its checklist,
// do the numbers shown match the items shown, and which items can open a subtask?
// Usage: node 02-sweep-all-services.mjs [base-url]
import { client, basic, recorder, RUN_ID, pool } from "./lib.mjs";
import { writeFileSync } from "node:fs";

const base = process.argv[2] || "http://localhost:8090";
const c = client(base);
const r = recorder("sweep-all-services");
const out = (name) => new URL(`../results/${name}`, import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1").replace(/%20/g, " ");

const list = (await c.services()).data;
r.check("SWP-00", "Catalogue", "Catalogue lists 137 services", list.length === 137, `${list.length} services`);

const WORKERS = 8;
const users = [];
for (let i = 0; i < WORKERS; i++) {
  const name = `sw${RUN_ID}${i}`;
  const reg = await c.register(name);
  if (!reg.ok) throw new Error("cannot register sweep user");
  users.push(basic(name));
}

const rows = await pool(list, WORKERS, async (svc, idx) => {
  const auth = users[idx % WORKERS];
  const code = svc.serviceCode;
  const row = { code, name: svc.name, category: svc.category, errors: [] };
  const detail = await c.service(code);
  const reqs = detail.data?.requirements || [];
  row.requirements = reqs.length;
  row.blockingReqs = reqs.filter(q => q.blocking).length;
  row.hasOfficialLink = !!detail.data?.officialLinks?.application;

  const created = await c.createTask(auth, code);
  if (!created.ok) { row.errors.push(`create ${created.status}`); return row; }
  const t = created.data;
  const items = Object.keys(t.checklistStates);
  row.itemsShown = items.length;
  row.totalAtStart = t.totalItems;
  row.blockingAtStart = t.blockingItems;

  let last = null;
  for (const it of items) {
    last = await c.patchItem(auth, t.taskId, it, "COMPLETED");
    if (!last.ok) row.errors.push(`patch ${it} ${last.status}`);
  }
  const fin = (await c.getTask(auth, t.taskId)).data;
  row.completedItems = fin.completedItems;
  row.totalItems = fin.totalItems;
  row.progress = fin.progressPercentage;
  row.state = fin.state;

  // Subtask capability, on a fresh task so completed states do not interfere
  const t2 = (await c.createTask(auth, code)).data;
  row.subtasks = [];
  for (const it of items) {
    const ch = await c.createChild(auth, t2.taskId, it);
    if (ch.status === 200) {
      row.subtasks.push({ item: it, child: ch.data.serviceCode, childTaskId: ch.data.taskId, childItems: Object.keys(ch.data.checklistStates).length, childTotal: ch.data.totalItems });
    } else if (ch.status !== 404) {
      row.subtasks.push({ item: it, error: ch.status, message: (ch.body?.message || "").slice(0, 80) });
    }
  }
  row.parentTaskId = t2.taskId;
  row.auth = idx % WORKERS;
  return row;
});

const ok = rows.filter(x => x.errors.length === 0);
const full = rows.filter(x => x.progress === 100 && x.state === "READY_TO_APPLY");
const stuck = rows.filter(x => x.progress !== 100);
const notReady = rows.filter(x => x.progress === 100 && x.state !== "READY_TO_APPLY");
const zero = rows.filter(x => x.totalItems === 0);
const phantom = rows.filter(x => x.itemsShown > x.totalAtStart);
const noReqs = rows.filter(x => !x.itemsShown);
const noLink = rows.filter(x => !x.hasOfficialLink);

r.check("SWP-01", "Completion", "A checklist can be started for every service", ok.length === rows.length, `${ok.length}/${rows.length}; failures: ${rows.filter(x => x.errors.length).map(x => x.code + "[" + x.errors[0] + "]").slice(0, 8).join(", ") || "none"}`);
r.check("SWP-02", "Completion", "Marking every item Completed reaches 100% on every service", stuck.length === 0,
  `${rows.length - stuck.length}/${rows.length} reach 100%; stuck: ${stuck.map(x => `${x.code}(${x.completedItems}/${x.totalItems}=${x.progress}%)`).slice(0, 12).join(", ")}${stuck.length > 12 ? ` …+${stuck.length - 12}` : ""}`);
r.check("SWP-03", "Completion", "…and every service ends in Ready to apply", full.length === rows.length,
  `${full.length}/${rows.length} Ready; 100% but not Ready: ${notReady.map(x => x.code).slice(0, 10).join(", ") || "none"}`);
r.check("SWP-04", "Completion", "No service has a checklist with zero countable items", zero.length === 0, `${zero.length} services: ${zero.map(x => x.code).slice(0, 12).join(", ")}`);
r.check("SWP-05", "Completion", "Items shown to the user equal the items counted in progress", phantom.length === 0,
  `${phantom.length} services show more items than they count, e.g. ${phantom.slice(0, 8).map(x => `${x.code}(shows ${x.itemsShown}, counts ${x.totalAtStart})`).join(", ")}`);
r.check("SWP-06", "Catalogue", "Every service has at least one checklist item", noReqs.length === 0, `${noReqs.length} without items: ${noReqs.map(x => x.code).join(", ")}`);
r.check("SWP-07", "Catalogue", "Every service has an official application link for the finish button", noLink.length === 0, `${rows.length - noLink.length}/${rows.length} have one; missing: ${noLink.length}`);

// Subtask coverage
const allSubs = rows.flatMap(x => (x.subtasks || []).filter(s => s.child).map(s => ({ parent: x.code, ...s })));
const subErrors = rows.flatMap(x => (x.subtasks || []).filter(s => s.error).map(s => ({ parent: x.code, ...s })));
const withSubs = rows.filter(x => (x.subtasks || []).some(s => s.child));
const multi = rows.filter(x => (x.subtasks || []).filter(s => s.child).length >= 2);
const totalItemsShown = rows.reduce((a, x) => a + (x.itemsShown || 0), 0);
r.info("SWP-08", "Subtasks", "Subtask coverage across the catalogue",
  `${allSubs.length} of ${totalItemsShown} checklist items (${(allSubs.length * 100 / totalItemsShown).toFixed(1)}%) can open a prerequisite checklist; ${withSubs.length}/${rows.length} services have at least one; ${multi.length} services have two or more`);
const childBroken = allSubs.filter(s => s.childTotal === 0);
r.check("SWP-09", "Subtasks", "Every subtask opens with countable items", childBroken.length === 0, `${childBroken.length}/${allSubs.length} subtasks open with 0 countable items`);
r.check("SWP-10", "Subtasks", "Opening a subtask never causes a server error", subErrors.filter(s => s.error >= 500).length === 0,
  `${subErrors.length} non-404 refusals: ${[...new Set(subErrors.map(s => `${s.error} ${s.message}`))].slice(0, 4).join(" | ")}`);

// Wrong-target check: the subtask service should be related to the item name
const targets = {};
for (const s of allSubs) targets[s.child] = (targets[s.child] || 0) + 1;
r.info("SWP-11", "Subtasks", "Most common subtask targets", Object.entries(targets).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => `${k}:${v}`).join(", "));

// Nested chain: A --item--> B --item--> C
let chain = null;
for (const s of allSubs) {
  const row = rows.find(x => x.code === s.parent);
  const auth = users[row.auth];
  const childTask = (await c.getTask(auth, s.childTaskId)).data;
  for (const it of Object.keys(childTask.checklistStates)) {
    const g = await c.createChild(auth, s.childTaskId, it);
    if (g.status === 200) { chain = { a: s.parent, itemA: s.item, b: s.child, itemB: it, c: g.data.serviceCode, depthOk: g.data.rootTaskId === row.parentTaskId && g.data.parentTaskId === s.childTaskId }; break; }
  }
  if (chain) break;
}
r.check("SWP-12", "Subtasks", "A nested subtask (subtask of a subtask) can be created and keeps its root", !!chain && chain.depthOk,
  chain ? `${chain.a} > ${chain.itemA} > ${chain.b} > ${chain.itemB} > ${chain.c}` : "no two-level chain exists in the catalogue");

// Circular guard: find B whose item points back to A
const circ = subErrors.find(s => /Circular/.test(s.message));
r.info("SWP-13", "Subtasks", "Circular subtask guard", circ ? `seen on ${circ.parent} > ${circ.item}: ${circ.message}` : "no circular case arises at depth 1 (guard not exercised here)");

writeFileSync(out("02-sweep-rows.json"), JSON.stringify(rows.map(({ auth, ...x }) => x), null, 1));
r.save(out("02-sweep.json"), { base, aggregates: {
  services: rows.length, reach100: rows.length - stuck.length, readyToApply: full.length, zeroCountable: zero.length,
  showMoreThanCounted: phantom.length, itemsShown: totalItemsShown, subtaskCapableItems: allSubs.length,
  servicesWithSubtasks: withSubs.length, servicesWithMultipleSubtasks: multi.length, subtasksWithZeroItems: childBroken.length, chain,
} });
