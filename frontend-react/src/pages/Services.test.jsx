import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import { renderWithProviders } from "../test/utils";
import Services from "./Services";
import { fetchServices } from "../api/services";

vi.mock("../api/services", async (importOriginal) => ({
  ...(await importOriginal()),
  fetchServices: vi.fn(),
}));

// The service cards reveal themselves as they scroll in; jsdom has no IntersectionObserver.
class NoObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

beforeEach(() => vi.stubGlobal("IntersectionObserver", NoObserver));
// Unmount first: unmounting flushes the cards' last effects, which still need the stand-in observer.
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe("Services catalogue", () => {
  it("opens already searched when the link carries ?search=", async () => {
    fetchServices.mockResolvedValue([
      { serviceCode: "PASSPORT_FRESH_ORDINARY", name: "Fresh Passport (Ordinary)", category: "PASSPORT" },
      { serviceCode: "PAN_INSTANT_EPAN", name: "Instant e-PAN", category: "PAN_CARD" },
    ]);
    renderWithProviders(<Services />, { route: "/services?search=passport" });
    expect(screen.getByRole("heading", { level: 1, name: "Choose a service" })).toBeInTheDocument();
    expect(screen.getByRole("searchbox")).toHaveValue("passport");
    expect(await screen.findByText("1 services available", {}, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.queryByText("Instant e-PAN")).not.toBeInTheDocument();
  });
});
