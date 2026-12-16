import { describe, it, expect } from "vitest";
import {
  defaultPrefs,
  machineStartingFolderSchema,
  prefsSaveSchema,
  prefsSchema,
  startingFolderSchema,
  exportPayload,
  parseImport,
  parseItemStyles,
  parsePrefs,
  presetAppearance,
  projectColor,
  resolveStyle,
} from "./preferences";
import { firstEmoji } from "./appearance";

const folders = [
  { id: "a", parentId: null, projectId: "p" },
  { id: "b", parentId: "a", projectId: "p" },
  { id: "c", parentId: "b", projectId: "p" },
  { id: "d", parentId: "c", projectId: "p" },
];
const look = (prefs = defaultPrefs, items = {}, id: string | null = null) =>
  resolveStyle({
    prefs,
    items,
    folders,
    projectId: "p",
    folder: id ? folders.find((f) => f.id === id)! : null,
  });

describe("preferences", () => {
  it("moves the old default indent 8 to the new 12 px step and keeps chosen indents", () => {
    // Saved before 0.10.3: the whole object, with the old default left alone.
    const { treeGeometry: _, ...oldView } = defaultPrefs.view;
    const saved = (view: object) => ({ ...defaultPrefs, view });
    expect(parsePrefs(saved({ ...oldView, indent: 8 })).view.indent).toBe(1);
    // Any other old indent was chosen on purpose.
    expect(parsePrefs(saved({ ...oldView, indent: 4 })).view.indent).toBe(4);
    expect(parsePrefs(saved({ ...oldView, indent: 0 })).view.indent).toBe(0);
    // 8 chosen with the new geometry stays 8.
    expect(
      parsePrefs(saved({ ...oldView, indent: 8, treeGeometry: 2 })).view.indent,
    ).toBe(8);
    // What is read back is saved with the marker, so it is upgraded only once.
    const upgraded = parsePrefs(saved({ ...oldView, indent: 8 }));
    expect(upgraded.view.treeGeometry).toBe(2);
    expect(parsePrefs(JSON.parse(JSON.stringify(upgraded)))).toEqual(upgraded);
    // An old backup is upgraded the same way on import.
    expect(
      parseImport(
        JSON.stringify(
          exportPayload(saved({ ...oldView, indent: 8 }) as typeof defaultPrefs, {}),
        ),
      ).prefs.view.indent,
    ).toBe(1);
    // A tab on an older version still passes the save contract.
    expect(prefsSchema.safeParse(saved({ ...oldView, indent: 8 })).success).toBe(
      true,
    );
    expect(parsePrefs(null).view).toMatchObject({ indent: 1, treeGeometry: 2 });
  });

  it("defaults older preferences and exports to the home folder", () => {
    const { projects, ...legacy } = defaultPrefs;
    expect(parsePrefs(legacy).projects).toEqual(projects);
    expect(prefsSchema.parse(legacy).projects).toEqual(projects);
    expect(
      parseImport(
        JSON.stringify(exportPayload(legacy as typeof defaultPrefs, {})),
      ).prefs.projects,
    ).toEqual(projects);
  });

  it("normalizes imported host settings even when unrelated fields fall back", () => {
    const repoHosts = [{ name: "Work", host: "Git.Example.com", provider: "gitea",
      webUrl: "https://Git.Example.com:443/", icon: "Gitea" }];
    expect(parsePrefs({ projects: { repoHosts }, view: { indent: -1 } }).projects.repoHosts).toEqual([
      { ...repoHosts[0], host: "git.example.com", webUrl: "https://git.example.com", aliases: [] },
    ]);
  });

  it("preserves configured hosts from legacy appearance files, but honors an explicit empty list", () => {
    const current = [{ ...defaultPrefs.projects.repoHosts[0], aliases: ["work"] }];
    const { repoHosts: _, ...legacyProjects } = defaultPrefs.projects;
    const from = (projects: unknown) => parseImport(JSON.stringify({
      ...exportPayload(defaultPrefs, {}), prefs: { ...defaultPrefs, projects },
    }), current).prefs.projects;
    expect(from(legacyProjects).repoHosts).toEqual(current);
    expect(from({ ...legacyProjects, repoHosts: [] }).repoHosts).toEqual([]);
  });

  it("preserves the starting folder across export and import, rejecting invalid paths", () => {
    const prefs = {
      ...defaultPrefs,
      projects: { ...defaultPrefs.projects, startingFolder: "/work/My projects" },
    };
    expect(parsePrefs(prefs)).toEqual(prefs);
    expect(parseImport(JSON.stringify(exportPayload(prefs, {}))).prefs).toEqual(
      prefs,
    );
    for (const startingFolder of [
      "relative",
      "~/Projects",
      "/work\u0000bad",
      "/work\n",
      "/work\u007f",
      "/" + "a".repeat(4096),
    ]) {
      expect(startingFolderSchema.safeParse(startingFolder).success).toBe(
        false,
      );
      expect(
        parsePrefs({ projects: { startingFolder } }).projects.startingFolder,
      ).toBe("");
    }
    expect(startingFolderSchema.safeParse("").success).toBe(true);
    expect(startingFolderSchema.safeParse("/").success).toBe(true);
  });

  it("round-trips fully qualified machine folders through save, load and import", () => {
    const projects = {
      ...defaultPrefs.projects,
      startingFolder: "/legacy/projects",
      startingFolders: {
        linux: "/work/My projects",
        windows: "C:\\Users\\Me\\Projects",
        driveRoot: "d:/",
        network: "\\\\server\\share\\My projects",
        shareRoot: "\\\\server\\share",
        forwardSlashes: "//server/share/Projects",
        unset: "",
      },
    };
    const saved = prefsSaveSchema.parse({ ...defaultPrefs, projects });
    const parsed = parsePrefs(JSON.parse(JSON.stringify(saved)));
    expect(parsed.projects).toEqual(projects);
    expect(parseImport(JSON.stringify(exportPayload(parsed, {}))).prefs).toEqual(parsed);
    expect(prefsSchema.parse({ ...defaultPrefs, projects }).projects).toEqual(projects);

    // The global field still has its original POSIX-only validation.
    for (const startingFolder of [projects.startingFolders.windows, projects.startingFolders.network]) {
      expect(startingFolderSchema.safeParse(startingFolder).success).toBe(false);
      expect(parsePrefs({ projects: { startingFolder } }).projects.startingFolder).toBe("");
    }
  });

  it.each([
    "Projects",
    "~/Projects",
    "C:Projects",
    "C:",
    "\\Projects",
    "\\\\server",
    "\\\\server\\",
    "\\\\server\\\\share",
    "\\\\.\\PhysicalDrive0",
    "/work\u007f",
    "C:\\work\n",
    "\\\\server\\share\\work\u0000",
  ])("rejects a relative, incomplete, or invalid machine path: %j", (path) => {
    expect(machineStartingFolderSchema.safeParse(path).success).toBe(false);
    const projects = { startingFolder: "/global", startingFolders: { host: path } };
    expect(prefsSaveSchema.safeParse({ ...defaultPrefs, projects }).success).toBe(false);
    expect(parsePrefs({ projects }).projects).toMatchObject({
      startingFolder: "/global",
      startingFolders: {},
    });
  });

  it("enforces the existing path length limit on machine folders", () => {
    const path = "C:/" + "a".repeat(4093);
    expect(machineStartingFolderSchema.safeParse(path).success).toBe(true);
    expect(machineStartingFolderSchema.safeParse(path + "a").success).toBe(false);
  });

  it("keeps valid fields and drops invalid ones one by one", () => {
    const prefs = parsePrefs({
      chatList: { sort: "title", limit: 500, inactiveHours: 6 },
      view: { density: "compact" },
      appearance: {
        levels: { level1: { icon: "icon:Rocket", color: "nope", fill: "row" } },
      },
    });
    expect(prefs.chatList.sort).toBe("title");
    expect(prefs.chatList.limit).toBe(10);
    expect(prefs.chatList.inactiveHours).toBe(6);
    expect(prefs.chatList.sortSectionsByActivity).toBe(true);
    expect(prefs.chatList.inactiveUnit).toBe("hours");
    expect(prefs.chatList.hideIdleHours).toBe(48);
    expect(prefs.chatList.minVisibleSections).toBe(5);
    expect(prefs.view.density).toBe("compact");
    expect(prefs.appearance.levels.level1).toEqual({
      icon: "icon:Rocket",
      fill: "row",
    });
    expect(parsePrefs("garbage")).toEqual(defaultPrefs);
  });

  it("keeps every preset intact through a save and load round trip", () => {
    for (const preset of ["standard", "mono", "levels", "projects"] as const) {
      const prefs = { ...defaultPrefs, appearance: presetAppearance(preset) };
      expect(parsePrefs(JSON.parse(JSON.stringify(prefs)))).toEqual(prefs);
    }
    const custom = parsePrefs({
      appearance: {
        levels: { level2: { icon: "emoji:🚀", color: "#12ab34" } },
      },
    });
    expect(custom.appearance.levels.level2).toEqual({
      icon: "emoji:🚀",
      color: "#12ab34",
      fill: "none",
    });
  });

  it("uses level defaults, with level 3 covering deeper sections", () => {
    const prefs = { ...defaultPrefs, appearance: presetAppearance("levels") };
    expect(look(prefs).color).toBe("blue");
    expect(look(prefs, {}, "a")).toMatchObject({ color: "violet", level: 1 });
    expect(look(prefs, {}, "b").color).toBe("teal");
    expect(look(prefs, {}, "d")).toMatchObject({ color: "amber", level: 4 });
  });

  it("applies an ancestor look to nested sections only when it cascades", () => {
    const items = { "f:a": { icon: "emoji:🚀", color: "#ff0000" } };
    expect(look(defaultPrefs, items, "a").icon).toBe("emoji:🚀");
    expect(look(defaultPrefs, items, "b").icon).toBe("icon:Folder");
    const cascading = {
      "f:a": { icon: "emoji:🚀", color: "#ff0000", cascade: true, limit: 3 },
      "f:c": { color: "green" },
    };
    expect(look(defaultPrefs, cascading, "b")).toMatchObject({
      icon: "emoji:🚀",
      color: "#ff0000",
      limit: 3,
    });
    expect(look(defaultPrefs, cascading, "c").color).toBe("green");
    expect(look(defaultPrefs, cascading, "d").color).toBe("#ff0000");
  });

  it.each([undefined, false, true])(
    "applies machine chat defaults independently of visual cascade (%j)",
    (cascade) => {
      const items = parseItemStyles({
        "m:h1": { icon: "emoji:🚀", color: "teal", fill: "row", sort: "title", limit: 3, cascade },
      });
      const at = (hostId?: string, folder: (typeof folders)[number] | null = null) =>
        resolveStyle({ prefs: defaultPrefs, items, folders, projectId: "p", folder, hostId });

      for (const folder of [null, folders[1]!]) {
        expect(at("h1", folder)).toMatchObject({
          icon: cascade ? "emoji:🚀" : "icon:Folder",
          color: cascade ? "teal" : undefined,
          fill: cascade ? "row" : "none",
          sort: "title",
          limit: 3,
        });
        expect(at("h2", folder)).toMatchObject({ sort: "activity", limit: 10 });
        expect(at(undefined, folder)).toMatchObject({ sort: "activity", limit: 10 });
      }
    },
  );

  it("keeps project and section chat overrides ahead of machine defaults", () => {
    const items = parseItemStyles({
      "m:h1": { sort: "title", limit: 3 },
      "p:p": { sort: "created", cascade: true },
      "f:a": { limit: 6, cascade: true },
      "f:b": { sort: "activity", limit: 8 },
    });
    const at = (folder: (typeof folders)[number] | null) =>
      resolveStyle({ prefs: defaultPrefs, items, folders, projectId: "p", folder, hostId: "h1" });

    expect(at(null)).toMatchObject({ sort: "created", limit: 3 });
    expect(at(folders[0]!)).toMatchObject({ sort: "created", limit: 6 });
    expect(at(folders[1]!)).toMatchObject({ sort: "activity", limit: 8 });
    expect(at(folders[2]!)).toMatchObject({ sort: "created", limit: 6 });
  });

  it("skips groups when counting levels and gives them their own icon", () => {
    const tree = [
      { id: "g", parentId: null, projectId: "p", kind: "group" },
      { id: "s", parentId: "g", projectId: "p" },
      { id: "t", parentId: "s", projectId: "p" },
    ];
    const prefs = { ...defaultPrefs, appearance: presetAppearance("levels") };
    const at = (id: string) =>
      resolveStyle({
        prefs,
        items: {},
        folders: tree,
        projectId: "p",
        folder: tree.find((f) => f.id === id)!,
      });
    expect(at("g")).toMatchObject({ level: 1, icon: "icon:FolderLibrary" });
    expect(at("s")).toMatchObject({ level: 1, color: "violet" });
    expect(at("t")).toMatchObject({ level: 2, color: "teal" });
  });

  it("colors a whole project in project mode", () => {
    const prefs = { ...defaultPrefs, appearance: presetAppearance("projects") };
    expect(look(prefs, {}, "c").color).toBe(projectColor("p"));
    expect(look(prefs, { "p:p": { color: "pink" } }, "c").color).toBe("pink");
  });

  it("round-trips an export and rejects foreign files", () => {
    const items = parseItemStyles({
      "f:a": { icon: "icon:Code" },
      "x:bad": { icon: "icon:Code" },
      "f:empty": {},
    });
    expect(Object.keys(items)).toEqual(["f:a"]);
    const text = JSON.stringify(exportPayload(defaultPrefs, items));
    expect(parseImport(text)).toEqual({ prefs: defaultPrefs, items });
    expect(() => parseImport("{}")).toThrow();
  });

  it("accepts only emoji as custom glyphs", () => {
    expect(firstEmoji("🚀 launch")).toBe("🚀");
    expect(firstEmoji("👨‍👩‍👧")).toBe("👨‍👩‍👧");
    expect(firstEmoji("abc")).toBeNull();
    expect(firstEmoji("")).toBeNull();
  });
});
