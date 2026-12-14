import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { readProductFacts, requirementLabel, HERO_SERVICE, STATE_SERVICE } from "./product-facts.mjs";

const QUOTE = "Words copied from the official page";

function write(dir, file, value) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, file), JSON.stringify(value));
}

// A small content folder: the passport service, a state-run service, one other, and one checked state.
const root = fs.mkdtempSync(path.join(os.tmpdir(), "product-facts-"));
write(path.join(root, "services"), "passport.json", {
  serviceCode: HERO_SERVICE,
  name: { en: "Fresh Passport (Ordinary)" },
  jurisdiction: "CENTRAL",
  sources: [
    { sourceCode: "S1", url: "https://www.passportindia.gov.in/fees", quote: QUOTE },
    { sourceCode: "S2", url: "https://mea.gov.in/passport", quote: QUOTE },
    { sourceCode: "S3", url: "https://example.com/blog", quote: QUOTE },
  ],
  fees: [
    { amount: 2000, category: "GOVERNMENT_FEE", sourceRefs: ["S1"] },
    { amount: 1500, category: "GOVERNMENT_FEE", sourceRefs: ["S1"] },
    { amount: 100, category: "SERVICE_CHARGE", sourceRefs: ["S1"] },
  ],
  processingTime: { maximumDuration: 30, unit: "WORKING_DAYS", sourceRefs: ["S2"] },
  requirements: [
    { requirementCode: "PASSPORT_REQ_PROOF_OF_DOB", kind: "MANDATORY", sourceRefs: ["S2"] },
    { requirementCode: "PASSPORT_REQ_FEE_PAYMENT", kind: "MANDATORY", sourceRefs: ["S1"] },
    { requirementCode: "PASSPORT_REQ_OLD_PASSPORT", kind: "OPTIONAL", sourceRefs: ["S1"] },
    { requirementCode: "PASSPORT_REQ_POA", kind: "MANDATORY", sourceRefs: ["S1"] },
  ],
  review: { lastVerifiedDate: "2026-10-27" },
  officialLinks: { application: "https://www.passportindia.gov.in/apply" },
});
write(path.join(root, "services"), "caste.json", {
  serviceCode: STATE_SERVICE,
  name: { en: "Caste Certificate" },
  jurisdiction: "STATE",
  sources: [{ sourceCode: "C1", url: "https://socialjustice.gov.in/caste", quote: QUOTE }],
});
write(path.join(root, "services"), "income.json", { serviceCode: "INCOME_CERTIFICATE", name: { en: "Income Certificate" }, jurisdiction: "STATE", sources: [] });
write(path.join(root, "states"), "TN.json", {
  stateCode: "TN",
  checkedOn: "2026-12-06",
  services: {
    [STATE_SERVICE]: {
      localName: "Community Certificate",
      fees: [{ amount: 60, sourceUrl: "https://it.tn.gov.in/fees", quote: QUOTE }],
      timeLimit: null,
      office: { text: "Taluk office", sourceUrl: "https://chennai.nic.in/office", quote: QUOTE },
      apply: [{ mode: "ONLINE", url: "https://tnesevai.tn.gov.in/", quote: QUOTE }, { mode: "OFFLINE", sourceUrl: "https://chennai.nic.in/office" }],
    },
  },
});
write(path.join(root, "states"), "notes.md.json", { ignored: true });

afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

describe("product page facts", () => {
  const facts = readProductFacts(root);

  it("counts services, official pages and official sites, never other sites", () => {
    expect(facts.services).toBe(3);
    expect(facts.sources.pages).toBe(3);
    expect(facts.sources.hosts).toBe(5);
    expect(facts.sources.sample).not.toContain("example.com");
    expect(facts.sources.sample.every((host) => /(gov|nic)\.in$/.test(host))).toBe(true);
  });

  it("counts state versions against the state-run services and the facts in them", () => {
    expect(facts.states.checked).toEqual([
      { code: "TN", name: { en: "Tamil Nadu", hi: "तमिलनाडु" }, services: 1, facts: 4, checkedOn: "2026-12-06" },
    ]);
    expect(facts.states).toMatchObject({ all: 36, stateRun: 2, versions: 1, possible: 2, facts: 4, checkedOn: "2026-12-06" });
  });

  it("shows the passport's lowest government fee, time limit and first mandatory documents with their sites", () => {
    expect(facts.hero.fee).toEqual({ amount: 1500, host: "passportindia.gov.in" });
    expect(facts.hero.time).toEqual({ max: 30, unit: "WORKING_DAYS", host: "mea.gov.in" });
    expect(facts.hero.documents.map((d) => [d.en, d.host])).toEqual([
      ["Proof of date of birth", "mea.gov.in"],
      ["Proof of address", "passportindia.gov.in"],
    ]);
    expect(facts.hero.sourceHosts).toEqual(["passportindia.gov.in", "mea.gov.in"]);
    expect(facts.hero.application).toBe("passportindia.gov.in");
  });

  it("shows each checked state's own version of the state example", () => {
    expect(facts.stateExample.byState.TN).toEqual({
      localName: { en: "Community Certificate", hi: null },
      fee: { amount: 60, host: "it.tn.gov.in" },
      days: null,
      office: { en: "Taluk office", hi: null, host: "chennai.nic.in" },
      apply: "tnesevai.tn.gov.in",
    });
  });

  it("never sends the quotes from the official pages to the browser", () => {
    expect(JSON.stringify(facts)).not.toContain(QUOTE);
    expect(JSON.stringify(facts)).not.toMatch(/"quote"/);
  });

  it("names requirement codes in plain words", () => {
    expect(requirementLabel("PASSPORT_REQ_PROOF_OF_DOB")).toBe("Proof of date of birth");
    expect(requirementLabel("PAN_REQ_POI")).toBe("Proof of identity");
    expect(requirementLabel("CASTE_REQ_SC_ST_PROOF")).toBe("SC ST proof");
  });

  it("reads the real content folder into numbers that agree with each other", () => {
    const real = readProductFacts();
    expect(real.services).toBeGreaterThan(0);
    expect(real.states.versions).toBeLessThanOrEqual(real.states.possible);
    expect(real.states.checked.length).toBeLessThanOrEqual(real.states.all);
    expect(real.hero?.code).toBe(HERO_SERVICE);
    expect(JSON.stringify(real)).not.toMatch(/"quote"/);
  });
});
