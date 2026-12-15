import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, within } from "@testing-library/react";
import { Route, Routes } from "react-router-dom";
import facts from "virtual:product-facts";
import { renderWithProviders } from "../test/utils";
import { LanguageProvider } from "../hooks/useLanguage";
import Product from "./Product";
import { fetchServices } from "../api/services";

vi.mock("../api/services", async (importOriginal) => ({
  ...(await importOriginal()),
  fetchServices: vi.fn(),
}));

const SERVICES = [
  { serviceCode: "PASSPORT_FRESH_ORDINARY", name: "Fresh Passport (Ordinary)", category: "PASSPORT" },
  { serviceCode: "PAN_INSTANT_EPAN", name: "Instant e-PAN", category: "PAN_CARD" },
  { serviceCode: "CASTE_CERTIFICATE", name: "Caste Certificate (SC/ST/OBC)", category: "CERTIFICATES" },
];

function renderPage({ lang = "en", route = "/" } = {}) {
  localStorage.setItem("govguide-lang", lang);
  return renderWithProviders(
    <LanguageProvider>
      <Routes>
        <Route path="/" element={<Product />} />
        <Route path="/services" element={<p>Catalogue page</p>} />
      </Routes>
    </LanguageProvider>,
    { route }
  );
}

afterEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  document.documentElement.classList.remove("route-product");
});

// The page brings its motion library with it, so the first render can be slow while the whole suite runs.
describe("Product page", { timeout: 15000 }, () => {
  it("says what GovGuide is for and sends people to the catalogue, with no sign-in in the way", async () => {
    fetchServices.mockResolvedValue(SERVICES);
    renderPage();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Know what to bringbefore you go.");
    expect(screen.getByRole("link", { name: "Find your service" })).toHaveAttribute("href", "/services");
    expect(screen.getByRole("link", { name: "See how it works" })).toHaveAttribute("href", "#pp-how");
    expect(screen.getByRole("heading", { name: "Today, one paper can take many trips." })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "With the guide, you go once." })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "e-Seva centres, CSCs, cyber cafés and consultants" })).toBeInTheDocument();
    expect(screen.getByText("Guides are open to everyone. You never need to sign in to read one.")).toBeInTheDocument();
    expect(await screen.findByText("3 services, free, in English and Hindi")).toBeInTheDocument();
  });

  it("tells today's trips and the guide's one trip as numbered steps, each in one plain sentence", () => {
    fetchServices.mockResolvedValue(SERVICES);
    renderPage();
    const today = screen.getByRole("heading", { name: "Today, one paper can take many trips." }).closest("section");
    const todaySteps = within(today).getAllByRole("listitem");
    expect(todaySteps).toHaveLength(4);
    expect(todaySteps[2]).toHaveTextContent("At the office, one paper is missing. You are sent home.");
    const guide = screen.getByRole("heading", { name: "With the guide, you go once." }).closest("section");
    const guideSteps = within(guide).getAllByRole("listitem");
    expect(guideSteps).toHaveLength(3);
    expect(guideSteps[2]).toHaveTextContent("Go to the office once, with everything ready.");
    expect(guideSteps[2]).toHaveTextContent("No more: going back for a missing paper");
    // Each section's film shows the sentences in pictures, so screen readers hear the sentences once.
    [today, guide].forEach((section) => {
      const films = section.querySelectorAll("svg.pp-film__svg");
      expect(films).toHaveLength(1);
      expect(films[0]).toHaveAttribute("aria-hidden", "true");
      // The 3D street is an extra for browsers that can play it; the drawn film is always there.
      expect(section.querySelector("canvas")).toBeNull();
    });
  });

  it("tells the same steps in Hindi", () => {
    fetchServices.mockResolvedValue(SERVICES);
    renderPage({ lang: "hi" });
    expect(screen.getByRole("heading", { name: "आज एक काग़ज़ के लिए कई चक्कर लगते हैं।" })).toBeInTheDocument();
    expect(screen.getByText("मार्गदर्शक के साथ, बस एक चक्कर।")).toBeInTheDocument();
    expect(screen.getByText("सब कुछ तैयार लेकर, एक ही बार कार्यालय जाएँ।")).toBeInTheDocument();
  });

  it("shows only numbers read from the content files and the live service list", async () => {
    fetchServices.mockResolvedValue(SERVICES);
    renderPage();
    const states = screen.getByRole("heading", { name: /your state does it its own way/i }).closest("section");
    expect(within(states).getByText(facts.states.facts.toLocaleString("en-IN"))).toBeInTheDocument();
    expect(within(states).getByText(facts.states.versions.toLocaleString("en-IN"))).toBeInTheDocument();
    expect(within(states).getByText(`${facts.states.checked.length}`)).toBeInTheDocument();
    expect(screen.getAllByText(`₹${facts.hero.fee.amount.toLocaleString("en-IN")}`).length).toBeGreaterThan(0);
    expect(screen.getAllByText(facts.hero.fee.host).length).toBeGreaterThan(0);
    expect(await screen.findByRole("link", { name: "See all 3 services" })).toHaveAttribute("href", "/services");
    expect(document.body.textContent).not.toMatch(/240\+|\b12 categories/);
  });

  it("shows a checked state's own version, and another state's when it is picked", async () => {
    fetchServices.mockResolvedValue(SERVICES);
    renderPage();
    const picker = screen.getByRole("group", { name: "Pick a state to see its version" });
    const buttons = within(picker).getAllByRole("button");
    expect(buttons.map((b) => b.textContent.slice(0, 2)).sort()).toEqual(Object.keys(facts.stateExample.byState).sort());
    const karnataka = within(picker).getByRole("button", { name: /^Karnataka/ });
    fireEvent.click(karnataka);
    expect(karnataka).toHaveAttribute("aria-pressed", "true");
    const card = screen.getByRole("article", { name: "Karnataka" });
    expect(within(card).getByText(`₹${facts.stateExample.byState.KA.fee.amount}`)).toBeInTheDocument();
  });

  it("finds a service from the page and links straight to its guide", async () => {
    fetchServices.mockResolvedValue(SERVICES);
    renderPage();
    const box = screen.getByRole("searchbox", { name: "Search services" });
    await screen.findByRole("link", { name: "See all 3 services" });
    fireEvent.change(box, { target: { value: "pan" } });
    expect(screen.getByRole("link", { name: /Instant e-PAN/ })).toHaveAttribute("href", "/service/pan_instant_epan");
    expect(screen.getByRole("link", { name: "See all 3 services" })).toHaveAttribute("href", "/services?search=pan");
  });

  it("reads in Hindi", async () => {
    fetchServices.mockResolvedValue(SERVICES);
    renderPage({ lang: "hi" });
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("जाने से पहलेजानिए क्या ले जाना है।");
    expect(screen.getByRole("link", { name: "अपनी सेवा खोजें" })).toHaveAttribute("href", "/services");
    expect(await screen.findByText("3 सेवाएँ, मुफ़्त, हिंदी और अंग्रेज़ी में")).toBeInTheDocument();
  });

  it("sends old links to the catalogue on to its new address", async () => {
    fetchServices.mockResolvedValue(SERVICES);
    renderPage({ route: "/#services-section" });
    expect(await screen.findByText("Catalogue page")).toBeInTheDocument();
  });

  it("still tells its story when the service list cannot be loaded", async () => {
    fetchServices.mockRejectedValue(new Error("Failed to load services: 503"));
    renderPage();
    expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
    expect(await screen.findByText("Check your connection and try again.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Find your service" })).toHaveAttribute("href", "/services");
  });

  it("re-inks the site's header and footer only while it is open", () => {
    fetchServices.mockResolvedValue(SERVICES);
    const { unmount } = renderPage();
    expect(document.documentElement).toHaveClass("route-product");
    unmount();
    expect(document.documentElement).not.toHaveClass("route-product");
  });
});
