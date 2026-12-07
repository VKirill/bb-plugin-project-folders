import { describe, expect, it } from "vitest";
import {
  buildFolderBreadcrumb,
  collectSubtreeFolderIds,
  pickUniqueNativeSectionName,
} from "./mirror-plan";

describe("mirror-plan", () => {
  it("builds nested folder breadcrumbs and guards against parent cycles", () => {
    const folders = [
      { id: "f1", parentId: null, name: "Backend" },
      { id: "f2", parentId: "f1", name: "Auth" },
      { id: "f3", parentId: "f2", name: "OAuth" },
      { id: "c1", parentId: "c2", name: "LoopA" },
      { id: "c2", parentId: "c1", name: "LoopB" },
    ];

    expect(buildFolderBreadcrumb("f1", folders)).toBe("Backend");
    expect(buildFolderBreadcrumb("f2", folders)).toBe("Backend / Auth");
    expect(buildFolderBreadcrumb("f3", folders)).toBe("Backend / Auth / OAuth");
    expect(buildFolderBreadcrumb("c1", folders)).toBe("LoopB / LoopA");
  });

  it("collects subtree ids in parent-before-child order", () => {
    const folders = [
      { id: "f1", parentId: null },
      { id: "f2", parentId: "f1" },
      { id: "f3", parentId: "f2" },
      { id: "f4", parentId: "f1" },
      { id: "other", parentId: null },
    ];
    expect(collectSubtreeFolderIds("f1", folders)).toEqual([
      "f1",
      "f2",
      "f4",
      "f3",
    ]);
  });

  it("picks unique native BB section names with project prefix and numeric fallback on collision", () => {
    expect(
      pickUniqueNativeSectionName({
        breadcrumb: "Backend",
        projectName: "Shop",
        takenNames: new Set(),
      }),
    ).toBe("Backend");

    expect(
      pickUniqueNativeSectionName({
        breadcrumb: "Backend",
        projectName: "Blog",
        takenNames: new Set(["backend"]),
      }),
    ).toBe("Blog / Backend");

    expect(
      pickUniqueNativeSectionName({
        breadcrumb: "Backend",
        projectName: "Blog",
        takenNames: new Set(["backend", "blog / backend"]),
      }),
    ).toBe("Blog / Backend (2)");
  });
});
