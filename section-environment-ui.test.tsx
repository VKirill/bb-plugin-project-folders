// @vitest-environment jsdom
import { beforeAll, afterEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { loadPluginApp, renderSlot } from "@get-bb/plugin-sdk/testing/app";
import { installTestMatchMedia } from "./test-match-media";
import {
  composerEnvironmentId,
  currentPick,
  environmentLabel,
  recallPick,
  rememberPick,
  sectionOptions,
  SECTION_ENVIRONMENT_ID,
} from "./section-tree";

const root = {
  id: "p1",
  projectId: "p1",
  hostId: "h1",
  parentId: null,
  path: "/work",
  name: "Project",
};
const section = { ...root, id: "f1", path: "/work/Website", name: "Website" };
const nested = {
  ...root,
  id: "f2",
  parentId: "f1",
  path: "/work/Website/Design",
  name: "Design",
};
const group = { ...root, id: "g1", name: "Group", kind: "group" as const };
const remote = { ...root, id: "f3", hostId: "h2", name: "Server" };
const composerKey = "test-composer:new-thread:p1";

let app: Awaited<ReturnType<typeof loadPluginApp>>;
beforeAll(async () => {
  installTestMatchMedia();
  app = await loadPluginApp(() => import("./app"));
});
afterEach(() => {
  cleanup();
  rememberPick(null);
});

describe("the control BB renders for it", () => {
  it("keeps parents before children and counts the depth", () => {
    const options = sectionOptions(
      { folders: [nested, section, remote], roots: [root] },
      "p1",
      "h1",
    );
    expect(options.map((o) => [o.folder.name, o.depth])).toEqual([
      ["Website", 0],
      ["Design", 1],
    ]);
  });
  it("offers sections the device reaches through a bound copy", () => {
    const boundSection = {
      ...section,
      paths: [
        { hostId: "h1", path: "/work/Website" },
        { hostId: "h2", path: "/srv/Website" },
      ],
    };
    const boundNested = {
      ...nested,
      paths: [
        { hostId: "h1", path: "/work/Website/Design" },
        { hostId: "h2", path: "/srv/Design" },
      ],
    };
    const options = sectionOptions(
      { folders: [boundNested, boundSection, remote], roots: [root] },
      "p1",
      "h2",
    );
    expect(options.map((o) => [o.folder.name, o.depth])).toEqual([
      ["Website", 0],
      ["Design", 1],
      ["Server", 0],
    ]);
    expect(options.every((o) => o.available)).toBe(true);
  });
  it("keeps a copyless parent only as the shape of its bound child", () => {
    const childOnly = {
      ...nested,
      paths: [
        { hostId: "h1", path: "/work/Website/Design" },
        { hostId: "h2", path: "/srv/Design" },
      ],
    };
    const options = sectionOptions(
      { folders: [childOnly, section, remote], roots: [root] },
      "p1",
      "h2",
    );
    const website = options.find((o) => o.folder.id === "f1");
    const design = options.find((o) => o.folder.id === "f2");
    expect(website?.available).toBe(false);
    expect(design?.available).toBe(true);
    expect(design?.depth).toBe(1);
  });
  it("submits the chosen section and leaves groups out", async () => {
    const registration = app.environmentProviderInputs.find(
      (r) => r.environmentProviderId === SECTION_ENVIRONMENT_ID,
    )!;
    const changes: unknown[] = [];
    const view = renderSlot(
      { id: "inputs", component: registration.component },
      {
        projectId: "p1",
        target: { kind: "existing-host", hostId: "h1" },
        value: null,
        onChange: (next: unknown) => changes.push(next),
      },
      {
        rpc: {
          list: () => ({
            folders: [section, nested, group, remote],
            roots: [root],
            bindings: {},
            places: {},
            errors: [],
            machines: [{ id: "h1", name: "Mac", connected: true }],
          }),
        },
      },
    );
    const trigger = (await waitFor(() =>
      view.getByRole("button", { name: "Project section" }),
    )) as HTMLButtonElement;
    expect(trigger.closest("[data-bb-ru-skip]")).not.toBeNull();
    expect(trigger.closest("[data-bb-russian-skip]")).not.toBeNull();
    expect(trigger.textContent).toContain("Choose a project section");
    fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false, pointerType: "mouse" });
    const items = await waitFor(() => view.getAllByRole("menuitem"));
    expect(items.map((el) => el.textContent?.trim())).toEqual([
      "Website",
      "Design",
    ]);
    fireEvent.click(items[1]!);
    expect(changes).toEqual([{ status: "ready", value: { folderId: "f2" } }]);
    view.lifecycle.unmount();
  });
  it("shows the bound copy path for the target device in tooltips", async () => {
    const registration = app.environmentProviderInputs.find(
      (r) => r.environmentProviderId === SECTION_ENVIRONMENT_ID,
    )!;
    const boundWebsite = {
      ...section,
      paths: [
        { hostId: "h1", path: "/work/Website" },
        { hostId: "h2", path: "/srv/Website" },
      ],
    };
    const view = renderSlot(
      { id: "inputs", component: registration.component },
      {
        projectId: "p1",
        target: { kind: "existing-host", hostId: "h2" },
        value: { folderId: "f1" },
        onChange: () => {},
      },
      {
        rpc: {
          list: () => ({
            folders: [boundWebsite],
            roots: [root, { ...root, hostId: "h2", path: "/srv/project" }],
            bindings: {},
            places: {},
            errors: [],
            machines: [
              { id: "h1", name: "Mac", connected: true },
              { id: "h2", name: "OVH", connected: true },
            ],
          }),
        },
      },
    );
    const trigger = (await waitFor(() =>
      view.getByRole("button", { name: "Project section" }),
    )) as HTMLButtonElement;
    expect(trigger.title).toBe("/srv/Website");
    fireEvent.pointerDown(trigger, {
      button: 0,
      ctrlKey: false,
      pointerType: "mouse",
    });
    const item = await view.findByRole("menuitem", { name: /Website/ });
    expect(item.title).toBe("/srv/Website");
    view.lifecycle.unmount();
  });
  it("follows a section picked outside after the input already has a value", async () => {
    const registration = app.environmentProviderInputs.find(
      (r) => r.environmentProviderId === SECTION_ENVIRONMENT_ID,
    )!;
    const changes: unknown[] = [];
    const view = renderSlot(
      { id: "inputs", component: registration.component },
      {
        projectId: "p1",
        target: { kind: "existing-host", hostId: "h1" },
        value: { folderId: "f1" },
        onChange: (next: unknown) => changes.push(next),
      },
      {
        composer: { scope: { kind: "new-thread", projectId: "p1" } },
        rpc: {
          list: () => ({
            folders: [section, nested, group, remote],
            roots: [root],
            bindings: {},
            places: {},
            errors: [],
            machines: [{ id: "h1", name: "Mac", connected: true }],
          }),
        },
      },
    );
    await waitFor(() =>
      expect(
        view.getByRole("button", { name: "Project section" }),
      ).toBeTruthy(),
    );
    act(() =>
      rememberPick({
        composerKey,
        projectId: "p1",
        hostId: "h1",
        folderId: "f2",
      }),
    );
    await waitFor(() =>
      expect(changes).toContainEqual({
        status: "ready",
        value: { folderId: "f2" },
      }),
    );
    view.lifecycle.unmount();
  });
  it("ignores a section picked in another composer draft", async () => {
    const registration = app.environmentProviderInputs.find(
      (r) => r.environmentProviderId === SECTION_ENVIRONMENT_ID,
    )!;
    const changes: unknown[] = [];
    rememberPick({
      composerKey: "test-composer:new-thread:other-draft",
      projectId: "p1",
      hostId: "h1",
      folderId: "f2",
    });
    const view = renderSlot(
      { id: "inputs", component: registration.component },
      {
        projectId: "p1",
        target: { kind: "existing-host", hostId: "h1" },
        value: { folderId: "f1" },
        onChange: (next: unknown) => changes.push(next),
      },
      {
        composer: { scope: { kind: "new-thread", projectId: "p1" } },
        rpc: {
          list: () => ({
            folders: [section, nested, group, remote],
            roots: [root],
            bindings: {},
            places: {},
            errors: [],
            machines: [{ id: "h1", name: "Mac", connected: true }],
          }),
        },
      },
    );
    await waitFor(() =>
      expect(
        view.getByRole("button", { name: "Project section" }).textContent,
      ).toContain("Website"),
    );
    expect(changes).toEqual([]);
    view.lifecycle.unmount();
  });
  it("drops a stale remembered pick instead of blocking the input's valid section", async () => {
    const registration = app.environmentProviderInputs.find(
      (r) => r.environmentProviderId === SECTION_ENVIRONMENT_ID,
    )!;
    const changes: { status: string }[] = [];
    // The draft's own pick points at a section that no longer exists, while
    // BB's input value is a valid one: the stale pick must not win or block.
    rememberPick({
      composerKey,
      projectId: "p1",
      hostId: "h1",
      folderId: "f-gone",
    });
    const view = renderSlot(
      { id: "inputs", component: registration.component },
      {
        projectId: "p1",
        target: { kind: "existing-host", hostId: "h1" },
        value: { folderId: "f1" },
        onChange: (next: { status: string }) => changes.push(next),
      },
      {
        composer: { scope: { kind: "new-thread", projectId: "p1" } },
        rpc: {
          list: () => ({
            folders: [section, nested],
            roots: [root],
            bindings: {},
            places: {},
            errors: [],
            machines: [{ id: "h1", name: "Mac", connected: true }],
          }),
        },
      },
    );
    await waitFor(() =>
      expect(
        view.getByRole("button", { name: "Project section" }).textContent,
      ).toContain("Website"),
    );
    expect(changes.some((c) => c.status === "blocked")).toBe(false);
    expect(recallPick("p1", "h1", composerKey)).toBeNull();
    view.lifecycle.unmount();
  });
  it("blocks submission instead of sending a section that is gone", async () => {
    const registration = app.environmentProviderInputs.find(
      (r) => r.environmentProviderId === SECTION_ENVIRONMENT_ID,
    )!;
    const changes: { status: string }[] = [];
    const view = renderSlot(
      { id: "inputs", component: registration.component },
      {
        projectId: "p1",
        target: { kind: "existing-host", hostId: "h1" },
        value: { folderId: "archived" },
        onChange: (next: { status: string }) => changes.push(next),
      },
      {
        rpc: {
          list: () => ({
            folders: [section],
            roots: [root],
            bindings: {},
            places: {},
            errors: [],
            machines: [{ id: "h1", name: "Mac", connected: true }],
          }),
        },
      },
    );
    await waitFor(() => expect(changes).toHaveLength(1));
    expect(changes[0]).toMatchObject({ status: "blocked" });
    view.lifecycle.unmount();
  });
});

describe("the line naming the section under BB's own composer", () => {
  it("names the section of the environment the composer reuses", () => {
    const tree = {
      folders: [section, nested],
      roots: [root],
      bindings: { "env-1": "f2" },
    };
    expect(environmentLabel(tree, "env-1")).toEqual({
      label: "Project / Website / Design",
      path: "/work/Website/Design",
    });
    // An environment outside the tree is BB's own business.
    expect(environmentLabel(tree, "env-unknown")).toBeNull();
  });
  it("reads only a reused environment out of BB's picker keys", () => {
    const session = {
      getItem: (k: string) =>
        ({
          "bb.promptbox.environment-p1-1": "reuse:env-1",
          "bb.promptbox.environment-p2-1": "provider:project-checkout",
        })[k] ?? null,
    };
    expect(composerEnvironmentId("p1", session)).toBe("env-1");
    expect(composerEnvironmentId("p2", session)).toBeNull();
    expect(composerEnvironmentId(null, session)).toBeNull();
    expect(
      composerEnvironmentId("p1", {
        getItem: () => {
          throw new Error("storage is blocked");
        },
      }),
    ).toBeNull();
  });
});

describe("the section picker in BB's own composer", () => {
  it("keeps the pick while the composer project is still resolving", async () => {
    const registration = app.composerCustomizations
      .flatMap((c) => c.banners ?? [])
      .find((a) => a.id === "section-picker")!;
    // SDK: a null projectId in a new-thread scope means the project has not
    // resolved yet, not that the user chose no project. The pick made for
    // this same draft must survive that window.
    const nullKey = "test-composer:new-thread:";
    rememberPick({
      composerKey: nullKey,
      projectId: "p1",
      hostId: "h1",
      folderId: "f1",
    });
    const view = renderSlot(
      { id: "action", component: registration.component },
      {},
      {
        composer: { scope: { kind: "new-thread", projectId: null } },
        rpc: {
          list: () => ({
            folders: [section, nested],
            roots: [root],
            bindings: {},
            places: {},
            errors: [],
            machines: [{ id: "h1", name: "Mac", connected: true }],
          }),
        },
      },
    );
    await waitFor(() => expect(view.baseElement.textContent).not.toBe(""));
    expect(currentPick(nullKey)?.folderId).toBe("f1");
    view.lifecycle.unmount();
  });

  it("uses the resolved machine and its defaults for the chosen section", async () => {
    const origin = { scope: "machine", folderId: null };
    const registration = app.composerCustomizations
      .flatMap((c) => c.banners ?? [])
      .find((a) => a.id === "section-picker")!;
    const view = renderSlot(
      { id: "action", component: registration.component },
      {},
      {
        composer: { scope: { kind: "new-thread", projectId: "p1" } },
        rpc: {
          list: () => ({
            folders: [section, nested, remote],
            roots: [root, { ...root, hostId: "h2", path: "/srv/project" }],
            bindings: {},
            places: {},
            errors: [],
            machines: [
              { id: "h1", name: "Mac", connected: true },
              { id: "h2", name: "OVH", connected: true },
            ],
          }),
          execution_launch_read: () => ({
            place: { hostId: "h2", path: "/srv/project/Design" },
            effective: {
              model: {
                providerId: "codex",
                model: "remote-model",
                reasoningLevel: "high",
                serviceTier: null,
                origin,
              },
              permissionMode: { value: "full", origin },
              environment: { value: "worktree", origin },
              machine: null,
              agent: null,
            },
          }),
        },
      },
    );
    // The control renders disabled while the tree loads; wait for the real one.
    await waitFor(() =>
      expect(
        (
          view.getByRole("button", {
            name: "Project section",
          }) as HTMLButtonElement
        ).disabled,
      ).toBe(false),
    );
    // Radix opens a desktop menu on pointerdown, not on click.
    fireEvent.pointerDown(
      view.getByRole("button", { name: "Project section" }),
      { button: 0, ctrlKey: false, pointerType: "mouse" },
    );
    fireEvent.click(await view.findByRole("menuitem", { name: /Design/ }));
    await waitFor(() =>
      expect(view.inspection.composer.selections).toHaveLength(1),
    );
    expect(
      view.inspection.rpcCalls.find((c) => c.method === "execution_launch_read")
        ?.input,
    ).toEqual({ projectId: "p1", hostId: "h1", folderId: "f2" });
    await waitFor(() =>
      expect(view.inspection.composer.selections).toHaveLength(1),
    );
    expect(view.inspection.composer.selections[0]).toEqual({
      providerId: "codex",
      model: "remote-model",
      reasoningLevel: "high",
      permissionMode: "full",
      environment: {
        type: "host",
        hostId: "h2",
        workspace: {
          type: "managed-worktree",
          baseBranch: { kind: "default" },
        },
      },
    });
    view.lifecycle.unmount();
  });

  it("keeps an explicitly chosen section copy over a pinned machine", async () => {
    const origin = { scope: "machine", folderId: null };
    const registration = app.composerCustomizations
      .flatMap((c) => c.banners ?? [])
      .find((a) => a.id === "section-picker")!;
    const boundWebsite = {
      ...section,
      paths: [
        { hostId: "h1", path: "/work/Website" },
        { hostId: "h2", path: "/srv/Website" },
      ],
    };
    const view = renderSlot(
      { id: "action", component: registration.component },
      {},
      {
        composer: { scope: { kind: "new-thread", projectId: "p1" } },
        rpc: {
          list: () => ({
            folders: [boundWebsite],
            roots: [root, { ...root, hostId: "h2", path: "/srv/project" }],
            bindings: {},
            places: {},
            errors: [],
            machines: [
              { id: "h1", name: "Mac", connected: true },
              { id: "h2", name: "OVH", connected: true },
            ],
          }),
          // Device h1 is pinned: without preferHost the server resolves back
          // to h1 even when the caller asked for h2.
          execution_launch_read: (input: {
            hostId?: string;
            preferHost?: boolean;
          }) => {
            const onH2 = input.hostId === "h2" && input.preferHost === true;
            return {
              place: onH2
                ? { hostId: "h2", path: "/srv/Website" }
                : { hostId: "h1", path: "/work/Website" },
              effective: {
                model: {
                  providerId: "codex",
                  model: onH2 ? "remote-model" : "home-model",
                  reasoningLevel: null,
                  serviceTier: null,
                  origin,
                },
                permissionMode: null,
                environment: null,
                machine: { hostId: "h1", origin: { scope: "project", folderId: null } },
                agent: null,
              },
            };
          },
        },
      },
    );
    const trigger = (await waitFor(() => {
      const btn = view.getByRole("button", {
        name: "Project section",
      }) as HTMLButtonElement;
      expect(btn.disabled).toBe(false);
      return btn;
    })) as HTMLButtonElement;
    fireEvent.pointerDown(trigger, {
      button: 0,
      ctrlKey: false,
      pointerType: "mouse",
    });
    const copyB = await view.findByRole("menuitem", { name: /Website.*h2/ });
    fireEvent.click(copyB);
    await waitFor(() =>
      expect(view.inspection.composer.selections).toHaveLength(1),
    );
    expect(
      view.inspection.rpcCalls.find((c) => c.method === "execution_launch_read")
        ?.input,
    ).toEqual({
      projectId: "p1",
      folderId: "f1",
      hostId: "h2",
      preferHost: true,
    });
    expect(view.inspection.composer.selections[0]).toEqual({
      providerId: "codex",
      model: "remote-model",
      environment: {
        type: "provider",
        environmentProviderId: SECTION_ENVIRONMENT_ID,
        machine: { type: "existing", hostId: "h2" },
        inputs: { folderId: "f1" },
      },
    });
    expect(currentPick(composerKey)).toEqual({
      composerKey,
      projectId: "p1",
      hostId: "h2",
      folderId: "f1",
    });
    expect(trigger.title).toBe("/srv/Website");
    fireEvent.pointerDown(trigger, {
      button: 0,
      ctrlKey: false,
      pointerType: "mouse",
    });
    const reopenedH1 = await view.findByRole("menuitem", {
      name: /Website.*h1/,
    });
    const reopenedH2 = await view.findByRole("menuitem", {
      name: /Website.*h2/,
    });
    expect(reopenedH1.textContent).not.toContain("✓");
    expect(reopenedH2.textContent).toContain("✓");
    view.lifecycle.unmount();
  });
});
