import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithProviders } from "../test/utils";
import DocumentWallet from "./DocumentWallet";
import { fetchWallet, saveWallet } from "../api/services";

vi.mock("../api/services", async (importOriginal) => ({
  ...(await importOriginal()),
  fetchWallet: vi.fn(),
  saveWallet: vi.fn(),
}));

const AVAILABLE = ["AADHAAR", "PAN", "PHOTO", "ADDRESS_PROOF"];

function renderWallet(documents = ["AADHAAR"]) {
  fetchWallet.mockResolvedValue({ documents, available: AVAILABLE, itemsTicked: 0 });
  const onSaved = vi.fn();
  const onSessionExpired = vi.fn();
  renderWithProviders(<DocumentWallet onSaved={onSaved} onSessionExpired={onSessionExpired} />);
  return { onSaved, onSessionExpired };
}

const box = name => screen.getByRole("checkbox", { name: new RegExp(`^${name}`) });
const saveButton = () => screen.getByRole("button", { name: "Save wallet" });

afterEach(() => vi.clearAllMocks());

describe("DocumentWallet", () => {
  it("shows the four documents with the saved ones ticked, and saves only after a change", async () => {
    renderWallet();
    expect(await screen.findByRole("group", { name: "Your document wallet" })).toBeInTheDocument();
    expect(box("Aadhaar")).toBeChecked();
    expect(box("PAN card")).not.toBeChecked();
    expect(box("Passport-size photographs")).not.toBeChecked();
    expect(box("Proof of address")).not.toBeChecked();
    expect(saveButton()).toBeDisabled();
    fireEvent.click(box("PAN card"));
    expect(saveButton()).toBeEnabled();
  });

  it("sends the ticked documents and says how many checklist items it marked ready", async () => {
    saveWallet.mockResolvedValue({ documents: ["AADHAAR", "ADDRESS_PROOF"], available: AVAILABLE, itemsTicked: 3 });
    const { onSaved } = renderWallet();
    await screen.findByRole("group", { name: "Your document wallet" });

    fireEvent.click(box("Proof of address"));
    fireEvent.click(saveButton());

    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(saveWallet).toHaveBeenCalledWith(["AADHAAR", "ADDRESS_PROOF"], null);
    expect(await screen.findByText("Document wallet saved. 3 checklist items were marked ready.")).toBeInTheDocument();
    expect(saveButton()).toBeDisabled();
  });

  it("says when saving failed and keeps the choice on screen", async () => {
    saveWallet.mockRejectedValue(new Error("Failed to save wallet: 500"));
    renderWallet([]);
    await screen.findByRole("group", { name: "Your document wallet" });
    fireEvent.click(box("PAN card"));
    fireEvent.click(saveButton());
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not save your document wallet");
    expect(box("PAN card")).toBeChecked();
  });

  it("sends someone whose session ended back to sign in", async () => {
    saveWallet.mockRejectedValue(new Error("Failed to save wallet: 401"));
    const { onSessionExpired } = renderWallet([]);
    await screen.findByRole("group", { name: "Your document wallet" });
    fireEvent.click(box("PAN card"));
    fireEvent.click(saveButton());
    await waitFor(() => expect(onSessionExpired).toHaveBeenCalled());
  });

  it("says when the wallet could not be loaded", async () => {
    fetchWallet.mockRejectedValue(new Error("Failed to load wallet: 503"));
    renderWithProviders(<DocumentWallet onSaved={vi.fn()} onSessionExpired={vi.fn()} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not load your document wallet.");
  });
});
