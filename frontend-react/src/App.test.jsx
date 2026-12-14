import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { cleanup, screen, within } from "@testing-library/react";
import { renderWithProviders } from "./test/utils";
import App from "./App";

vi.mock("./api/services", () => ({
  fetchServices: vi.fn().mockResolvedValue([
    { serviceCode: "PAN_INSTANT_EPAN", category: "PAN_CARD", publicationReadiness: "PUBLISHED" },
    { serviceCode: "AADHAAR_NEW_ENROLLMENT", category: "AADHAAR_SERVICES", publicationReadiness: "PUBLISHED" },
  ]),
  passwordHeader: vi.fn(),
  createSession: vi.fn(),
  endSession: vi.fn(),
  registerUser: vi.fn(),
  fetchTask: vi.fn(),
  fetchMyTasks: vi.fn().mockResolvedValue([]),
  createTask: vi.fn(),
  fetchTaskApplication: vi.fn(),
  updateChecklistItem: vi.fn(),
  fetchService: vi.fn(),
}));

// The catalogue's cards reveal themselves as they scroll in; jsdom has no IntersectionObserver.
class NoObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}
beforeEach(() => vi.stubGlobal("IntersectionObserver", NoObserver));
// Unmount first: unmounting flushes the cards' last effects, which still need the stand-in observer.
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("App", () => {
  it("renders the header and footer", async () => {
    renderWithProviders(<App />);
    expect(screen.getByText("Government Guide")).toBeInTheDocument();
    expect(screen.getByText(/independent informational tool/i)).toBeInTheDocument();
  });

  it("opens on the product page, with sign-in in the header and the catalogue a link away", async () => {
    renderWithProviders(<App />);
    // The page loads lazily with its motion library, so the first render can take a moment.
    expect(await screen.findByRole("heading", { level: 1, name: /know what to bring/i }, { timeout: 8000 })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /sign in/i })).toBeInTheDocument();
    expect(within(screen.getByRole("navigation", { name: "Primary navigation" })).getByRole("link", { name: "Services" })).toHaveAttribute("href", "/services");
  }, 15000);

  it("shows the catalogue at /services", async () => {
    renderWithProviders(<App />, { route: "/services" });
    expect(await screen.findByRole("heading", { level: 1, name: "Choose a service" })).toBeInTheDocument();
    expect(within(screen.getByRole("navigation", { name: "Primary navigation" })).getByRole("link", { name: "Services" })).toHaveAttribute("aria-current", "page");
  });

  it("shows 404 for unknown routes", async () => {
    renderWithProviders(<App />, { route: "/unknown-page" });
    expect(await screen.findByText("Page not found")).toBeInTheDocument();
  });

  it("gives each page its own address for search engines and link previews", () => {
    renderWithProviders(<App />, { route: "/service/PAN_INSTANT_EPAN" });
    const address = "https://govguide.pages.dev/service/pan_instant_epan";
    expect(document.head.querySelector('link[rel="canonical"]').href).toBe(address);
    expect(document.head.querySelector('meta[property="og:url"]').content).toBe(address);
  });

  it("has skip to main content link", () => {
    renderWithProviders(<App />);
    expect(screen.getByText("Skip to main content")).toBeInTheDocument();
  });
});
