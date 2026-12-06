import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { Route, Routes, useLocation } from "react-router-dom";
import { renderWithProviders } from "../test/utils";
import Auth from "./Auth";
import Welcome from "./Welcome";
import { createSession, fetchProfile, registerUser } from "../api/services";

vi.mock("../api/services", async (importOriginal) => ({
  ...(await importOriginal()),
  registerUser: vi.fn(),
  createSession: vi.fn(),
  fetchProfile: vi.fn(),
}));

function ServicePage() {
  const location = useLocation();
  return <p>Service page {location.state?.startChecklist ? "opening the checklist" : ""}</p>;
}

afterEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
});

describe("Welcome step after sign-up", () => {
  it("asks about the new person, then takes them where they were going, checklist and all", async () => {
    registerUser.mockResolvedValue({ registered: true });
    createSession.mockResolvedValue({ header: "Bearer test-token", admin: false });
    fetchProfile.mockResolvedValue({ answered: false, accountType: "INDIVIDUAL" });
    renderWithProviders(
      <Routes>
        <Route path="/signup" element={<Auth tab="signup" />} />
        <Route path="/welcome" element={<Welcome />} />
        <Route path="/service/:code" element={<ServicePage />} />
      </Routes>,
      { route: { pathname: "/signup", state: { returnTo: "/service/caste_certificate", startChecklist: true } } }
    );

    fireEvent.change(screen.getByLabelText(/username/i), { target: { value: "priya" } });
    const passwords = screen.getAllByLabelText(/password/i).filter((el) => el.tagName === "INPUT");
    fireEvent.change(passwords[0], { target: { value: "longpass12" } });
    fireEvent.change(passwords[1], { target: { value: "longpass12" } });
    fireEvent.click(screen.getByRole("button", { name: "Create Account" }));

    expect(await screen.findByRole("heading", { name: "Welcome, priya" })).toBeInTheDocument();
    fireEvent.click(await screen.findByRole("button", { name: "Skip for now" }));

    expect(await screen.findByText("Service page opening the checklist")).toBeInTheDocument();
  });

  it("sends someone who is not signed in to sign in", async () => {
    renderWithProviders(
      <Routes>
        <Route path="/welcome" element={<Welcome />} />
        <Route path="/auth" element={<p>Sign-in page</p>} />
      </Routes>,
      { route: "/welcome" }
    );

    expect(await screen.findByText("Sign-in page")).toBeInTheDocument();
    expect(fetchProfile).not.toHaveBeenCalled();
  });
});
