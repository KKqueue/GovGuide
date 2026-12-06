import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { renderWithProviders } from "../test/utils";
import ChecklistQuestions from "./ChecklistQuestions";
import { updateTaskAnswers } from "../api/services";
import allQuestions from "../i18n/checklistQuestions.json";

vi.mock("../api/services", async (importOriginal) => ({
  ...(await importOriginal()),
  updateTaskAnswers: vi.fn(),
}));

// RTI asks: citizen? (yes/no), which authority? (choice), below the poverty line? (yes/no).
const RTI = allQuestions.RTI_APPLICATION;
const [CITIZEN, AUTHORITY, BPL] = RTI;

function task(fields = {}) {
  return { taskId: "task-1", serviceCode: "RTI_APPLICATION", answers: {}, checklistStates: { A: "NOT_REVIEWED" }, ...fields };
}

function renderQuestions(props = {}) {
  const onSaved = vi.fn();
  const onSessionExpired = vi.fn();
  renderWithProviders(
    <ChecklistQuestions task={task()} askFirst onSaved={onSaved} onSessionExpired={onSessionExpired} {...props} />
  );
  return { onSaved, onSessionExpired };
}

const group = q => screen.getByRole("group", { name: q.question.en });
// The questions file loads on demand; on a busy test machine that can take more than a second.
const LOADED = { timeout: 5000 };
const opened = () => screen.findByRole("group", { name: CITIZEN.question.en }, LOADED);
const pick = (q, label) => fireEvent.click(within(group(q)).getByRole("radio", { name: label }));

afterEach(() => vi.clearAllMocks());

describe("ChecklistQuestions", () => {
  it("asks every question of a new checklist, with 'Not sure' chosen until answered", async () => {
    renderQuestions();
    expect(await opened()).toBeInTheDocument();
    for (const q of RTI) {
      expect(within(group(q)).getByRole("radio", { name: "Not sure" })).toBeChecked();
    }
  });

  it("sends the answers as the server expects them, with null for 'Not sure'", async () => {
    const updated = task({ answers: { [CITIZEN.field]: true, [AUTHORITY.field]: "OTHER" }, checklistStates: { A: "NOT_REVIEWED", B: "NOT_REVIEWED" } });
    updateTaskAnswers.mockResolvedValue(updated);
    const { onSaved } = renderQuestions();
    await opened();

    pick(CITIZEN, "Yes");
    pick(AUTHORITY, AUTHORITY.options.find(o => o.value === "OTHER").label.en);
    fireEvent.click(screen.getByRole("button", { name: "Update my list" }));

    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(updated));
    expect(updateTaskAnswers).toHaveBeenCalledWith("task-1",
      { [CITIZEN.field]: true, [AUTHORITY.field]: "OTHER", [BPL.field]: null }, null);
    expect(screen.queryByRole("group", { name: CITIZEN.question.en })).not.toBeInTheDocument();
  });

  it("stays closed on an existing checklist and reopens with the saved answers", async () => {
    renderQuestions({ askFirst: false, task: task({ answers: { [BPL.field]: false } }) });
    expect(await screen.findByText("Fitted to your answers (1 of 3 answered).", {}, LOADED)).toBeInTheDocument();
    expect(screen.queryByRole("group")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Change answers" }));
    expect(within(group(BPL)).getByRole("radio", { name: "No" })).toBeChecked();
    expect(within(group(CITIZEN)).getByRole("radio", { name: "Not sure" })).toBeChecked();
  });

  it("takes a number, refuses a negative one and treats an empty box as 'Not sure'", async () => {
    const [members, resident] = allQuestions.COOPERATIVE_SOCIETY;
    updateTaskAnswers.mockResolvedValue(task({ serviceCode: "COOPERATIVE_SOCIETY" }));
    renderQuestions({ task: task({ serviceCode: "COOPERATIVE_SOCIETY" }) });
    const box = await screen.findByRole("spinbutton", {}, LOADED);

    fireEvent.change(box, { target: { value: "-3" } });
    fireEvent.click(screen.getByRole("button", { name: "Update my list" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Enter a number of 0 or more");
    expect(updateTaskAnswers).not.toHaveBeenCalled();

    fireEvent.change(box, { target: { value: "12" } });
    fireEvent.click(screen.getByRole("button", { name: "Update my list" }));
    await waitFor(() => expect(updateTaskAnswers).toHaveBeenCalledWith("task-1",
      { [members.field]: 12, [resident.field]: null }, null));
  });

  it("sends someone whose session ended back to sign in", async () => {
    updateTaskAnswers.mockRejectedValue(new Error("Failed to save answers: 401"));
    const { onSessionExpired, onSaved } = renderQuestions();
    await opened();
    fireEvent.click(screen.getByRole("button", { name: "Update my list" }));
    await waitFor(() => expect(onSessionExpired).toHaveBeenCalled());
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("says when the answers could not be saved", async () => {
    updateTaskAnswers.mockRejectedValue(new Error("Failed to save answers: 400"));
    renderQuestions();
    await opened();
    fireEvent.click(screen.getByRole("button", { name: "Update my list" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not save your answers");
  });

  it("shows nothing for a service that asks no questions", async () => {
    renderWithProviders(
      <ChecklistQuestions task={task({ serviceCode: "PAN_CARD" })} askFirst onSaved={vi.fn()} onSessionExpired={vi.fn()} />
    );
    // Give the questions file time to load before checking that nothing appeared.
    await new Promise(resolve => setTimeout(resolve, 50));
    expect(screen.queryByRole("heading", { name: "Make this list fit you" })).not.toBeInTheDocument();
    expect(screen.queryByRole("group")).not.toBeInTheDocument();
  });
});
