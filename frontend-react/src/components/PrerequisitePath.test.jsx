import { describe, expect, it } from "vitest";
import { screen, within } from "@testing-library/react";
import { renderWithProviders } from "../test/utils";
import PrerequisitePath from "./PrerequisitePath";

const STEPS = [
  { serviceCode: "AADHAAR_NEW_ENROLLMENT", name: "Aadhaar New Enrollment" },
  { serviceCode: "PAN_INSTANT_EPAN", name: "Instant e-PAN" },
];

describe("PrerequisitePath", () => {
  it("lists the services to go through first, in order, each opening its own page, and ends at this one", () => {
    renderWithProviders(<PrerequisitePath steps={STEPS} current="GST Registration" />);
    const path = screen.getByRole("region", { name: "Get these first" });
    const steps = within(path).getAllByRole("listitem");
    expect(steps.map((step) => step.textContent)).toEqual(["Aadhaar New Enrollment", "Instant e-PAN", "GST RegistrationThis service"]);
    expect(within(steps[0]).getByRole("link")).toHaveAttribute("href", "/service/aadhaar_new_enrollment");
    expect(within(steps[1]).getByRole("link")).toHaveAttribute("href", "/service/pan_instant_epan");
    expect(steps[2]).toHaveAttribute("aria-current", "step");
    expect(within(steps[2]).queryByRole("link")).toBeNull();
  });

  it("shows nothing for a service with nothing to get first", () => {
    renderWithProviders(<PrerequisitePath steps={[]} current="Aadhaar New Enrollment" />);
    expect(screen.queryByRole("region", { name: "Get these first" })).toBeNull();
  });
});
