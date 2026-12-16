// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup } from "@testing-library/react";
import type { PluginComposerApi } from "@get-bb/plugin-sdk/app";
import type { Folder } from "../../../../server";
import {
  buildPlaceMentionParts,
  placeDisplayLabel,
  placeRefText,
} from "../models/place-refs";
import {
  _resetComposerRegistryForTests,
  findComposerAtPoint,
  pickActiveComposer,
  registerComposerTarget,
} from "./composer-registry";
import { clearSidebarNotice } from "./notice-store";
import { copyPlaceRef, insertPlaceRef } from "./place-ref-actions";

function makeFolder(overrides: Partial<Folder>): Folder {
  return {
    id: "fld_1",
    projectId: "proj_1",
    hostId: "host_1",
    parentId: null,
    name: "Backend",
    path: "/work/demo/backend",
    ...overrides,
  };
}

function makeComposer(
  key: string,
  overrides: Partial<PluginComposerApi> = {},
): PluginComposerApi {
  return {
    key,
    scope: { kind: "thread", threadId: "thr_1", projectId: "proj_1" },
    insert: vi.fn(),
    focus: vi.fn(),
    ...overrides,
  } as unknown as PluginComposerApi;
}

describe("place-refs and composer registry", () => {
  afterEach(() => {
    cleanup();
    clearSidebarNotice();
    _resetComposerRegistryForTests();
    vi.restoreAllMocks();
    document.body.innerHTML = "";
  });

  it("formats project and nested section/group labels and mention parts", () => {
    const parent = makeFolder({ id: "fld_parent", name: "project-folders" });
    const group = makeFolder({
      id: "fld_group",
      parentId: "fld_parent",
      name: "PR",
      kind: "group",
      path: "@group/fld_group",
    });
    const root = makeFolder({ id: "proj_1", name: "BB-сервис", path: "/work" });

    expect(placeDisplayLabel(root, true, [parent, group])).toBe("BB-сервис");
    expect(placeDisplayLabel(group, false, [parent, group])).toBe(
      "project-folders / PR",
    );

    const secTarget = {
      kind: "section" as const,
      sectionId: "sec_123",
      label: "project-folders / PR",
    };
    expect(placeRefText(secTarget)).toBe("@section:sec_123");
    expect(buildPlaceMentionParts(secTarget)).toEqual([
      {
        kind: "section",
        sectionId: "sec_123",
        label: "project-folders / PR",
        from: 0,
        to: "project-folders / PR".length,
      },
    ]);

    const projTarget = {
      kind: "project" as const,
      projectId: "proj_1",
      label: "BB-сервис",
    };
    expect(placeRefText(projTarget)).toBe("@project:proj_1");
    expect(buildPlaceMentionParts(projTarget)).toEqual([
      {
        kind: "project",
        projectId: "proj_1",
        label: "BB-сервис",
        from: 0,
        to: "BB-сервис".length,
      },
    ]);
  });

  it("copies cached @section:ID without calling ensureBbSection", async () => {
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    const ensureBbSection = vi.fn(async () => "sec_should_not_be_called");
    const folder = makeFolder({ id: "fld_1", name: "Backend" });

    const ok = await copyPlaceRef({
      folder,
      root: false,
      allFolders: [folder],
      sectionIds: { fld_1: "sec_cached" },
      ensureBbSection,
    });

    expect(ok).toBe(true);
    expect(ensureBbSection).not.toHaveBeenCalled();
    expect(writeText).toHaveBeenCalledWith("@section:sec_cached");
  });

  it("lazily resolves native section id via ensureBbSection when missing from cache", async () => {
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    const ensureBbSection = vi.fn(async () => "sec_created");
    const group = makeFolder({
      id: "fld_g1",
      name: "PR",
      kind: "group",
      path: "@group/fld_g1",
    });

    const ok = await copyPlaceRef({
      folder: group,
      root: false,
      allFolders: [group],
      sectionIds: {},
      ensureBbSection,
    });

    expect(ok).toBe(true);
    expect(ensureBbSection).toHaveBeenCalledWith("fld_g1");
    expect(writeText).toHaveBeenCalledWith("@section:sec_created");
  });

  it("copies @project:ID for root project nodes", async () => {
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    const root = makeFolder({ id: "proj_9", projectId: "proj_9", name: "Demo" });

    const ok = await copyPlaceRef({
      folder: root,
      root: true,
      allFolders: [],
      sectionIds: {},
      ensureBbSection: vi.fn(async () => null),
    });

    expect(ok).toBe(true);
    expect(writeText).toHaveBeenCalledWith("@project:proj_9");
  });

  it("inserts native section mention into the most recently focused registered composer", async () => {
    const shellA = document.createElement("div");
    shellA.setAttribute("data-promptbox-shell", "");
    const shellB = document.createElement("div");
    shellB.setAttribute("data-promptbox-shell", "");
    document.body.append(shellA, shellB);

    const composerA = makeComposer("thread:a");
    const composerB = makeComposer("thread:b");
    const unregA = registerComposerTarget(composerA, shellA);
    const unregB = registerComposerTarget(composerB, shellB);

    shellA.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    expect(pickActiveComposer()).toBe(composerA);

    const folder = makeFolder({ id: "fld_1", name: "Backend" });
    const ok = await insertPlaceRef({
      folder,
      root: false,
      allFolders: [folder],
      sectionIds: { fld_1: "sec_be" },
      ensureBbSection: vi.fn(async () => null),
    });

    expect(ok).toBe(true);
    expect(composerA.insert).toHaveBeenCalledWith(
      [
        {
          kind: "section",
          sectionId: "sec_be",
          label: "Backend",
          from: 0,
          to: "Backend".length,
        },
      ],
      { at: "cursor" },
    );
    expect(composerA.focus).toHaveBeenCalledTimes(1);
    expect(composerB.insert).not.toHaveBeenCalled();

    unregA();
    unregB();
  });

  it("falls back to plain @section:ID text when structured insert throws", async () => {
    const insert = vi
      .fn()
      .mockImplementationOnce(() => {
        throw new Error("cursor failed");
      })
      .mockImplementationOnce(() => {
        throw new Error("structured unsupported");
      })
      .mockImplementationOnce(() => {});
    const composer = makeComposer("thread:fallback", { insert });
    const folder = makeFolder({ id: "fld_1", name: "Backend" });

    const ok = await insertPlaceRef({
      folder,
      root: false,
      allFolders: [folder],
      sectionIds: { fld_1: "sec_be" },
      ensureBbSection: vi.fn(async () => null),
      composer,
    });

    expect(ok).toBe(true);
    expect(insert).toHaveBeenLastCalledWith("@section:sec_be", {
      at: "cursor",
    });
    expect(composer.focus).toHaveBeenCalledTimes(1);
  });

  it("finds the exact split-pane composer under pointer coordinates", () => {
    const shellLeft = document.createElement("div");
    shellLeft.setAttribute("data-promptbox-shell", "");
    const inputLeft = document.createElement("textarea");
    shellLeft.append(inputLeft);

    const shellRight = document.createElement("div");
    shellRight.setAttribute("data-promptbox-shell", "");
    const inputRight = document.createElement("textarea");
    shellRight.append(inputRight);

    document.body.append(shellLeft, shellRight);

    const leftComposer = makeComposer("thread:left");
    const rightComposer = makeComposer("thread:right");
    registerComposerTarget(leftComposer, shellLeft);
    registerComposerTarget(rightComposer, shellRight);

    document.elementsFromPoint = vi.fn((x: number) =>
      x < 500 ? [inputLeft, shellLeft] : [inputRight, shellRight],
    );

    expect(findComposerAtPoint(200, 300)?.composer).toBe(leftComposer);
    expect(findComposerAtPoint(700, 300)?.composer).toBe(rightComposer);
  });
});
