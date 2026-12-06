// GovGuide functional API suite: auth, checklist lifecycle, dashboard data, subtasks,
// isolation, feedback/reviews, tracking, robustness and concurrency.
// Usage: node 01-functional.mjs [base-url]   (default http://localhost:8090, rate limit lifted)
import { client, basic, recorder, RUN_ID, TEST_PASSWORD, pool, adminUser } from "./lib.mjs";

const base = process.argv[2] || "http://localhost:8090";
const c = client(base);
const r = recorder("functional-api");
const U = (s) => `qa${RUN_ID}${s}`;
const SVC = "PASSPORT_FRESH_ORDINARY";

const pct = (t) => `${t.completedItems}/${t.totalItems} (${t.progressPercentage}%) ${t.state}`;
async function newUser(suffix) {
  const name = U(suffix);
  const reg = await c.register(name);
  if (!reg.ok) throw new Error(`setup: cannot register ${name}: ${reg.status}`);
  return { name, auth: basic(name) };
}
async function setAll(auth, task, state) {
  let last;
  for (const item of Object.keys(task.checklistStates)) last = await c.patchItem(auth, task.taskId, item, state);
  return last;
}

// ───────────────────────── A. Sign up / sign in ─────────────────────────
{
  const name = U("auth");
  const reg = await c.register(name);
  r.check("AUTH-01", "Auth", "Register a new user", reg.status === 200 && reg.body.registered === true, `status ${reg.status}`);

  const dup = await c.register(name);
  r.check("AUTH-02", "Auth", "Duplicate username is rejected", dup.status === 409, `status ${dup.status}`);

  const dupCase = await c.register(name.toUpperCase());
  r.check("AUTH-03", "Auth", "Duplicate username in different case is rejected", dupCase.status === 409, `status ${dupCase.status}`);

  const weak = [
    ["no digit", "abcdefghij"], ["no letter", "1234567890"], ["too short", "ab12"], ["empty", ""],
  ];
  for (const [label, pw] of weak) {
    const res = await c.register(U("weak" + label.replace(/\W/g, "")), pw);
    r.check(`AUTH-04-${label.replace(/\W/g, "")}`, "Auth", `Weak password rejected (${label})`, res.status === 400, `status ${res.status}`);
  }

  const badNames = [["space", "bad name"], ["at-sign", "user@example.com"], ["html", "<script>x</script>"], ["sql", "a' OR '1'='1"], ["unicode", "उपयोगकर्ता"], ["colon", "a:b"], ["65 chars", "a".repeat(65)]];
  for (const [label, n] of badNames) {
    const res = await c.register(n);
    r.check(`AUTH-05-${label.replace(/\W/g, "")}`, "Auth", `Invalid username rejected (${label})`, res.status === 400, `status ${res.status}`);
  }
  const badMsg = await c.register("bad name");
  r.check("AUTH-06", "Auth", "Validation error tells the user what is wrong", /username|alphanumeric/i.test(JSON.stringify(badMsg.body)), `message: "${badMsg.body?.message}"`);

  const ok = await c.verify(basic(name));
  r.check("AUTH-07", "Auth", "Sign in with correct password", ok.status === 200 && ok.body.username === name, `status ${ok.status}`);
  const wrong = await c.verify(basic(name, TEST_PASSWORD + "x"));
  r.check("AUTH-08", "Auth", "Sign in with wrong password is refused", wrong.status === 401, `status ${wrong.status}`);
  const ghost = await c.verify(basic(U("nobody")));
  r.check("AUTH-09", "Auth", "Sign in as unknown user is refused", ghost.status === 401, `status ${ghost.status}`);
  const upper = await c.verify(basic(name.toUpperCase()));
  r.check("AUTH-10", "Auth", "Username is case-insensitive at sign in", upper.status === 200, `status ${upper.status}`);
  const anon = await c.verify(undefined);
  r.check("AUTH-11", "Auth", "Verify without credentials is refused", anon.status === 401, `status ${anon.status}`);

  const malformed = await c.call("POST", "/auth/register", { body: "{not json", raw: true, headers: { "Content-Type": "application/json" } });
  r.check("AUTH-12", "Auth", "Malformed JSON body returns 400", malformed.status === 400, `status ${malformed.status}`);

  const colonPw = await c.register(U("colon"), "pa:ss:word1");
  const colonLogin = await c.verify(basic(U("colon"), "pa:ss:word1"));
  r.check("AUTH-13", "Auth", "Password containing ':' works", colonPw.status === 200 && colonLogin.status === 200, `register ${colonPw.status}, login ${colonLogin.status}`);

  const long72 = "Ab1" + "x".repeat(69);
  const longReg = await c.register(U("long"), long72);
  const longLogin = await c.verify(basic(U("long"), long72));
  r.check("AUTH-14", "Auth", "72-character password accepted and usable (form allows up to 72)", longReg.status === 200 && longLogin.status === 200, `register ${longReg.status} ${longReg.body?.message || ""}, login ${longLogin.status}`);
  const tooLong = await c.register(U("long2"), "Ab1" + "x".repeat(70));
  r.check("AUTH-15", "Auth", "73-character password rejected with a clear message", tooLong.status === 400 && /72/.test(tooLong.body?.message || ""), `status ${tooLong.status} ${tooLong.body?.message || ""}`);
}

// ───────────────────────── B. Checklist lifecycle ─────────────────────────
const A = await newUser("a");
const B = await newUser("b");
const ADM = await adminUser(c);
let fullTask;
{
  const created = await c.createTask(A.auth, SVC);
  const t = created.data;
  const items = Object.keys(t?.checklistStates || {});
  r.check("CHK-01", "Checklist", "Start checklist creates task with all items Not reviewed at 0%",
    created.status === 200 && items.length > 0 && items.every(i => t.checklistStates[i] === "NOT_REVIEWED") && t.progressPercentage === 0 && t.state === "PREPARING_DOCUMENTS",
    `${items.length} items, ${pct(t)}`);

  // Every status the UI offers
  const uiStates = ["AVAILABLE", "IN_PROGRESS", "COMPLETED", "MISSING", "UPDATE_REQUIRED", "NOT_APPLICABLE", "NOT_REVIEWED"];
  const stateResults = [];
  for (const s of uiStates) {
    const res = await c.patchItem(A.auth, t.taskId, items[0], s);
    stateResults.push(`${s}:${res.status}${res.ok && res.data.checklistStates[items[0]] === s ? "" : "!"}`);
  }
  r.check("CHK-02", "Checklist", "All 7 statuses can be set on an item", stateResults.every(x => x.endsWith(":200")), stateResults.join(" "));

  const bad = await c.patchItem(A.auth, t.taskId, items[0], "DONE");
  r.check("CHK-03", "Checklist", "Unknown status value is rejected", bad.status === 400, `status ${bad.status}`);
  const badItem = await c.patchItem(A.auth, t.taskId, "NO_SUCH_ITEM", "COMPLETED");
  r.check("CHK-04", "Checklist", "Unknown checklist item returns 404", badItem.status === 404, `status ${badItem.status}`);
  const badTask = await c.patchItem(A.auth, "00000000-0000-0000-0000-000000000000", items[0], "COMPLETED");
  r.check("CHK-05", "Checklist", "Unknown task returns 404", badTask.status === 404, `status ${badTask.status}`);

  // Drop-off: complete 3 items and leave
  for (const i of items.slice(0, 3)) await c.patchItem(A.auth, t.taskId, i, "COMPLETED");
  const partial = (await c.getTask(A.auth, t.taskId)).data;
  r.check("CHK-06", "Checklist", "Partial progress (3 items then leave) is stored and read back",
    partial.completedItems === 3 && items.slice(0, 3).every(i => partial.checklistStates[i] === "COMPLETED") && partial.state === "PREPARING_DOCUMENTS",
    pct(partial));
  r.check("CHK-07", "Checklist", "Partial progress percentage is correct", partial.progressPercentage === Math.round(300 / partial.totalItems), `expected ${Math.round(300 / partial.totalItems)}%, got ${partial.progressPercentage}%`);

  // Complete everything
  const done = (await setAll(A.auth, partial, "COMPLETED")).data;
  r.check("CHK-08", "Checklist", "Completing every item reaches 100% and Ready to apply",
    done.progressPercentage === 100 && done.state === "READY_TO_APPLY" && done.remainingItems === 0, pct(done));
  const reread = (await c.getTask(A.auth, t.taskId)).data;
  r.check("CHK-09", "Checklist", "Completed checklist reads back as 100% later", reread.progressPercentage === 100 && reread.state === "READY_TO_APPLY", pct(reread));
  fullTask = reread;

  const again = await c.patchItem(A.auth, t.taskId, items[0], "COMPLETED");
  r.check("CHK-10", "Checklist", "Setting the same status twice is harmless", again.status === 200 && again.data.progressPercentage === 100, `status ${again.status}`);

  // Un-complete on a second task so the 100% task stays for the dashboard test
  const t2 = (await c.createTask(A.auth, SVC)).data;
  r.info("CHK-11", "Checklist", "Same user can start the same service twice through the API", `second task id differs: ${t2.taskId !== t.taskId} (the page asks the server for an existing checklist before creating one)`);
  await setAll(A.auth, t2, "COMPLETED");
  const undone = (await c.patchItem(A.auth, t2.taskId, items[1], "MISSING")).data;
  r.check("CHK-12", "Checklist", "Un-completing an item drops the task back below 100%", undone.progressPercentage < 100 && undone.state === "PREPARING_DOCUMENTS", pct(undone));

  // "I have it" on everything
  const t3 = (await c.createTask(A.auth, SVC)).data;
  const avail = (await setAll(A.auth, t3, "AVAILABLE")).data;
  r.check("CHK-13", "Checklist", "Marking every item 'Available (I have it)' counts as progress", avail.progressPercentage === 100 && avail.state === "READY_TO_APPLY", pct(avail));

  // Not applicable handling
  const svcDetail = (await c.service(SVC)).data;
  const requiredItem = svcDetail.requirements.find(q => q.blocking).requirementCode; // a required (blocking) item
  const others = items.filter(i => i !== requiredItem);
  const t4 = (await c.createTask(A.auth, SVC)).data;
  const na1 = (await c.patchItem(A.auth, t4.taskId, requiredItem, "NOT_APPLICABLE")).data;
  r.check("CHK-14", "Checklist", "Not applicable item is removed from the total", na1.totalItems === t4.totalItems - 1, `total ${t4.totalItems} -> ${na1.totalItems}`);
  for (const i of others) await c.patchItem(A.auth, t4.taskId, i, "COMPLETED");
  const naDone = (await c.getTask(A.auth, t4.taskId)).data;
  r.check("CHK-15", "Checklist", "One item Not applicable + rest Completed = 100%", naDone.progressPercentage === 100, pct(naDone));
  r.check("CHK-16", "Checklist", "…and the task status shown to the user is Ready to apply", naDone.state === "READY_TO_APPLY",
    `${pct(naDone)}, blocking ${naDone.completedBlockingItems}/${naDone.blockingItems}`);
  // The stored status (what admin statistics count) must agree with what the user is shown.
  const before = (await c.adminStats(ADM.auth)).data?.completedTasks;
  const t4b = (await c.createTask(A.auth, SVC)).data;
  await c.patchItem(A.auth, t4b.taskId, requiredItem, "NOT_APPLICABLE");
  for (const i of others) await c.patchItem(A.auth, t4b.taskId, i, "COMPLETED");
  const shown = (await c.getTask(A.auth, t4b.taskId)).data.state;
  const afterCount = (await c.adminStats(ADM.auth)).data?.completedTasks;
  r.check("CHK-22", "Checklist", "Stored status matches the status shown when a required item is Not applicable", shown === "READY_TO_APPLY" && afterCount === before + 1,
    `user sees ${shown}; admin 'completed' count moved ${before} -> ${afterCount} (the admin dashboard and subtask roll-up use the stored status)`);
  const t5 = (await c.createTask(A.auth, SVC)).data;
  const allNa = (await setAll(A.auth, t5, "NOT_APPLICABLE")).data;
  r.check("CHK-17", "Checklist", "Every item Not applicable is not reported as ready", allNa.state !== "READY_TO_APPLY", pct(allNa));

  // Required-only completion
  const svc = (await c.service(SVC)).data;
  const optional = svc.requirements.filter(q => !q.blocking).map(q => q.requirementCode);
  const t6 = (await c.createTask(A.auth, SVC)).data;
  for (const i of items.filter(i => !optional.includes(i))) await c.patchItem(A.auth, t6.taskId, i, "COMPLETED");
  const reqOnly = (await c.getTask(A.auth, t6.taskId)).data;
  r.check("CHK-18", "Checklist", "Status and percentage agree when only required items are done", (reqOnly.state === "READY_TO_APPLY") === (reqOnly.progressPercentage === 100),
    `${pct(reqOnly)} with ${optional.length} optional item left`);

  const noSvc = await c.createTask(A.auth, "NO_SUCH_SERVICE");
  r.check("CHK-19", "Checklist", "Starting a checklist for an unknown service returns 404", noSvc.status === 404, `status ${noSvc.status}`);
  const blank = await c.call("POST", "/tasks", { auth: A.auth, body: { serviceCode: "" } });
  r.check("CHK-20", "Checklist", "Blank service code returns 400", blank.status === 400, `status ${blank.status}`);
  const lower = await c.createTask(A.auth, SVC.toLowerCase());
  r.info("CHK-21", "Checklist", "Lower-case service code", `status ${lower.status} (API is case-sensitive; the UI upper-cases)`);
}

// ───────────────────────── C. Dashboard / profile data ─────────────────────────
{
  const P = await newUser("p");
  const done = (await c.createTask(P.auth, "PAN_INSTANT_EPAN")).data;
  await setAll(P.auth, done, "COMPLETED");
  const part = (await c.createTask(P.auth, SVC)).data;
  for (const i of Object.keys(part.checklistStates).slice(0, 2)) await c.patchItem(P.auth, part.taskId, i, "COMPLETED");
  const untouched = (await c.createTask(P.auth, "AADHAAR_NEW_ENROLLMENT")).data;

  const [d, p, u] = await Promise.all([done, part, untouched].map(t => c.getTask(P.auth, t.taskId).then(x => x.data)));
  r.check("PROF-01", "Profile", "Completed service reads as 100% for the dashboard", d.progressPercentage === 100, `PAN: ${pct(d)}`);
  r.check("PROF-02", "Profile", "Abandoned-midway service reads as in progress", p.progressPercentage > 0 && p.progressPercentage < 100, `Passport: ${pct(p)}`);
  r.check("PROF-03", "Profile", "Started-but-untouched service reads as 0%", u.progressPercentage === 0 && u.completedItems === 0, `Aadhaar: ${pct(u)}`);
  const total = d.totalItems + p.totalItems + u.totalItems, comp = d.completedItems + p.completedItems + u.completedItems;
  r.check("PROF-04", "Profile", "Dashboard totals add up across services", comp === d.totalItems + 2, `${comp}/${total} items = ${Math.round(comp * 100 / total)}% overall`);

  const list = await c.call("GET", "/tasks", { auth: P.auth });
  const listed = list.ok ? list.data.map(t => t.taskId) : [];
  r.check("PROF-05", "Profile", "Server lists a user's own checklists (needed for other devices/browsers)",
    list.status === 200 && [done, part, untouched].every(t => listed.includes(t.taskId)), `GET /api/v1/tasks -> ${list.status}, ${listed.length} checklists`);
  const mineOnly = await c.call("GET", "/tasks", { auth: B.auth });
  r.check("PROF-06", "Profile", "The list holds only the caller's own checklists", mineOnly.ok && !mineOnly.data.some(t => listed.includes(t.taskId)), `user B sees ${mineOnly.data?.length} checklists`);
  const forService = await c.call("GET", "/tasks?serviceCode=PAN_INSTANT_EPAN", { auth: P.auth });
  r.check("PROF-07", "Profile", "The list can be narrowed to one service (what 'Start checklist' asks)", forService.ok && forService.data.length === 1 && forService.data[0].taskId === done.taskId, `${forService.data?.length} checklist`);
}

// ───────────────────────── D. Subtasks ─────────────────────────
{
  const S = await newUser("s");
  const parent = (await c.createTask(S.auth, SVC)).data;
  const item = "PASSPORT_REQ_AADHAAR_CARD";
  await c.patchItem(S.auth, parent.taskId, item, "MISSING"); // what the UI does before offering the subtask link
  const ch = await c.createChild(S.auth, parent.taskId, item);
  const child = ch.data;
  r.check("SUB-01", "Subtasks", "Single subtask is created for a checklist item",
    ch.status === 200 && child.serviceCode === "AADHAAR_NEW_ENROLLMENT" && child.parentTaskId === parent.taskId && child.parentChecklistItemId === item && child.rootTaskId === parent.taskId,
    `status ${ch.status}, child service ${child?.serviceCode}`);
  const p1 = (await c.getTask(S.auth, parent.taskId)).data;
  r.check("SUB-02", "Subtasks", "Parent records the link to its subtask", Object.values(p1.childTaskIds).includes(child.taskId), JSON.stringify(p1.childTaskIds));
  const again = await c.createChild(S.auth, parent.taskId, item);
  r.check("SUB-03", "Subtasks", "Opening the same subtask again returns the existing one (no duplicate)", again.status === 200 && again.data.taskId === child.taskId, `same id: ${again.data?.taskId === child.taskId}`);
  const up = await c.getParent(S.auth, child.taskId);
  r.check("SUB-04", "Subtasks", "Subtask can navigate back to its parent", up.status === 200 && up.data.taskId === parent.taskId, `status ${up.status}`);
  const rootUp = await c.getParent(S.auth, parent.taskId);
  r.check("SUB-05", "Subtasks", "Top-level task has no parent (404)", rootUp.status === 404, `status ${rootUp.status}`);

  // Multiple subtasks under one parent: the scholarship portal lists three prerequisites.
  const multiItems = ["NSP_REQ_AADHAAR", "NSP_REQ_CASTE_CERTIFICATE", "NSP_REQ_INCOME_CERTIFICATE"];
  const multi = (await c.createTask(S.auth, "NATIONAL_SCHOLARSHIP_PORTAL")).data;
  const more = [];
  for (const it of multiItems) {
    await c.patchItem(S.auth, multi.taskId, it, "MISSING");
    more.push(await c.createChild(S.auth, multi.taskId, it));
  }
  const p2 = (await c.getTask(S.auth, multi.taskId)).data;
  const kids = Object.values(p2.childTaskIds);
  r.check("SUB-06", "Subtasks", "Multiple subtasks (3) can hang off one parent checklist",
    more.every(m => m.status === 200) && kids.length === 3 && new Set(kids).size === 3,
    `children: ${more.map(m => m.data?.serviceCode).join(", ")}`);

  // Does the subtask checklist actually work?
  r.check("SUB-07", "Subtasks", "Subtask shows its own checklist items as countable", child.totalItems > 0 && child.totalItems === Object.keys(child.checklistStates).length,
    `${Object.keys(child.checklistStates).length} items listed, totalItems=${child.totalItems}`);
  const childDone = (await setAll(S.auth, child, "COMPLETED")).data;
  r.check("SUB-08", "Subtasks", "Completing every subtask item reaches 100%", childDone.progressPercentage === 100 && childDone.state === "READY_TO_APPLY", pct(childDone));
  const p3 = (await c.getTask(S.auth, parent.taskId)).data;
  r.check("SUB-09", "Subtasks", "Finishing a subtask auto-completes the parent item", p3.checklistStates[item] === "COMPLETED", `parent item is ${p3.checklistStates[item]}`);

  // Reference: the same child service started on its own DOES complete
  const standalone = (await c.createTask(S.auth, "AADHAAR_NEW_ENROLLMENT")).data;
  const standaloneDone = (await setAll(S.auth, standalone, "COMPLETED")).data;
  r.check("SUB-10", "Subtasks", "Same service started directly (not as a subtask) completes normally", standaloneDone.progressPercentage === 100, pct(standaloneDone));

  // Finish all three subtasks
  for (const m of more) if (m.ok) await setAll(S.auth, m.data, "COMPLETED");
  const p4 = (await c.getTask(S.auth, multi.taskId)).data;
  const autoDone = multiItems.filter(i => p4.checklistStates[i] === "COMPLETED").length;
  r.check("SUB-11", "Subtasks", "All three finished subtasks roll up to the parent", autoDone === 3, `${autoDone}/3 parent items auto-completed`);

  // Nested (grandchild): e-Way Bill > GST registration > Aadhaar, finished from the bottom up
  const top = (await c.createTask(S.auth, "E_WAY_BILL")).data;
  const mid = await c.createChild(S.auth, top.taskId, "EWB_REQ_GSTIN");
  const nested = mid.ok ? await c.createChild(S.auth, mid.data.taskId, "GST_REQ_AADHAAR") : mid;
  r.check("SUB-12", "Subtasks", "Nested subtask (subtask of a subtask) can be created via API", nested.ok && nested.data.rootTaskId === top.taskId,
    nested.ok ? `E_WAY_BILL > ${mid.data.serviceCode} > ${nested.data.serviceCode}, root preserved` : `status ${nested.status}`);
  if (nested.ok) {
    await setAll(S.auth, nested.data, "COMPLETED");
    const midAfter = (await c.getTask(S.auth, mid.data.taskId)).data;
    r.check("SUB-18", "Subtasks", "Finishing the nested subtask ticks the item above it", midAfter.checklistStates.GST_REQ_AADHAAR === "COMPLETED", `GST item is ${midAfter.checklistStates.GST_REQ_AADHAAR}`);
    await setAll(S.auth, midAfter, "COMPLETED");
    const topAfter = (await c.getTask(S.auth, top.taskId)).data;
    r.check("SUB-19", "Subtasks", "…and finishing that subtask ticks the top-level item", topAfter.checklistStates.EWB_REQ_GSTIN === "COMPLETED", `e-Way Bill item is ${topAfter.checklistStates.EWB_REQ_GSTIN}`);
  }

  // Circular prevention: Aadhaar child must not open Passport again... use a service whose item points back
  const circParent = (await c.createTask(S.auth, "AADHAAR_NEW_ENROLLMENT")).data;
  const tried = [];
  for (const it of Object.keys(circParent.checklistStates)) {
    const g = await c.createChild(S.auth, circParent.taskId, it);
    tried.push(`${it.replace("AADHAAR_", "")}:${g.status}${g.ok ? ">" + g.data.serviceCode : ""}`);
  }
  r.info("SUB-13", "Subtasks", "Subtask availability for Aadhaar enrolment items", tried.join(" | "));

  const none = await c.createChild(S.auth, parent.taskId, "PASSPORT_REQ_PHOTOGRAPH");
  r.check("SUB-14", "Subtasks", "Item with no prerequisite service answers 404 with a clear message", none.status === 404 && /No verified applicable prerequisite/.test(none.body?.message || ""), `status ${none.status}`);
  const stranger = await c.createChild(B.auth, parent.taskId, item);
  r.check("SUB-15", "Subtasks", "Another user cannot open subtasks on my checklist", stranger.status === 404, `status ${stranger.status}`);
  const strangerRead = await c.getTask(B.auth, child.taskId);
  r.check("SUB-16", "Subtasks", "Another user cannot read my subtask", strangerRead.status === 404, `status ${strangerRead.status}`);

  // State a parent item gets when a subtask is opened on a Not-reviewed item
  const p5 = (await c.createTask(S.auth, SVC)).data;
  await c.createChild(S.auth, p5.taskId, item);
  const p5b = (await c.getTask(S.auth, p5.taskId)).data;
  r.info("SUB-17", "Subtasks", "Parent item status after opening a subtask on a Not reviewed item", `${p5b.checklistStates[item]}`);
}

// ───────────────────────── E. Isolation & access control ─────────────────────────
{
  const anonTask = await c.getTask(undefined, fullTask.taskId);
  r.check("SEC-01", "Security", "Checklist cannot be read without signing in", anonTask.status === 401, `status ${anonTask.status}`);
  const bRead = await c.getTask(B.auth, fullTask.taskId);
  r.check("SEC-02", "Security", "User B cannot read user A's checklist", bRead.status === 404, `status ${bRead.status}`);
  const bWrite = await c.patchItem(B.auth, fullTask.taskId, Object.keys(fullTask.checklistStates)[0], "MISSING");
  r.check("SEC-03", "Security", "User B cannot change user A's checklist", bWrite.status === 404, `status ${bWrite.status}`);
  const aStill = (await c.getTask(A.auth, fullTask.taskId)).data;
  r.check("SEC-04", "Security", "User A's data unchanged after B's attempt", aStill.progressPercentage === 100, pct(aStill));

  const anonAdmin = await c.adminStats(undefined);
  r.check("SEC-05", "Security", "Admin stats need sign-in", anonAdmin.status === 401, `status ${anonAdmin.status}`);
  const named = await Promise.all([c.adminStats(ADM.auth), c.adminUsers(ADM.auth), c.adminFeedback(ADM.auth), c.adminReviews(ADM.auth)]);
  r.check("SEC-16", "Security", "The named admin account can open all four admin lists", named.every(x => x.status === 200), `statuses ${named.map(x => x.status).join(",")}`);
  const stats = await c.adminStats(B.auth);
  r.check("SEC-06", "Security", "Ordinary user is refused admin statistics", stats.status === 403, `status ${stats.status}`);
  const users = await c.adminUsers(B.auth);
  r.check("SEC-07", "Security", "Ordinary user is refused the full list of usernames", users.status === 403, `status ${users.status}${users.ok ? `, received ${users.data.total} usernames` : ""}`);
  const fbAll = await c.adminFeedback(B.auth);
  r.check("SEC-08", "Security", "Ordinary user is refused all feedback", fbAll.status === 403, `status ${fbAll.status}`);
  const rvAll = await c.adminReviews(B.auth);
  r.check("SEC-09", "Security", "Ordinary user is refused all reviews", rvAll.status === 403, `status ${rvAll.status}`);
  const reload = await c.call("POST", "/services/_reload", { auth: B.auth });
  r.check("SEC-10", "Security", "Ordinary user is refused the content-reload command", reload.status === 403, `status ${reload.status}`);
  const reloadAnon = await c.call("POST", "/services/_reload", {});
  r.check("SEC-11", "Security", "Content-reload needs sign-in", reloadAnon.status === 401, `status ${reloadAnon.status}`);

  const h = (await c.health()).headers;
  r.check("SEC-12", "Security", "Security headers present (nosniff, frame deny, CSP, referrer policy)",
    h.get("x-content-type-options") === "nosniff" && h.get("x-frame-options") === "DENY" && !!h.get("content-security-policy") && !!h.get("referrer-policy"),
    `CSP: ${(h.get("content-security-policy") || "").slice(0, 60)}…`);

  const evil = await c.call("GET", "/services", { headers: { Origin: "https://evil.example" } });
  r.check("SEC-13", "Security", "Cross-origin request from unknown site is not allowed", !evil.headers.get("access-control-allow-origin"), `status ${evil.status}, ACAO: ${evil.headers.get("access-control-allow-origin")}`);
  const good = await c.call("GET", "/services", { headers: { Origin: "https://govguide.pages.dev" } });
  r.check("SEC-14", "Security", "Cross-origin request from govguide.pages.dev is allowed", good.headers.get("access-control-allow-origin") === "https://govguide.pages.dev", `ACAO: ${good.headers.get("access-control-allow-origin")}`);

  const err = await c.getTask(A.auth, "not-a-uuid'; DROP TABLE user_task;--");
  r.check("SEC-15", "Security", "Injection-style task id is handled safely with no stack trace", [400, 404].includes(err.status) && !/Exception|at com\./.test(JSON.stringify(err.body)), `status ${err.status}`);
}

// ───────────────────────── F. Feedback & reviews ─────────────────────────
{
  const fb = await c.feedback(A.auth, SVC, "SUGGESTION", "QA feedback <img src=x onerror=alert(1)>");
  r.check("FB-01", "Feedback", "Signed-in user can submit feedback", fb.status === 200 && fb.data.submitted === true, `status ${fb.status}`);
  const anonFb = await c.feedback(undefined, SVC, "BUG", "anon");
  r.check("FB-02", "Feedback", "Feedback needs sign-in", anonFb.status === 401, `status ${anonFb.status}`);
  const big = await c.feedback(A.auth, SVC, "BUG", "x".repeat(2001));
  r.check("FB-03", "Feedback", "Feedback over 2000 characters is rejected", big.status === 400, `status ${big.status}`);
  const anyType = await c.feedback(A.auth, SVC, "NOT_A_REAL_TYPE", "type check");
  r.check("FB-04", "Feedback", "Unknown feedback type is rejected", anyType.status === 400, `status ${anyType.status}`);
  const ghostSvc = await c.feedback(A.auth, "NO_SUCH_SERVICE", "BUG", "service check");
  r.check("FB-05", "Feedback", "Feedback for a non-existent service is rejected", ghostSvc.status >= 400, `status ${ghostSvc.status}`);

  const pub = await c.call("GET", `/feedback/service/${SVC}`);
  const leak = pub.ok && (pub.data.feedback || []).some(f => f.username);
  r.check("FB-06", "Feedback", "Public feedback list does not expose usernames", pub.ok && !leak, `status ${pub.status}, fields: ${Object.keys((pub.data?.feedback || [{}])[0] || {}).join(",")}`);

  const rv = await c.review(A.auth, SVC, fullTask.taskId, 5, "QA review");
  r.check("RV-01", "Reviews", "User can review a completed checklist", rv.status === 200, `status ${rv.status}`);
  const chk = await c.checkReview(A.auth, fullTask.taskId);
  r.check("RV-02", "Reviews", "Review status is remembered", chk.ok && chk.data.reviewed === true, JSON.stringify(chk.data));
  const dupRv = await c.review(A.auth, SVC, fullTask.taskId, 4, "again");
  r.check("RV-03", "Reviews", "Second review of the same checklist is refused", dupRv.status === 409, `status ${dupRv.status}`);
  for (const bad of [0, 6, -1]) {
    const res = await c.review(A.auth, SVC, fullTask.taskId + bad, bad, "bad rating");
    r.check(`RV-04-${bad}`, "Reviews", `Rating ${bad} is rejected`, res.status === 400, `status ${res.status}`);
  }
  const fake = await c.review(B.auth, SVC, "task-that-does-not-exist", 1, "review without ever using the service");
  r.check("RV-05", "Reviews", "Review for a checklist that does not exist is refused", fake.status === 404, `status ${fake.status}`);
  const theirs = await c.review(B.auth, SVC, fullTask.taskId, 1, "review of someone else's checklist");
  r.check("RV-07", "Reviews", "Review of another user's checklist is refused", theirs.status === 404, `status ${theirs.status}`);
  const unfinished = (await c.createTask(B.auth, SVC)).data;
  const early = await c.review(B.auth, SVC, unfinished.taskId, 5, "review before finishing");
  r.check("RV-08", "Reviews", "Review of an unfinished checklist is refused", early.status === 409, `status ${early.status}`);
  const pubRv = await c.call("GET", `/reviews/service/${SVC}`);
  const rvLeak = pubRv.ok && (pubRv.data.reviews || []).some(x => x.username);
  r.check("RV-06", "Reviews", "Public review list does not expose usernames", pubRv.ok && !rvLeak, `fields: ${Object.keys((pubRv.data?.reviews || [{}])[0] || {}).join(",")}`);
}

// ───────────────────────── G. Application tracking ─────────────────────────
{
  const none = await c.taskApplication(A.auth, fullTask.taskId);
  r.check("TRK-01", "Tracking", "No tracking record yet answers 404", none.status === 404, `status ${none.status}`);
  const made = await c.call("POST", "/applications", { auth: A.auth, body: { taskId: fullTask.taskId, status: "READY_TO_APPLY", notes: "qa" } });
  r.check("TRK-02", "Tracking", "Create a tracking record for a checklist", made.status === 200 && !!made.data.applicationId, `status ${made.status}`);
  const id = made.data?.applicationId;
  const fwd = await c.call("PATCH", `/applications/${id}`, { auth: A.auth, body: { status: "SUBMITTED", submissionDate: "2026-12-01" } });
  r.check("TRK-03", "Tracking", "Allowed status move (Ready → Submitted)", fwd.status === 200 && fwd.data.status === "SUBMITTED", `status ${fwd.status}`);
  const back = await c.call("PATCH", `/applications/${id}`, { auth: A.auth, body: { status: "PLANNING" } });
  r.check("TRK-04", "Tracking", "Backward status move is refused", back.status === 400, `status ${back.status}`);
  const dates = await c.call("PATCH", `/applications/${id}`, { auth: A.auth, body: { completionDate: "2026-11-01" } });
  r.check("TRK-05", "Tracking", "Completion date before submission date is refused", dates.status === 400, `status ${dates.status}`);
  const link = await c.call("PATCH", `/applications/${id}`, { auth: A.auth, body: { trackingLink: "javascript:alert(1)" } });
  r.check("TRK-06", "Tracking", "Non-http tracking link is refused", link.status === 400, `status ${link.status}`);
  const other = await c.call("GET", `/applications/${id}`, { auth: B.auth });
  r.check("TRK-07", "Tracking", "Another user cannot read my tracking record", other.status === 404, `status ${other.status}`);
  const forTask = await c.taskApplication(A.auth, fullTask.taskId);
  r.check("TRK-08", "Tracking", "Tracking record is found from its checklist", forTask.status === 200 && forTask.data.applicationId === id, `status ${forTask.status}`);
  r.info("TRK-09", "Tracking", "Tracking API exists but the React page never creates records", "the page only calls GET /tasks/{id}/application, which always 404s for UI users");
}

// ───────────────────────── H. Robustness ─────────────────────────
{
  const del = await c.call("DELETE", `/tasks/${fullTask.taskId}`, { auth: A.auth });
  r.check("ROB-01", "Robustness", "Unsupported method answers 405, not a server error", del.status === 405, `DELETE /tasks/{id} -> ${del.status}`);
  const text = await c.call("POST", "/tasks", { auth: A.auth, body: "serviceCode=X", raw: true, headers: { "Content-Type": "text/plain" } });
  r.check("ROB-02", "Robustness", "Wrong content type answers 415, not a server error", text.status === 415, `status ${text.status}`);
  const noParam = await c.call("GET", "/offices");
  r.check("ROB-03", "Robustness", "Missing required query parameter answers 400, not a server error", noParam.status === 400, `GET /offices -> ${noParam.status}`);
  const office = await c.call("GET", `/offices?serviceId=${SVC}&pinCode=600001`);
  r.info("ROB-04", "Robustness", "Office search", `status ${office.status}: ${JSON.stringify(office.data).slice(0, 140)}`);
  const hugeCtx = {}; for (let i = 0; i < 20000; i++) hugeCtx["k" + i] = "v".repeat(40);
  const huge = await c.createTask(A.auth, SVC, hugeCtx);
  r.check("ROB-05", "Robustness", "Oversized task context (~1 MB of junk) is rejected", huge.status === 400, `status ${huge.status}`);
  const nullCtx = await c.createTask(A.auth, SVC, { "applicant.state": null });
  r.check("ROB-08", "Robustness", "A blank answer in the task context answers 400, not a server error", nullCtx.status === 400, `status ${nullCtx.status}`);
  const longCode = await c.createTask(A.auth, "X".repeat(101));
  r.check("ROB-09", "Robustness", "Over-long service code answers 400", longCode.status === 400, `status ${longCode.status}`);
  const notFound = await c.call("GET", "/nope");
  r.check("ROB-06", "Robustness", "Unknown API path needs auth or 404 (no error leak)", [401, 404].includes(notFound.status), `status ${notFound.status}`);
  const svcMissing = await c.service("NO_SUCH_SERVICE");
  r.check("ROB-07", "Robustness", "Unknown service returns 404", svcMissing.status === 404, `status ${svcMissing.status}`);
}

// ───────────────────────── I. Concurrency ─────────────────────────
{
  const C = await newUser("c");
  // Two browser tabs / fast clicking: parallel updates to different items of one checklist
  const t = (await c.createTask(C.auth, SVC)).data;
  const items = Object.keys(t.checklistStates);
  const res = await Promise.all(items.map(i => c.patchItem(C.auth, t.taskId, i, "COMPLETED")));
  const okCount = res.filter(x => x.status === 200).length;
  const codes = [...new Set(res.map(x => x.status))].join(",");
  const after = (await c.getTask(C.auth, t.taskId)).data;
  const stored = items.filter(i => after.checklistStates[i] === "COMPLETED").length;
  r.check("CON-01", "Concurrency", "8 simultaneous item updates on one checklist all succeed", okCount === items.length, `${okCount}/${items.length} succeeded (statuses ${codes})`);
  r.check("CON-02", "Concurrency", "No update that reported success was lost", stored >= okCount, `${okCount} reported OK, ${stored} actually stored`);
  r.check("CON-03", "Concurrency", "Rejected simultaneous update answers 409 Conflict (so the page can retry)", res.filter(x => x.status !== 200).every(x => x.status === 409), `failure statuses: ${[...new Set(res.filter(x => x.status !== 200).map(x => x.status))].join(",") || "none"}`);

  // Double-click sign-up
  const name = U("race");
  const regs = await Promise.all(Array.from({ length: 10 }, () => c.register(name)));
  const wins = regs.filter(x => x.status === 200).length;
  r.check("CON-04", "Concurrency", "10 simultaneous sign-ups for one username create exactly one account", wins === 1, `${wins} succeeded; statuses ${[...new Set(regs.map(x => x.status))].join(",")}`);
  r.check("CON-05", "Concurrency", "Losing sign-ups get 409 (username taken)", regs.filter(x => x.status !== 200).every(x => x.status === 409), `statuses ${[...new Set(regs.filter(x => x.status !== 200).map(x => x.status))].join(",")}`);

  // Double-click "view prerequisite checklist"
  const p = (await c.createTask(C.auth, SVC)).data;
  const kids = await Promise.all(Array.from({ length: 8 }, () => c.createChild(C.auth, p.taskId, "PASSPORT_REQ_AADHAAR_CARD")));
  const ids = new Set(kids.filter(x => x.ok).map(x => x.data.taskId));
  r.check("CON-06", "Concurrency", "8 simultaneous 'open subtask' clicks create exactly one subtask", ids.size === 1 && kids.every(x => x.ok), `${ids.size} distinct subtasks; statuses ${[...new Set(kids.map(x => x.status))].join(",")}`);

  // Many users at once
  const many = await pool(Array.from({ length: 40 }, (_, i) => i), 20, async (i) => {
    const u = await newUser("m" + i);
    const task = await c.createTask(u.auth, "PAN_INSTANT_EPAN");
    if (!task.ok) return false;
    const fin = await setAll(u.auth, task.data, "COMPLETED");
    return fin.ok && fin.data.progressPercentage === 100;
  });
  r.check("CON-07", "Concurrency", "40 users completing a checklist at the same time all finish at 100%", many.every(Boolean), `${many.filter(Boolean).length}/40`);
}

r.save(new URL("../results/01-functional.json", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1").replace(/%20/g, " "), { base });
