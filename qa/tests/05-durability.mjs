// Does user data survive a server restart?  Run `prepare`, restart the server, then run `verify`.
// Usage: node 05-durability.mjs prepare|verify [base-url]
import { client, basic, recorder, RUN_ID, TEST_PASSWORD, adminUser } from "./lib.mjs";
import { readFileSync, writeFileSync } from "node:fs";

const mode = process.argv[2];
const base = process.argv[3] || "http://localhost:8090";
const c = client(base);
const file = (n) => new URL(n, import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1").replace(/%20/g, " ");
const stateFile = file("../run/durability-state.json"); // local scratch only; holds a throwaway test password

if (mode === "prepare") {
  const name = `dur${RUN_ID}`;
  const auth = basic(name);
  await c.register(name);
  const full = (await c.createTask(auth, "PAN_INSTANT_EPAN")).data;
  for (const it of Object.keys(full.checklistStates)) await c.patchItem(auth, full.taskId, it, "COMPLETED");
  const part = (await c.createTask(auth, "PASSPORT_FRESH_ORDINARY")).data;
  const items = Object.keys(part.checklistStates);
  await c.patchItem(auth, part.taskId, items[0], "COMPLETED");
  await c.patchItem(auth, part.taskId, items[1], "MISSING");
  await c.patchItem(auth, part.taskId, items[2], "NOT_APPLICABLE");
  await c.patchItem(auth, part.taskId, "PASSPORT_REQ_AADHAAR_CARD", "MISSING");
  const child = (await c.createChild(auth, part.taskId, "PASSPORT_REQ_AADHAAR_CARD")).data;
  await c.patchItem(auth, child.taskId, Object.keys(child.checklistStates)[0], "COMPLETED");
  await c.feedback(auth, "PAN_INSTANT_EPAN", "SUGGESTION", "durability check");
  await c.review(auth, "PAN_INSTANT_EPAN", full.taskId, 4, "durability check");
  const snap = async (id) => (await c.getTask(auth, id)).data;
  const stats = (await c.adminStats((await adminUser(c)).auth)).data;
  writeFileSync(stateFile, JSON.stringify({
    name, password: TEST_PASSWORD,
    tasks: { full: await snap(full.taskId), part: await snap(part.taskId), child: await snap(child.taskId) },
    stats: { totalUsers: stats.totalUsers, totalTasks: stats.totalTasks, completedTasks: stats.completedTasks, totalFeedback: stats.totalFeedback, totalReviews: stats.totalReviews },
  }, null, 1));
  console.log(`prepared ${name}: stats`, JSON.stringify(stats && { users: stats.totalUsers, tasks: stats.totalTasks, completed: stats.completedTasks }));
} else if (mode === "verify") {
  const r = recorder("durability");
  const s = JSON.parse(readFileSync(stateFile, "utf8"));
  const auth = basic(s.name, s.password);
  const login = await c.verify(auth);
  r.check("DUR-01", "Durability", "Account still exists and can sign in after a restart", login.status === 200, `status ${login.status}`);
  const sorted = (o) => JSON.stringify(Object.entries(o || {}).sort());
  let orderChanged = 0;
  for (const [label, before] of Object.entries(s.tasks)) {
    const now = await c.getTask(auth, before.taskId);
    const same = now.ok && sorted(now.data.checklistStates) === sorted(before.checklistStates)
      && now.data.progressPercentage === before.progressPercentage && now.data.state === before.state
      && sorted(now.data.childTaskIds) === sorted(before.childTaskIds) && now.data.parentTaskId === before.parentTaskId;
    r.check(`DUR-02-${label}`, "Durability", `Checklist (${label}) has identical statuses and progress after a restart`, same,
      now.ok ? `${now.data.completedItems}/${now.data.totalItems} ${now.data.progressPercentage}% ${now.data.state}` : `status ${now.status}`);
    if (now.ok && Object.keys(now.data.checklistStates).join() !== Object.keys(before.checklistStates).join()) orderChanged++;
  }
  r.check("DUR-06", "Durability", "Checklist items come back in the same order after a restart", orderChanged === 0,
    `${orderChanged}/3 checklists list their items in a different order (the page shows items in whatever order the server returns)`);
  const rv = await c.checkReview(auth, s.tasks.full.taskId);
  r.check("DUR-03", "Durability", "Review is remembered after a restart", rv.ok && rv.data.reviewed === true, JSON.stringify(rv.data));
  const stats = (await c.adminStats((await adminUser(c)).auth)).data;
  const now = { totalUsers: stats.totalUsers, totalTasks: stats.totalTasks, completedTasks: stats.completedTasks, totalFeedback: stats.totalFeedback, totalReviews: stats.totalReviews };
  r.check("DUR-04", "Durability", "Site-wide totals are identical after a restart", JSON.stringify(now) === JSON.stringify(s.stats), `before ${JSON.stringify(s.stats)} / after ${JSON.stringify(now)}`);
  const parent = await c.getParent(auth, s.tasks.child.taskId);
  r.check("DUR-05", "Durability", "Subtask is still linked to its parent after a restart", parent.ok && parent.data.taskId === s.tasks.part.taskId, `status ${parent.status}`);
  r.save(file("../results/05-durability.json"), { base });
} else {
  console.log("usage: node 05-durability.mjs prepare|verify [base-url]");
}
