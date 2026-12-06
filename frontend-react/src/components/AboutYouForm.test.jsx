import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithProviders } from "../test/utils";
import AboutYouForm from "./AboutYouForm";
import { deleteProfile, fetchProfile, saveProfile } from "../api/services";

vi.mock("../api/services", async (importOriginal) => ({
  ...(await importOriginal()),
  fetchProfile: vi.fn(),
  saveProfile: vi.fn(),
  deleteProfile: vi.fn(),
}));

const NOT_ANSWERED = { answered: false, accountType: "INDIVIDUAL", name: null, state: null, email: null, agencyName: null, agencyKind: null, agencyUpdates: false };
const AGENCY = { answered: true, accountType: "AGENCY", name: "Ravi", state: "MH", email: "desk@example.in", agencyName: "Ravi Cyber Point", agencyKind: "CYBER_CAFE", agencyUpdates: true };

beforeEach(() => {
  localStorage.setItem("govguide-user", "ravi");
  localStorage.setItem("govguide-auth", btoa("nekot reraeB"));
});

afterEach(() => {
  vi.clearAllMocks();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe("AboutYouForm", () => {
  it("starts as just me, fills the state already chosen on this device, and saves the answers", async () => {
    localStorage.setItem("govguide-state", "KA");
    fetchProfile.mockResolvedValue(NOT_ANSWERED);
    saveProfile.mockImplementation(async (form) => ({ ...form, answered: true }));
    const onDone = vi.fn();
    renderWithProviders(<AboutYouForm onDone={onDone} />);

    expect(await screen.findByRole("radio", { name: /Just me/ })).toBeChecked();
    expect(screen.getByRole("combobox", { name: /Your state/ })).toHaveValue("KA");
    expect(screen.queryByLabelText(/Name of your agency/)).toBeNull();

    fireEvent.change(screen.getByRole("textbox", { name: /Your name/ }), { target: { value: "Priya" } });
    fireEvent.change(screen.getByRole("combobox", { name: /Your state/ }), { target: { value: "TN" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(saveProfile.mock.calls[0][0]).toMatchObject({ accountType: "INDIVIDUAL", name: "Priya", state: "TN", agencyUpdates: false });
    expect(localStorage.getItem("govguide-state")).toBe("TN");
  });

  it("asks an agency for its name and kind, and wants an email before sending agency news", async () => {
    fetchProfile.mockResolvedValue(NOT_ANSWERED);
    renderWithProviders(<AboutYouForm />);

    fireEvent.click(await screen.findByRole("radio", { name: /An agency or centre/ }));
    expect(screen.getByRole("textbox", { name: /Name of your agency or centre/ })).toBeInTheDocument();
    const kind = screen.getByRole("combobox", { name: /What kind of agency/ });
    expect(kind).toHaveTextContent("Common Service Centre (CSC)");

    fireEvent.click(screen.getByRole("checkbox", { name: /Email me when tools for agencies are ready/ }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Add an email address to get news about tools for agencies.");
    expect(saveProfile).not.toHaveBeenCalled();
  });

  it("shows what was saved before and lets the person remove it", async () => {
    fetchProfile.mockResolvedValue(AGENCY);
    deleteProfile.mockResolvedValue();
    vi.spyOn(window, "confirm").mockReturnValue(true);
    renderWithProviders(<AboutYouForm allowRemove />);

    expect(await screen.findByRole("radio", { name: /An agency or centre/ })).toBeChecked();
    expect(screen.getByRole("textbox", { name: /Name of your agency/ })).toHaveValue("Ravi Cyber Point");
    expect(screen.getByRole("textbox", { name: /Email/ })).toHaveValue("desk@example.in");
    expect(localStorage.getItem("govguide-state")).toBe("MH");

    fireEvent.click(screen.getByRole("button", { name: "Remove these details" }));

    await waitFor(() => expect(deleteProfile).toHaveBeenCalled());
    expect(await screen.findByRole("radio", { name: /Just me/ })).toBeChecked();
    expect(screen.getByRole("textbox", { name: /Email/ })).toHaveValue("");
    expect(screen.queryByRole("button", { name: "Remove these details" })).toBeNull();
  });

  it("can be skipped without saving anything", async () => {
    fetchProfile.mockResolvedValue(NOT_ANSWERED);
    const onSkip = vi.fn();
    renderWithProviders(<AboutYouForm onSkip={onSkip} />);

    expect(await screen.findByRole("button", { name: "Save and continue" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Skip for now" }));

    expect(onSkip).toHaveBeenCalled();
    expect(saveProfile).not.toHaveBeenCalled();
  });

  it("sends the person to sign in again when their session has ended", async () => {
    fetchProfile.mockRejectedValue(new Error("Failed to load profile: 401"));
    const onSessionExpired = vi.fn();
    renderWithProviders(<AboutYouForm onSessionExpired={onSessionExpired} />);

    await waitFor(() => expect(onSessionExpired).toHaveBeenCalled());
  });
});
