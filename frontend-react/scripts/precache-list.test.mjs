import { describe, expect, it } from "vitest";
import { withBuildFiles } from "./precache-list.mjs";
import WORKER from "../public/sw.js?raw";

describe("the service worker's file list", () => {
  it("is filled in with this build's files", () => {
    const filled = withBuildFiles(WORKER, ["/assets/index-a1.js", "/assets/index-b2.css"]);
    expect(filled).toContain('const BUILD_FILES = ["/assets/index-a1.js","/assets/index-b2.css"];');
    expect(filled).not.toContain("const BUILD_FILES = [];");
  });

  it("fails the build when the worker no longer has the place for it", () => {
    expect(() => withBuildFiles("const PRECACHE_URLS = [];", [])).toThrow("BUILD_FILES");
  });
});
