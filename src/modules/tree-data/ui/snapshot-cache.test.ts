// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { defaultPrefs } from "../../../../preferences";
import {
  filterTreeSnapshotForProjects,
  flushPendingSnapshotWritesForTests,
  readPrefsSnapshot,
  readTreeSnapshot,
  resetSnapshotMemoryForTests,
  writePrefsSnapshot,
  writeTreeSnapshot,
} from "./snapshot-cache";

const SCOPE_A = "srv:hub-a";
const SCOPE_B = "srv:hub-b";

describe("snapshot-cache", () => {
  afterEach(() => {
    localStorage.clear();
    resetSnapshotMemoryForTests();
  });

  it("isolates snapshots by server scope and round-trips valid entries", () => {
    const now = 1_700_000_000_000;
    writeTreeSnapshot(
      SCOPE_A,
      {
        folders: [
          {
            id: "f1",
            projectId: "p1",
            hostId: "h1",
            parentId: null,
            name: "Backend",
            path: "/work/backend",
          },
        ],
        roots: [
          {
            id: "p1",
            projectId: "p1",
            hostId: "h1",
            parentId: null,
            name: "Demo",
            path: "/work",
          },
        ],
        bindings: { env_1: "f1" },
        places: { thr_1: "f1" },
        sectionIds: { f1: "sec_1" },
        machines: [{ id: "h1", name: "Mac", connected: true }],
        projectGroups: [],
        projectGroupMembers: {},
      },
      now,
    );
    flushPendingSnapshotWritesForTests();
    resetSnapshotMemoryForTests();

    const loadedA = readTreeSnapshot(SCOPE_A, now + 1_000);
    expect(loadedA?.folders).toHaveLength(1);
    expect(loadedA?.sectionIds).toEqual({ f1: "sec_1" });
    expect(loadedA?.errors).toEqual([]);
    expect(readTreeSnapshot(SCOPE_B, now + 1_000)).toBeNull();
    expect(readTreeSnapshot(null, now + 1_000)).toBeNull();
  });

  it("rejects expired, corrupted, or malformed element entries like folders: [null]", () => {
    const now = 1_700_000_000_000;
    localStorage.setItem("project-folders:tree-cache:v2:" + SCOPE_A, "{bad json");
    expect(readTreeSnapshot(SCOPE_A, now)).toBeNull();

    resetSnapshotMemoryForTests();
    localStorage.setItem(
      "project-folders:tree-cache:v2:" + SCOPE_A,
      JSON.stringify({
        savedAt: now,
        folders: [null],
        roots: [],
        bindings: {},
        places: {},
      }),
    );
    expect(readTreeSnapshot(SCOPE_A, now)).toBeNull();

    resetSnapshotMemoryForTests();
    localStorage.setItem(
      "project-folders:tree-cache:v2:" + SCOPE_A,
      JSON.stringify({
        savedAt: now - 8 * 24 * 60 * 60 * 1000,
        folders: [],
        roots: [],
        bindings: {},
        places: {},
      }),
    );
    expect(readTreeSnapshot(SCOPE_A, now)).toBeNull();
  });

  it("filters cached tree snapshots against live BB projects to prevent cross-account leakage", () => {
    const now = 1_700_000_000_000;
    writeTreeSnapshot(
      SCOPE_A,
      {
        folders: [
          { id: "f1", projectId: "p_account1", hostId: "h1", parentId: null, name: "Secret", path: "/secret" },
          { id: "f2", projectId: "p_account2", hostId: "h1", parentId: null, name: "Current", path: "/cur" },
        ],
        roots: [
          { id: "p_account1", projectId: "p_account1", hostId: "h1", parentId: null, name: "Acc1", path: "/a1" },
          { id: "p_account2", projectId: "p_account2", hostId: "h1", parentId: null, name: "Acc2", path: "/a2" },
        ],
        bindings: { e1: "f1", e2: "f2" },
        places: { t1: "f1", t2: "f2" },
        sectionIds: { f1: "sec_1", f2: "sec_2" },
        machines: [],
        projectGroups: [],
        projectGroupMembers: { p_account1: "pg1", p_account2: "pg2" },
      },
      now,
    );
    const snap = readTreeSnapshot(SCOPE_A, now)!;
    const filtered = filterTreeSnapshotForProjects(snap, new Set(["p_account2"]));
    expect(filtered.roots.map((r) => r.projectId)).toEqual(["p_account2"]);
    expect(filtered.folders.map((f) => f.id)).toEqual(["f2"]);
    expect(filtered.bindings).toEqual({ e2: "f2" });
    expect(filtered.places).toEqual({ t2: "f2" });
    expect(filtered.sectionIds).toEqual({ f2: "sec_2" });
    expect(filtered.projectGroupMembers).toEqual({ p_account2: "pg2" });
  });

  it("round-trips prefs snapshot, deduplicates identical refs, and tolerates storage errors", () => {
    const now = 1_700_000_000_000;
    const ref = { id: 1 };
    writePrefsSnapshot(
      SCOPE_A,
      ref,
      {
        prefs: defaultPrefs,
        items: { "p:p1": { color: "green", fill: "badge" } },
        stored: true,
      },
      now,
    );
    flushPendingSnapshotWritesForTests();
    resetSnapshotMemoryForTests();

    const loaded = readPrefsSnapshot(SCOPE_A, now + 1_000);
    expect(loaded?.stored).toBe(true);
    expect(loaded?.items["p:p1"]).toEqual({ color: "green", fill: "badge" });

    const origSet = Storage.prototype.setItem;
    Storage.prototype.setItem = () => {
      throw new Error("QuotaExceededError");
    };
    try {
      expect(() => {
        writePrefsSnapshot(SCOPE_A, { id: 2 }, { prefs: defaultPrefs, items: {}, stored: true }, now);
        flushPendingSnapshotWritesForTests();
      }).not.toThrow();
    } finally {
      Storage.prototype.setItem = origSet;
    }
  });
});
