import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { renderWithProviders } from "../test/utils";
import ApplicationTracker, { expectedBy, isoDate } from "./ApplicationTracker";
import { createApplication, updateApplication } from "../api/services";

vi.mock("../api/services", async (importOriginal) => ({
  ...(await importOriginal()),
  createApplication: vi.fn(),
  updateApplication: vi.fn(),
}));

const THIRTY_DAYS = { maximumDuration: 30, unit: "DAYS" };

function renderTracker(props = {}) {
  const onSaved = vi.fn();
  renderWithProviders(
    <ApplicationTracker taskId="task-1" processingTime={THIRTY_DAYS} application={null}
      onSaved={onSaved} onSessionExpired={vi.fn()} {...props} />
  );
  return { onSaved };
}

afterEach(() => vi.clearAllMocks());

describe("expectedBy", () => {
  it("adds calendar days", () => {
    expect(isoDate(expectedBy("2026-01-10", THIRTY_DAYS))).toBe("2026-02-09");
  });

  it("skips Saturdays and Sundays for working days", () => {
    // 4 December 2026 is a Friday; five working days later is the next Friday.
    expect(isoDate(expectedBy("2026-12-04", { maximumDuration: 5, unit: "WORKING_DAYS" }))).toBe("2026-12-11");
  });

  it("gives no date when the service has no time limit", () => {
    expect(expectedBy("2026-01-10", { maximumDuration: null, unit: "DAYS" })).toBeNull();
    expect(expectedBy("2026-01-10", undefined)).toBeNull();
  });
});

describe("ApplicationTracker", () => {
  it("asks for the date applied before saving", () => {
    renderTracker();
    fireEvent.click(screen.getByRole("button", { name: "Add application details" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Enter the date you applied.");
    expect(createApplication).not.toHaveBeenCalled();
  });

  it("saves a new application with its number and date", async () => {
    const saved = { applicationId: "a1", status: "SUBMITTED", submissionDate: "2026-01-10", referenceNumber: "PSK-1" };
    createApplication.mockResolvedValue(saved);
    const { onSaved } = renderTracker();
    fireEvent.click(screen.getByRole("button", { name: "Add application details" }));
    fireEvent.change(screen.getByLabelText(/^application number/i), { target: { value: " PSK-1 " } });
    fireEvent.change(screen.getByLabelText(/date applied/i), { target: { value: "2026-01-10" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(saved));
    expect(createApplication).toHaveBeenCalledWith("task-1",
      expect.objectContaining({ status: "SUBMITTED", referenceNumber: "PSK-1", submissionDate: "2026-01-10" }), null);
  });

  it("shows the number, the expected date and the official status link", () => {
    renderTracker({
      application: { applicationId: "a1", status: "SUBMITTED", submissionDate: isoDate(new Date()),
        referenceNumber: "PSK-1", trackingLink: "https://portal.example.gov.in/status" },
    });
    expect(screen.getByText("PSK-1")).toBeInTheDocument();
    expect(screen.getByText(/Expected by/)).toBeInTheDocument();
    expect(screen.getByText(/It can take longer/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Check status on the official site" }))
      .toHaveAttribute("href", "https://portal.example.gov.in/status");
  });

  it("says so when the expected date has passed", () => {
    renderTracker({ application: { applicationId: "a1", status: "UNDER_REVIEW", submissionDate: "2020-01-01" } });
    expect(screen.getByText(/past the expected date/)).toBeInTheDocument();
  });

  it("offers only the statuses the server allows next", async () => {
    updateApplication.mockResolvedValue({ applicationId: "a1", status: "APPROVED", submissionDate: "2026-01-10" });
    renderTracker({
      application: { applicationId: "a1", status: "UNDER_REVIEW", submissionDate: "2026-01-10",
        allowedStatuses: ["UNDER_REVIEW", "APPROVED", "REJECTED"] },
    });
    fireEvent.click(screen.getByRole("button", { name: "Update" }));
    const status = screen.getByLabelText("Status");
    expect(within(status).getAllByRole("option").map(o => o.textContent)).toEqual(["Being processed", "Approved", "Rejected"]);
    fireEvent.change(status, { target: { value: "APPROVED" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(updateApplication).toHaveBeenCalledWith("a1", expect.objectContaining({ status: "APPROVED" }), null));
  });
});
