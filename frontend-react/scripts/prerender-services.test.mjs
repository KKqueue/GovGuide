import { describe, expect, it } from "vitest";
import { servicePage } from "./prerender-services.mjs";
// The source page: the build keeps every tag the script sets.
import TEMPLATE from "../index.html?raw";

const SERVICE = {
  serviceCode: "RTI_APPLICATION",
  name: { en: "Right to Information (RTI) Application" },
  description: { en: "Ask a public authority for information under the RTI Act." },
  authority: "Department of Personnel and Training",
  requirements: [{ claim: "A written request in English, Hindi or the official language of the area." }, { claim: "" }],
  fees: [{ claim: "Rs. 10 application fee." }],
  processingTime: { claim: "A reply within 30 days." },
  sources: [
    { url: "https://rtionline.gov.in/", title: "RTI Online" },
    { url: "javascript:alert(1)", title: "Not a web address" },
  ],
};

const parse = (html) => new DOMParser().parseFromString(html, "text/html");
const meta = (doc, selector) => doc.head.querySelector(selector)?.getAttribute("content");

describe("prerendered service pages", () => {
  it("give each service its own title, description, address and share tags", () => {
    const doc = parse(servicePage(TEMPLATE, SERVICE));
    const title = "Right to Information (RTI) Application — Government Guide";
    const address = "https://govguide.pages.dev/service/rti_application";
    expect(doc.title).toBe(title);
    expect(meta(doc, 'meta[name="description"]')).toBe(SERVICE.description.en);
    expect(meta(doc, 'meta[property="og:title"]')).toBe(title);
    expect(meta(doc, 'meta[property="og:description"]')).toBe(SERVICE.description.en);
    expect(meta(doc, 'meta[name="twitter:title"]')).toBe(title);
    expect(meta(doc, 'meta[property="og:url"]')).toBe(address);
    expect(doc.head.querySelectorAll('link[rel="canonical"]')).toHaveLength(1);
    expect(doc.head.querySelector('link[rel="canonical"]').getAttribute("href")).toBe(address);

    const structured = [...doc.querySelectorAll('script[type="application/ld+json"]')].map((s) => JSON.parse(s.textContent));
    expect(structured).toContainEqual(expect.objectContaining({
      "@type": "GovernmentService",
      name: SERVICE.name.en,
      url: address,
      provider: { "@type": "GovernmentOrganization", name: SERVICE.authority },
    }));
  });

  it("carry a readable summary with only real web links, which the app replaces when it starts", () => {
    const root = parse(servicePage(TEMPLATE, SERVICE)).getElementById("root");
    expect(root.querySelector("h1").textContent).toBe(SERVICE.name.en);
    expect(root.textContent).toContain("A written request in English");
    expect(root.textContent).toContain("Rs. 10 application fee.");
    expect(root.textContent).toContain("A reply within 30 days.");
    expect(root.querySelectorAll("li")).toHaveLength(4);
    expect([...root.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toEqual(["https://rtionline.gov.in/"]);
  });

  it("keep service text as text, even where it looks like markup", () => {
    const html = servicePage(TEMPLATE, {
      serviceCode: "X",
      name: 'Fees "$&" <b>bold</b>',
      description: "Ends a script: </script><script>alert(1)</script>",
    });
    const doc = parse(html);
    expect(doc.title).toBe('Fees "$&" <b>bold</b> — Government Guide');
    expect(doc.querySelectorAll("b")).toHaveLength(0);
    expect(doc.querySelectorAll("script:not([src]):not([type])").length).toBe(parse(TEMPLATE).querySelectorAll("script:not([src]):not([type])").length);
    expect(meta(doc, 'meta[name="description"]')).toBe("Ends a script: </script><script>alert(1)</script>");
  });

  it("fail the build, not the page, when the page it starts from has changed", () => {
    expect(() => servicePage(TEMPLATE.replace(/<title>[^<]*<\/title>/, ""), SERVICE)).toThrow("<title>");
  });
});
