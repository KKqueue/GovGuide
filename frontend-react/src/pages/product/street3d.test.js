import { afterEach, describe, expect, it, vi } from "vitest";
import { mount } from "./street3d";

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

describe("the 3D street film", () => {
  it("leaves the drawn film in place where the browser will not start 3D graphics", () => {
    // A browser without WebGL hands back no graphics context; three.js reports that on the console.
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    vi.spyOn(console, "error").mockImplementation(() => {});
    const section = document.createElement("section");
    const stage = document.createElement("div");
    stage.innerHTML = '<svg class="pp-film__svg"></svg>';
    section.appendChild(stage);
    document.body.appendChild(section);

    expect(mount(stage, section, "guess", { wide: true })).toBeNull();
    expect(stage.classList.contains("is-3d")).toBe(false);
    expect(stage.querySelector("canvas")).toBeNull();
    expect(stage.querySelector("svg.pp-film__svg")).not.toBeNull();
  });
});
