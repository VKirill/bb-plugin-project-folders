import { describe, expect, it } from "vitest";
import {
  planNativeSectionImport,
  type NativeBbSection,
  type NativeBbThread,
  type PlanNativeSectionImportInput,
} from "./import-plan";

function makeNextId() {
  let n = 0;
  return () => `grp_${++n}`;
}

function baseInput(
  overrides: Partial<PlanNativeSectionImportInput> = {},
): PlanNativeSectionImportInput {
  return {
    nativeSections: [],
    threads: [],
    existingFolders: [],
    projectRoots: [{ projectId: "p1", hostId: "h1" }],
    existingBindings: {},
    existingPlaces: {},
    existingSectionLinks: [],
    existingThreadImports: new Map(),
    nextId: makeNextId(),
    ...overrides,
  };
}

describe("planNativeSectionImport", () => {
  it("imports native BB sections per project in creation order and files root threads", () => {
    const sections: NativeBbSection[] = [
      { id: "sec_2", name: "Frontend", createdAt: 200 },
      { id: "sec_1", name: "Backend", createdAt: 100 },
      { id: "sec_empty", name: "Unused", createdAt: 300 },
    ];
    const threads: NativeBbThread[] = [
      { id: "t1", projectId: "p1", sectionId: "sec_1" },
      { id: "t2", projectId: "p1", sectionId: "sec_1" },
      { id: "t3", projectId: "p1", sectionId: "sec_2" },
      { id: "t4", projectId: "p1", sectionId: null },
    ];

    const plan = planNativeSectionImport(
      baseInput({ nativeSections: sections, threads }),
    );

    expect(plan.newGroups).toEqual([
      {
        id: "grp_1",
        projectId: "p1",
        hostId: "h1",
        parentId: null,
        name: "Backend",
        path: "@group/grp_1",
        kind: "group",
        sort: 0,
      },
      {
        id: "grp_2",
        projectId: "p1",
        hostId: "h1",
        parentId: null,
        name: "Frontend",
        path: "@group/grp_2",
        kind: "group",
        sort: 1,
      },
    ]);
    expect(plan.newSectionLinks).toEqual([
      { bbSectionId: "sec_1", projectId: "p1", folderId: "grp_1" },
      { bbSectionId: "sec_2", projectId: "p1", folderId: "grp_2" },
    ]);
    expect(plan.newThreadPlaces).toEqual([
      { threadId: "t1", projectId: "p1", folderId: "grp_1" },
      { threadId: "t2", projectId: "p1", folderId: "grp_1" },
      { threadId: "t3", projectId: "p1", folderId: "grp_2" },
    ]);
    expect(plan.newThreadImports).toEqual([
      { threadId: "t1", bbSectionId: "sec_1" },
      { threadId: "t2", bbSectionId: "sec_1" },
      { threadId: "t3", bbSectionId: "sec_2" },
    ]);
  });

  it("creates independent groups when one BB section spans standard and personal projects", () => {
    const plan = planNativeSectionImport(
      baseInput({
        nativeSections: [{ id: "sec_1", name: "Urgent", createdAt: 100 }],
        threads: [
          { id: "t1", projectId: "p1", sectionId: "sec_1" },
          { id: "t2", projectId: "p_personal", sectionId: "sec_1" },
        ],
      }),
    );

    expect(plan.newGroups).toEqual([
      {
        id: "grp_1",
        projectId: "p1",
        hostId: "h1",
        parentId: null,
        name: "Urgent",
        path: "@group/grp_1",
        kind: "group",
        sort: 0,
      },
      {
        id: "grp_2",
        projectId: "p_personal",
        hostId: "",
        parentId: null,
        name: "Urgent",
        path: "@group/grp_2",
        kind: "group",
        sort: 0,
      },
    ]);
    expect(plan.newThreadPlaces).toEqual([
      { threadId: "t1", projectId: "p1", folderId: "grp_1" },
      { threadId: "t2", projectId: "p_personal", folderId: "grp_2" },
    ]);
  });

  it("does not pin child threads whose live parent is in the same project, but imports orphans", () => {
    const plan = planNativeSectionImport(
      baseInput({
        nativeSections: [
          { id: "sec_1", name: "Backend", createdAt: 100 },
          { id: "sec_2", name: "Orphans", createdAt: 200 },
        ],
        threads: [
          { id: "parent", projectId: "p1", sectionId: "sec_1" },
          {
            id: "child_same",
            projectId: "p1",
            parentThreadId: "parent",
            sectionId: "sec_1",
          },
          {
            id: "child_unsectioned_parent",
            projectId: "p1",
            parentThreadId: "root_no_sec",
            sectionId: "sec_2",
          },
          { id: "root_no_sec", projectId: "p1", sectionId: null },
          {
            id: "child_missing_parent",
            projectId: "p1",
            parentThreadId: "archived_parent",
            sectionId: "sec_2",
          },
          {
            id: "child_other_project_parent",
            projectId: "p1",
            parentThreadId: "other_proj_parent",
            sectionId: "sec_2",
          },
          { id: "other_proj_parent", projectId: "p2", sectionId: null },
        ],
      }),
    );

    expect(plan.newThreadPlaces.map((p) => p.threadId)).toEqual([
      "parent",
      "child_missing_parent",
      "child_other_project_parent",
    ]);
  });

  it("handles parent-child cycles safely without infinite loops", () => {
    const plan = planNativeSectionImport(
      baseInput({
        nativeSections: [{ id: "sec_1", name: "Cycle", createdAt: 100 }],
        threads: [
          {
            id: "a",
            projectId: "p1",
            parentThreadId: "b",
            sectionId: "sec_1",
          },
          {
            id: "b",
            projectId: "p1",
            parentThreadId: "a",
            sectionId: "sec_1",
          },
        ],
      }),
    );

    expect(plan.newGroups).toHaveLength(1);
    expect(plan.newThreadPlaces).toEqual([
      { threadId: "a", projectId: "p1", folderId: "grp_1" },
    ]);
  });

  it("is idempotent and never drags back chats the user moved out", () => {
    const plan = planNativeSectionImport(
      baseInput({
        nativeSections: [{ id: "sec_1", name: "Backend", createdAt: 100 }],
        threads: [
          { id: "t1", projectId: "p1", sectionId: "sec_1" },
          { id: "t2", projectId: "p1", sectionId: "sec_1" },
        ],
        existingFolders: [
          {
            id: "grp_1",
            projectId: "p1",
            hostId: "h1",
            parentId: null,
            name: "Renamed API",
            sort: 0,
            kind: "group",
          },
        ],
        existingSectionLinks: [
          { bbSectionId: "sec_1", projectId: "p1", folderId: "grp_1" },
        ],
        existingThreadImports: new Map([["t1", "sec_1"]]),
        // t1 was moved back to project root (deleted from thread_places); t2 is new.
        existingPlaces: {},
      }),
    );

    expect(plan.newGroups).toEqual([]);
    expect(plan.newSectionLinks).toEqual([]);
    expect(plan.newThreadPlaces).toEqual([
      { threadId: "t2", projectId: "p1", folderId: "grp_1" },
    ]);
    expect(plan.newThreadImports).toEqual([
      { threadId: "t2", bbSectionId: "sec_1" },
    ]);
  });

  it("never resurrects an imported group after the user deleted it", () => {
    const plan = planNativeSectionImport(
      baseInput({
        nativeSections: [{ id: "sec_1", name: "Backend", createdAt: 100 }],
        threads: [{ id: "t_new", projectId: "p1", sectionId: "sec_1" }],
        existingFolders: [],
        existingSectionLinks: [
          { bbSectionId: "sec_1", projectId: "p1", folderId: "grp_deleted" },
        ],
      }),
    );

    expect(plan.newGroups).toEqual([]);
    expect(plan.newSectionLinks).toEqual([]);
    expect(plan.newThreadPlaces).toEqual([]);
    expect(plan.newThreadImports).toEqual([
      { threadId: "t_new", bbSectionId: "sec_1" },
    ]);
  });

  it("never overwrites manual placements or real folder bindings and avoids ghost groups", () => {
    const plan = planNativeSectionImport(
      baseInput({
        nativeSections: [{ id: "sec_1", name: "Backend", createdAt: 100 }],
        threads: [
          {
            id: "t_bound",
            projectId: "p1",
            sectionId: "sec_1",
            environmentId: "env_api",
          },
          { id: "t_manual", projectId: "p1", sectionId: "sec_1" },
        ],
        existingFolders: [
          {
            id: "f_api",
            projectId: "p1",
            hostId: "h1",
            parentId: null,
            name: "api",
            sort: 0,
            kind: "folder",
          },
        ],
        existingBindings: { env_api: "f_api" },
        existingPlaces: { t_manual: "f_api" },
      }),
    );

    expect(plan.newGroups).toEqual([]);
    expect(plan.newSectionLinks).toEqual([]);
    expect(plan.newThreadPlaces).toEqual([]);
    expect(plan.newThreadImports).toEqual([
      { threadId: "t_bound", bbSectionId: "sec_1" },
      { threadId: "t_manual", bbSectionId: "sec_1" },
    ]);
  });

  it("reuses an existing top-level folder or group with a matching name instead of duplicating", () => {
    const plan = planNativeSectionImport(
      baseInput({
        nativeSections: [{ id: "sec_1", name: "  Backend ", createdAt: 100 }],
        threads: [{ id: "t1", projectId: "p1", sectionId: "sec_1" }],
        existingFolders: [
          {
            id: "f_existing",
            projectId: "p1",
            hostId: "h1",
            parentId: null,
            name: "backend",
            sort: 2,
            kind: "folder",
          },
        ],
      }),
    );

    expect(plan.newGroups).toEqual([]);
    expect(plan.newSectionLinks).toEqual([
      { bbSectionId: "sec_1", projectId: "p1", folderId: "f_existing" },
    ]);
    expect(plan.newThreadPlaces).toEqual([
      { threadId: "t1", projectId: "p1", folderId: "f_existing" },
    ]);
  });
});
