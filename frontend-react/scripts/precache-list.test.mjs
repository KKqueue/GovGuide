import { describe, expect, it } from "vitest";
import { buildFiles, withBuildFiles } from "./precache-list.mjs";
import WORKER from "../public/sw.js?raw";

describe("the service worker's file list", () => {
  it("holds the build's scripts and styles, but not the 3D street film that loads on demand", () => {
    const names = ["vendor-c3.js", "index-a1.js", "index-b2.css", "street3d-d4.js", "font-e5.woff2"];
    expect(buildFiles(names)).toEqual(["/assets/index-a1.js", "/assets/index-b2.css", "/assets/vendor-c3.js"]);
  });

  it("is filled in with this build's files", () => {
    const filled = withBuildFiles(WORKER, ["/assets/index-a1.js", "/assets/index-b2.css"]);
    expect(filled).toContain('const BUILD_FILES = ["/assets/index-a1.js","/assets/index-b2.css"];');
    expect(filled).not.toContain("const BUILD_FILES = [];");
  });

  it("fails the build when the worker no longer has the place for it", () => {
    expect(() => withBuildFiles("const PRECACHE_URLS = [];", [])).toThrow("BUILD_FILES");
  });
});
