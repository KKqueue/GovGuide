// Request-limit behaviour with the server's default (production) settings:
//   signed-in calls are counted per account, sign-ups and wrong passwords per client address,
//   an account locks for a few minutes after repeated wrong passwords, X-Forwarded-For is ignored.
// Usage: node 03-ratelimit.mjs [base-url]   (default http://localhost:8080 — must NOT have the limits lifted)
import { client, basic, recorder, RUN_ID, sleep, pool } from "./lib.mjs";

const base = process.argv[2] || "http://localhost:8080";
const c = client(base);
const r = recorder("rate-limit");
const SVC = "PASSPORT_FRESH_ORDINARY";
const out = new URL("../results/03-ratelimit.json", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1").replace(/%20/g, " ");

let ipSeq = 1;
const fakeAddress = () => ({ headers: { "X-Forwarded-For": `10.77.${(ipSeq >> 8) & 255}.${ipSeq++ & 255}` } });
const count = (statuses, s) => statuses.filter(x => x === s).length;

const [u1, u2, u3] = ["a", "b", "c"].map(s => `rl${RUN_ID}${s}`);
for (const u of [u1, u2, u3]) {
  const reg = await c.register(u);
  if (!reg.ok) throw new Error(`setup register failed: ${reg.status}`);
}
const [a1, a2, a3] = [u1, u2, u3].map(u => basic(u));

// The server clears its counters on a fixed one-minute timer. Wait for the next clearing so each
// part of the test starts with a full allowance. A blocked probe reads as 0 remaining.
async function waitForWindowStart() {
  let prev = -1;
  for (let i = 0; i < 150; i++) {
    const res = await c.verify(a2);
    const remaining = Number(res.headers.get("x-ratelimit-remaining"));
    if (prev !== -1 && remaining > prev) return true;
    prev = remaining;
    await sleep(500);
  }
  return false;
}

const limit = Number((await c.verify(a1)).headers.get("x-ratelimit-limit"));
r.info("RL-01", "Rate limit", "Configured allowance per account", `${limit} signed-in requests per minute (X-RateLimit-Limit)`);

console.log("waiting for a fresh window…");
await waitForWindowStart();

// One real person doing exactly what the web page does for a checklist at 1 item per second.
const journey = [];
const step = async (label, fn) => { const res = await fn(); journey.push({ label, status: res.status }); return res; };
await step("sign in", () => c.verify(a1));
await step("ask for my checklist", () => c.call("GET", `/tasks?serviceCode=${SVC}`, { auth: a1 }));
const task = (await step("start checklist", () => c.createTask(a1, SVC))).data;
await step("load tracking", () => c.taskApplication(a1, task.taskId));
const items = Object.keys(task.checklistStates);
for (let i = 0; i < items.length; i++) {
  await step(`tick item ${i + 1}`, () => c.patchItem(a1, task.taskId, items[i], "COMPLETED"));
  await sleep(1000);
}
await step("check review", () => c.checkReview(a1, task.taskId));
await step("open profile (list checklists)", () => c.call("GET", "/tasks", { auth: a1 }));
const blocked = journey.filter(j => j.status === 429);
r.check("RL-02", "Rate limit", `One person can complete a ${items.length}-item checklist (1 item/second) without being blocked`, blocked.length === 0,
  `${journey.length} requests; blocked: ${blocked.map(j => j.label).join(", ") || "none"}`);
const stored = await c.getTask(a1, task.taskId);
r.check("RL-03", "Rate limit", "Every tick the user made was saved", stored.ok && stored.data.progressPercentage === 100,
  stored.ok ? `saved ${stored.data.completedItems}/${stored.data.totalItems} (${stored.data.progressPercentage}%)` : `status ${stored.status}`);

// Far beyond normal use: one account sends more than its allowance in a few seconds.
const burst = (await pool(Array.from({ length: limit + 40 }, (_, i) => i), 16, () => c.verify(a1))).map(x => x.status);
r.check("RL-04", "Rate limit", "An account far beyond normal use is slowed down", count(burst, 429) > 0 && count(burst, 200) <= limit,
  `${burst.length} requests in a burst: ${count(burst, 200)} served, ${count(burst, 429)} refused`);

const other = await c.verify(a2);
r.check("RL-05", "Rate limit", "A second person on the same network can still sign in while the first is over the allowance", other.status === 200, `status ${other.status}`);
const pub = await c.services();
r.check("RL-06", "Rate limit", "Browsing without signing in is unaffected", pub.status === 200, `status ${pub.status}`);
const refused = await c.verify(a1);
r.check("RL-07", "Rate limit", "A refused request uses the API's normal error format and says when to retry",
  refused.status === 429 && typeof refused.body?.message === "string" && Number(refused.headers.get("retry-after")) > 0,
  `status ${refused.status}, message "${refused.body?.message}", Retry-After ${refused.headers.get("retry-after")}`);
const spoofed = [];
for (let i = 0; i < 25; i++) spoofed.push((await c.verify(a1, fakeAddress())).status);
r.check("RL-08", "Rate limit", "The allowance cannot be bypassed by sending a fake X-Forwarded-For header", count(spoofed, 200) === 0,
  `25 requests with rotating fake addresses while refused: ${count(spoofed, 200)} served`);

// Password guessing against one account
const guesses = [];
for (let i = 0; i < 12; i++) guesses.push((await c.verify(basic(u3, "WrongPass" + i), fakeAddress())).status);
r.check("RL-09", "Rate limit", "Password guessing against one account locks it after 5 wrong tries", count(guesses, 401) === 5 && count(guesses, 429) === 7,
  `12 wrong passwords: ${count(guesses, 401)} were checked, ${count(guesses, 429)} refused`);
const duringLock = await c.verify(a3);
r.check("RL-10", "Rate limit", "The lock also holds for the right password until it expires", duringLock.status === 429,
  `status ${duringLock.status}, Retry-After ${duringLock.headers.get("retry-after")}s`);

// Guessing across many accounts from one address
console.log("waiting for a fresh window…");
await waitForWindowStart();
const spray = [];
for (let i = 0; i < 40; i++) spray.push((await c.verify(basic(`rl${RUN_ID}ghost${i}`, "WrongPass1"))).status);
r.check("RL-11", "Rate limit", "Guessing across many accounts from one address is stopped after 30 failures in a minute", count(spray, 401) === 30 && count(spray, 429) === 10,
  `40 sign-ins as different unknown users: ${count(spray, 401)} were checked, ${count(spray, 429)} refused`);
const sameNetwork = await c.verify(a2);
r.info("RL-12", "Rate limit", "Effect of that stop on a real user at the same address", `status ${sameNetwork.status} until the minute ends (sign-in from that address is paused for everyone)`);

// Sign-up flood from one address (sign-up carries no credentials, so the stop above does not apply)
const signups = [];
for (let i = 0; i < 45; i++) signups.push((await c.register(`rl${RUN_ID}s${i}`)).status);
r.check("RL-13", "Rate limit", "Mass sign-up from one address is capped", count(signups, 429) >= 5 && count(signups, 200) <= 40,
  `45 sign-ups in a row: ${count(signups, 200)} created, ${count(signups, 429)} refused`);

console.log("waiting for the window to reset…");
await waitForWindowStart();
const back = [await c.verify(a1), await c.verify(a2)].map(x => x.status);
r.check("RL-14", "Rate limit", "Access returns after the one-minute window", back.every(s => s === 200), `statuses ${back.join(",")}`);

r.save(out, { base, limit, journey });
