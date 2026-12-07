import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, within } from "@testing-library/react";
import { renderWithProviders } from "../test/utils";
import StateVersion from "./StateVersion";
import { fetchStateVersion } from "../api/services";
import { LanguageProvider } from "../hooks/useLanguage";

vi.mock("../api/services", async (importOriginal) => ({
  ...(await importOriginal()),
  fetchStateVersion: vi.fn(),
}));

const CHECKED = ["KA", "MH", "TN"];

const TAMIL_NADU = {
  serviceCode: "CASTE_CERTIFICATE",
  stateCode: "TN",
  checkedOn: "2026-12-05",
  localName: "Community Certificate",
  apply: [
    { label: "TNeGA e-Sevai", url: "https://www.tnesevai.tn.gov.in/", mode: "ONLINE", sourceUrl: "https://www.tn.gov.in/a" },
    { label: "Taluk office", url: null, mode: "OFFLINE", sourceUrl: "https://www.tn.gov.in/b" },
  ],
  office: { text: "Tahsildar", sourceUrl: "https://www.tn.gov.in/c" },
  fees: [
    { amount: 60, unit: "INR", covers: "service charge at e-Sevai", sourceUrl: "https://www.tn.gov.in/d" },
    { amount: 0, unit: "INR", covers: "application", sourceUrl: "https://www.tn.gov.in/e" },
  ],
  timeLimit: { days: 15, basis: "working days", sourceUrl: "https://www.tn.gov.in/f" },
};

const picker = () => screen.getByRole("combobox", { name: "Your state" });

function renderPanel(statesAvailable = CHECKED) {
  return renderWithProviders(<StateVersion serviceCode="CASTE_CERTIFICATE" statesAvailable={statesAvailable} />);
}

afterEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
});

describe("StateVersion", () => {
  it("lists the states checked so far first and asks nothing of the network until one is chosen", () => {
    renderPanel();

    const checked = within(picker()).getByRole("group", { name: "Checked so far" });
    expect(within(checked).getAllByRole("option").map((o) => o.textContent)).toEqual(["Karnataka", "Maharashtra", "Tamil Nadu"]);
    const all = within(picker()).getByRole("group", { name: "All states and union territories" });
    expect(within(all).queryByRole("option", { name: "Tamil Nadu" })).toBeNull();
    expect(within(all).getAllByRole("option")).toHaveLength(33);
    expect(fetchStateVersion).not.toHaveBeenCalled();
  });

  it("shows a checked state's place to apply, office, fees and time limit, each with its official page, and remembers the state", async () => {
    fetchStateVersion.mockResolvedValue(TAMIL_NADU);
    renderPanel();

    fireEvent.change(picker(), { target: { value: "TN" } });

    expect(await screen.findByRole("heading", { name: "In Tamil Nadu" })).toBeInTheDocument();
    expect(fetchStateVersion).toHaveBeenCalledWith("CASTE_CERTIFICATE", "TN");
    expect(localStorage.getItem("govguide-state")).toBe("TN");

    expect(screen.getByText("Community Certificate")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "TNeGA e-Sevai" })).toHaveAttribute("href", "https://www.tnesevai.tn.gov.in/");
    expect(screen.queryByRole("link", { name: "Taluk office" })).toBeNull();
    expect(screen.getByText("Tahsildar")).toBeInTheDocument();
    expect(screen.getByText("₹60")).toBeInTheDocument();
    expect(screen.getByText("15 days")).toBeInTheDocument();

    const sources = screen.getAllByRole("link", { name: /^Official source:/ });
    expect(sources).toHaveLength(6);
    sources.forEach((link) => {
      expect(link).toHaveAttribute("target", "_blank");
      expect(link).toHaveAttribute("rel", "noopener noreferrer");
    });
    expect(screen.getByText(/Checked against official Tamil Nadu government pages on 2026-12-05/)).toBeInTheDocument();
  });

  it("says plainly when the chosen state has not been checked for this service, without asking the network", () => {
    renderPanel();

    fireEvent.change(picker(), { target: { value: "KL" } });

    expect(screen.getByText(/We have not checked Kerala for this service yet/)).toBeInTheDocument();
    expect(fetchStateVersion).not.toHaveBeenCalled();
    expect(localStorage.getItem("govguide-state")).toBe("KL");
  });

  it("opens on the state saved on this device and notes when the details are for one city only", async () => {
    localStorage.setItem("govguide-state", "MH");
    fetchStateVersion.mockResolvedValue({ ...TAMIL_NADU, stateCode: "MH", localName: null, scope: "CITY:Mumbai" });
    renderPanel();

    expect(picker()).toHaveValue("MH");
    expect(await screen.findByText("These details are for Mumbai. Other towns in the state may differ.")).toBeInTheDocument();
  });

  it("shows the Hindi of each fact when Hindi is chosen, and the English where no Hindi is written yet", async () => {
    localStorage.setItem("govguide-lang", "hi");
    localStorage.setItem("govguide-state", "MH");
    fetchStateVersion.mockResolvedValue({
      ...TAMIL_NADU,
      stateCode: "MH",
      scope: "CITY:Mumbai",
      localName: "Community Certificate",
      localNameHi: "समुदाय प्रमाणपत्र",
      apply: [{ ...TAMIL_NADU.apply[0], labelHi: "TNeGA e-Sevai पोर्टल" }, TAMIL_NADU.apply[1]],
      office: { ...TAMIL_NADU.office, textHi: "तहसीलदार" },
      fees: [{ ...TAMIL_NADU.fees[0], coversHi: "e-Sevai पर सेवा शुल्क" }],
      timeLimit: { ...TAMIL_NADU.timeLimit, basisHi: "कार्य दिवस" },
    });
    renderWithProviders(
      <LanguageProvider>
        <StateVersion serviceCode="CASTE_CERTIFICATE" statesAvailable={CHECKED} />
      </LanguageProvider>,
    );

    expect(await screen.findByText("समुदाय प्रमाणपत्र")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "TNeGA e-Sevai पोर्टल" })).toHaveAttribute("href", "https://www.tnesevai.tn.gov.in/");
    expect(screen.getByText("Taluk office")).toBeInTheDocument();
    expect(screen.getByText("तहसीलदार")).toBeInTheDocument();
    expect(screen.getByText(/e-Sevai पर सेवा शुल्क/)).toBeInTheDocument();
    expect(screen.getByText("कार्य दिवस")).toBeInTheDocument();
    expect(screen.getByText(/ये जानकारी मुंबई की है/)).toBeInTheDocument();
    expect(screen.queryByText("Tahsildar")).toBeNull();
  });

  it("tells the person when the state's details could not be loaded", async () => {
    localStorage.setItem("govguide-state", "KA");
    fetchStateVersion.mockRejectedValue(new Error("network"));
    renderPanel();

    expect(await screen.findByRole("alert")).toBeInTheDocument();
  });
});
