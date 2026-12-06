import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithProviders } from "../test/utils";
import ServiceActions from "./ServiceActions";

const URL = "https://govguide.pages.dev/services/passport";

function renderActions() {
  return renderWithProviders(<ServiceActions title="Passport" url={URL} />);
}

afterEach(() => {
  vi.restoreAllMocks();
  delete navigator.share;
  delete navigator.clipboard;
});

describe("ServiceActions", () => {
  it("opens the print dialog", () => {
    const print = vi.spyOn(window, "print").mockImplementation(() => {});
    renderActions();
    fireEvent.click(screen.getByRole("button", { name: /print or save as pdf/i }));
    expect(print).toHaveBeenCalledTimes(1);
  });

  it("shares the page link with the phone's share sheet when there is one", async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "share", { value: share, configurable: true });
    renderActions();
    fireEvent.click(screen.getByRole("button", { name: /share/i }));
    await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
    expect(share.mock.calls[0][0]).toMatchObject({ title: "Passport", url: URL });
  });

  it("copies the link and says so when there is no share sheet", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    renderActions();
    fireEvent.click(screen.getByRole("button", { name: /share/i }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(URL));
    expect(await screen.findByText("Link copied")).toBeInTheDocument();
  });

  it("does nothing more when the person closes the share sheet", async () => {
    const abort = Object.assign(new Error("closed"), { name: "AbortError" });
    const share = vi.fn().mockRejectedValue(abort);
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "share", { value: share, configurable: true });
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    renderActions();
    fireEvent.click(screen.getByRole("button", { name: /share/i }));
    await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
    expect(writeText).not.toHaveBeenCalled();
  });
});
