import { describe, it, expect } from "vitest";
import { searchServices } from "./searchServices";

// Listed in the home page's "popular" order, which puts Voter ID before Ration Card.
const SERVICES = [
  { serviceCode: "AADHAAR_NEW_ENROLLMENT", name: "Aadhaar New Enrollment", category: "IDENTITY" },
  { serviceCode: "VOTER_ID_NEW_REGISTRATION", name: "Voter ID New Registration", category: "IDENTITY" },
  { serviceCode: "DRIVING_LICENSE_FRESH", name: "Driving License (Fresh)", category: "TRANSPORT" },
  { serviceCode: "RATION_CARD_NEW_APPLICATION", name: "Ration Card New Application", category: "WELFARE" },
  { serviceCode: "AADHAAR_UPDATE", name: "Aadhaar Update", category: "IDENTITY" },
  { serviceCode: "DRIVING_LICENSE_RENEWAL", name: "Driving License Renewal", category: "TRANSPORT" },
  { serviceCode: "PASSPORT_FRESH_ORDINARY", name: "Passport (Fresh, Ordinary)", category: "IDENTITY" },
  { serviceCode: "NPS_REGISTRATION", name: "National Pension System", category: "PENSION" },
  { serviceCode: "SEED_LICENSE", name: "Seed License", category: "AGRICULTURE" },
];

const codes = (query) => searchServices(SERVICES, query).map(s => s.serviceCode);

describe("searchServices", () => {
  it("finds driving licence with the Indian spelling", () => {
    expect(codes("driving licence").slice(0, 2)).toEqual(["DRIVING_LICENSE_FRESH", "DRIVING_LICENSE_RENEWAL"]);
  });

  it("finds Aadhaar when typed as aadhar or adhar", () => {
    expect(codes("aadhar").slice(0, 2)).toEqual(["AADHAAR_NEW_ENROLLMENT", "AADHAAR_UPDATE"]);
    expect(codes("adhar card")[0]).toBe("AADHAAR_NEW_ENROLLMENT");
  });

  it("puts whole-word matches first and drops part-of-a-word matches when a whole word matches", () => {
    const result = codes("ration");
    expect(result[0]).toBe("RATION_CARD_NEW_APPLICATION");
    expect(result).not.toContain("VOTER_ID_NEW_REGISTRATION");
    expect(result).not.toContain("NPS_REGISTRATION");
  });

  it("searches Hindi names whatever the page language", () => {
    expect(codes("राशन")[0]).toBe("RATION_CARD_NEW_APPLICATION");
  });

  it("tolerates a typo", () => {
    expect(codes("pasport")[0]).toBe("PASSPORT_FRESH_ORDINARY");
    expect(codes("drivng")[0]).toBe("DRIVING_LICENSE_FRESH");
  });

  it("expands common abbreviations", () => {
    expect(codes("dl").slice(0, 2)).toEqual(["DRIVING_LICENSE_FRESH", "DRIVING_LICENSE_RENEWAL"]);
  });

  it("ranks the closest full match first and keeps input order for ties", () => {
    expect(codes("seed license")[0]).toBe("SEED_LICENSE");
    expect(codes("license")).toEqual(["DRIVING_LICENSE_FRESH", "DRIVING_LICENSE_RENEWAL", "SEED_LICENSE"]);
  });

  it("returns the list unchanged for a blank query", () => {
    expect(searchServices(SERVICES, "   ")).toBe(SERVICES);
  });
});
