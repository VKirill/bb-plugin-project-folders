// @vitest-environment jsdom
import { beforeAll, afterEach, expect, it } from "vitest";
import { act, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { loadPluginApp, renderSlot } from "@get-bb/plugin-sdk/testing/app";
import { installTestMatchMedia, setCompactViewport } from "./test-match-media";

let app: Awaited<ReturnType<typeof loadPluginApp>>;
beforeAll(async () => {
  installTestMatchMedia();
  app = await loadPluginApp(() => import("./app"));
});
afterEach(() => {
  setCompactViewport(false);
  cleanup();
});

const root = {
  id: "p1",
  projectId: "p1",
  hostId: "h1",
  parentId: null,
  path: "/work",
  name: "Project",
};
const section = { ...root, id: "f1", path: "/work/Section", name: "Section" };
const projectPin = {
  model: {
    providerId: "claude-code",
    model: "claude-opus-5",
    reasoningLevel: "high",
    serviceTier: null,
    origin: { scope: "project", folderId: null },
  },
  permissionMode: null,
  environment: null,
  machine: null,
  agent: null,
};
const rpc = {
  list: () => ({
    folders: [section],
    roots: [root],
    bindings: {},
    errors: [],
    machines: [{ id: "h1", name: "Mac Mini", connected: true }],
  }),
  archive_list: () => ({ archives: [] }),
  execution_launch_read: () => ({
    effective: projectPin,
    place: { hostId: "h1", path: "/work/Section" },
  }),
  execution_read: () => ({
    own: {},
    effective: projectPin,
    inherited: projectPin,
    hostId: "h1",
    hosts: [{ id: "h1", name: "Mac Mini" }],
    knownHosts: [{ id: "h1", name: "Mac Mini" }],
    fallback: {
      providerId: "codex",
      model: "gpt-6",
      reasoningLevel: "medium",
      serviceTier: null,
      permissionMode: "auto",
    },
    agents: {
      installed: true,
      supported: true,
      agents: [
        { id: "reviewer", description: "", source: "user", mode: "all" },
      ],
      error: null,
    },
  }),
  execution_save: () => ({ ok: true }),
};

it("starts a section chat with the provider and model pinned above it", async () => {
  const view = renderSlot(
    app.navPanels[0]!,
    { subPath: "chat/p1/f1" },
    { rpc },
  );
  const composer = await waitFor(() =>
    view.getByTestId("bb-new-thread-composer"),
  );
  expect(composer.getAttribute("data-default-provider-id")).toBe("claude-code");
  expect(composer.getAttribute("data-default-model")).toBe("claude-opus-5");
  expect(composer.getAttribute("data-default-reasoning-level")).toBe("high");
  // Nobody pinned these: BB keeps its own behaviour.
  expect(composer.getAttribute("data-default-service-tier")).toBe("");
  expect(composer.getAttribute("data-default-permission-mode")).toBe("");
  expect(JSON.parse(composer.getAttribute("data-default-environment")!)).toEqual(
    {
      type: "provider",
      environmentProviderId: "project-checkout",
      machine: { type: "existing", hostId: "h1" },
      inputs: { path: "/work/Section" },
    },
  );
  view.lifecycle.unmount();
});

it("opens a chat even when the pinned values cannot be read", async () => {
  const view = renderSlot(
    app.navPanels[0]!,
    { subPath: "chat/p1/f1" },
    {
      rpc: {
        ...rpc,
        execution_launch_read: () => {
          throw new Error("server is having a moment");
        },
      },
    },
  );
  const composer = await waitFor(() =>
    view.getByTestId("bb-new-thread-composer"),
  );
  expect(composer.getAttribute("data-default-provider-id")).toBe("");
  view.lifecycle.unmount();
});

it("starts a section chat in a managed worktree when that is pinned", async () => {
  const view = renderSlot(
    app.navPanels[0]!,
    { subPath: "chat/p1/f1" },
    {
      rpc: {
        ...rpc,
        execution_launch_read: () => ({
          ...rpc.execution_launch_read(),
          effective: {
            ...projectPin,
            environment: {
              value: "worktree",
              origin: { scope: "project", folderId: null },
            },
          },
        }),
      },
    },
  );
  const composer = await waitFor(() =>
    view.getByTestId("bb-new-thread-composer"),
  );
  expect(JSON.parse(composer.getAttribute("data-default-environment")!)).toEqual(
    {
      type: "host",
      hostId: "h1",
      workspace: {
        type: "managed-worktree",
        baseBranch: { kind: "default" },
      },
    },
  );
  view.lifecycle.unmount();
});

it("starts a section chat on the pinned machine and that host's folder path", async () => {
  const view = renderSlot(
    app.navPanels[0]!,
    { subPath: "chat/p1/f1" },
    {
      rpc: {
        ...rpc,
        list: () => ({
          folders: [
            {
              ...section,
              paths: [
                { hostId: "h1", path: "/work/Section" },
                { hostId: "h2", path: "/srv/Section" },
              ],
            },
          ],
          roots: [root, { ...root, hostId: "h2", path: "/srv" }],
          bindings: {},
          errors: [],
          machines: [
            { id: "h1", name: "Mac Mini", connected: true },
            { id: "h2", name: "OVH", connected: true },
          ],
        }),
        execution_launch_read: () => ({
          ...rpc.execution_launch_read(),
          place: { hostId: "h2", path: "/srv/Section" },
          effective: {
            ...projectPin,
            machine: {
              hostId: "h2",
              origin: { scope: "project", folderId: null },
            },
          },
        }),
      },
    },
  );
  const composer = await waitFor(() =>
    view.getByTestId("bb-new-thread-composer"),
  );
  expect(JSON.parse(composer.getAttribute("data-default-environment")!)).toEqual(
    {
      type: "provider",
      environmentProviderId: "project-checkout",
      machine: { type: "existing", hostId: "h2" },
      inputs: { path: "/srv/Section" },
    },
  );
  view.lifecycle.unmount();
});

it("starts a section chat in a managed worktree on the pinned machine", async () => {
  const view = renderSlot(
    app.navPanels[0]!,
    { subPath: "chat/p1/f1" },
    {
      rpc: {
        ...rpc,
        list: () => ({
          folders: [
            {
              ...section,
              paths: [
                { hostId: "h1", path: "/work/Section" },
                { hostId: "h2", path: "/srv/Section" },
              ],
            },
          ],
          roots: [root, { ...root, hostId: "h2", path: "/srv" }],
          bindings: {},
          errors: [],
          machines: [
            { id: "h1", name: "Mac Mini", connected: true },
            { id: "h2", name: "OVH", connected: true },
          ],
        }),
        execution_launch_read: () => ({
          ...rpc.execution_launch_read(),
          place: { hostId: "h2", path: "/srv/Section" },
          effective: {
            ...projectPin,
            model: {
              ...projectPin.model,
              model: "remote-model",
              origin: { scope: "machine", folderId: null },
            },
            permissionMode: {
              value: "full",
              origin: { scope: "machine", folderId: null },
            },
            environment: {
              value: "worktree",
              origin: { scope: "machine", folderId: null },
            },
            machine: {
              hostId: "h2",
              origin: { scope: "project", folderId: null },
            },
          },
        }),
      },
    },
  );
  const composer = await waitFor(() =>
    view.getByTestId("bb-new-thread-composer"),
  );
  expect(composer.getAttribute("data-default-model")).toBe("remote-model");
  expect(composer.getAttribute("data-default-permission-mode")).toBe("full");
  expect(JSON.parse(composer.getAttribute("data-default-environment")!)).toEqual(
    {
      type: "host",
      hostId: "h2",
      workspace: {
        type: "managed-worktree",
        baseBranch: { kind: "default" },
      },
    },
  );
  view.lifecycle.unmount();
});

it("starts a section chat on the home host when the pinned machine has no folder", async () => {
  const view = renderSlot(
    app.navPanels[0]!,
    { subPath: "chat/p1/f1" },
    {
      rpc: {
        ...rpc,
        execution_launch_read: () => ({
          ...rpc.execution_launch_read(),
          effective: {
            ...projectPin,
            machine: {
              hostId: "h2",
              origin: { scope: "project", folderId: null },
            },
          },
        }),
      },
    },
  );
  const composer = await waitFor(() =>
    view.getByTestId("bb-new-thread-composer"),
  );
  expect(JSON.parse(composer.getAttribute("data-default-environment")!)).toEqual(
    {
      type: "provider",
      environmentProviderId: "project-checkout",
      machine: { type: "existing", hostId: "h1" },
      inputs: { path: "/work/Section" },
    },
  );
  view.lifecycle.unmount();
});

it("shows a section where its unpinned model comes from", async () => {
  const view = renderSlot(app.navPanels[0]!, { subPath: "" }, { rpc });
  await view.findByText("Project");
  fireEvent.click(view.getByRole("button", { name: "Project", expanded: false }));
  view.getByText("Section").click();
  // The card opens on Rules; provider defaults live on their own tab.
  fireEvent.click(await view.findByRole("tab", { name: "Provider" }));
  await view.findByText("Provider, model and agent");
  expect(view.baseElement.textContent).toContain("from the project");
  const picker = view.getByTestId("bb-provider-model-picker");
  expect(picker.getAttribute("data-disabled")).toBe("true");
  expect(picker.getAttribute("data-routing-id")).toBe("h1");
  view.lifecycle.unmount();
});

it("pins an agent on the section and saves it", async () => {
  const view = renderSlot(app.navPanels[0]!, { subPath: "" }, { rpc });
  await view.findByText("Project");
  fireEvent.click(view.getByRole("button", { name: "Project", expanded: false }));
  view.getByText("Section").click();
  // The card opens on Rules; provider defaults live on their own tab.
  fireEvent.click(await view.findByRole("tab", { name: "Provider" }));
  await view.findByText("Provider, model and agent");
  fireEvent.change(view.getByLabelText("Agent"), {
    target: { value: "reviewer" },
  });
  fireEvent.click(view.getByRole("button", { name: /Save/ }));
  await waitFor(() =>
    expect(
      view.inspection.rpcCalls.some((c) => c.method === "execution_save"),
    ).toBe(true),
  );
  const saved = view.inspection.rpcCalls.find(
    (c) => c.method === "execution_save",
  )!.input as { scope: unknown; value: unknown };
  expect(saved.scope).toEqual({
    kind: "folder",
    projectId: "p1",
    folderId: "f1",
  });
  expect(saved.value).toEqual({ agentMode: "agent", agentId: "reviewer" });
  view.lifecycle.unmount();
});

it("hides as-in-BB on environment and machine when nothing above pins them", async () => {
  const view = renderSlot(app.navPanels[0]!, { subPath: "" }, { rpc });
  await view.findByText("Project");
  fireEvent.click(view.getByRole("button", { name: "Project", expanded: false }));
  view.getByText("Section").click();
  fireEvent.click(await view.findByRole("tab", { name: "Provider" }));
  await view.findByText("Provider, model and agent");
  const envRow = view
    .getByRole("combobox", { name: "Own environment" })
    .closest(".pf-exec-row");
  const machineRow = view
    .getByRole("combobox", { name: "Own machine" })
    .closest(".pf-exec-row");
  expect(envRow?.textContent).not.toContain("as in BB");
  expect(machineRow?.textContent).not.toContain("as in BB");
  expect(envRow?.querySelector(".pf-exec-from")).toBeNull();
  expect(machineRow?.querySelector(".pf-exec-from")).toBeNull();
  expect(
    view
      .getByRole("switch", { name: "Own permission mode" })
      .closest(".pf-exec-row")?.textContent,
  ).toContain("as in BB");
  expect(
    view.getByRole("combobox", { name: "Agent" }).closest(".pf-exec-row")
      ?.textContent,
  ).toContain("as in BB");
  view.lifecycle.unmount();
});

it("pins an isolated worktree on the section and shows the inherited origin when off", async () => {
  const view = renderSlot(
    app.navPanels[0]!,
    { subPath: "" },
    {
      rpc: {
        ...rpc,
        execution_read: () => ({
          ...rpc.execution_read(),
          inherited: {
            ...projectPin,
            environment: {
              value: "worktree",
              origin: { scope: "project", folderId: null },
            },
          },
        }),
      },
    },
  );
  await view.findByText("Project");
  fireEvent.click(view.getByRole("button", { name: "Project", expanded: false }));
  view.getByText("Section").click();
  fireEvent.click(await view.findByRole("tab", { name: "Provider" }));
  await view.findByText("Provider, model and agent");
  expect(
    view.getByRole("switch", { name: "Own environment" }).getAttribute(
      "aria-checked",
    ),
  ).toBe("false");
  const select = view.getByRole("combobox", { name: "Own environment" });
  expect(select.closest(".pf-exec-row")?.textContent).toContain(
    "from the project",
  );
  expect((select as HTMLSelectElement).disabled).toBe(true);
  expect((select as HTMLSelectElement).value).toBe("worktree");
  fireEvent.click(view.getByRole("switch", { name: "Own environment" }));
  expect((select as HTMLSelectElement).disabled).toBe(false);
  fireEvent.change(select, { target: { value: "worktree" } });
  fireEvent.click(view.getByRole("button", { name: /Save/ }));
  await waitFor(() =>
    expect(
      view.inspection.rpcCalls.some((c) => c.method === "execution_save"),
    ).toBe(true),
  );
  const saved = view.inspection.rpcCalls.find(
    (c) => c.method === "execution_save",
  )!.input as { scope: unknown; value: unknown };
  expect(saved.scope).toEqual({
    kind: "folder",
    projectId: "p1",
    folderId: "f1",
  });
  expect(saved.value).toEqual({ environmentMode: "worktree" });
  view.lifecycle.unmount();
});

it("pins a machine on the section and shows the inherited origin when off", async () => {
  const view = renderSlot(
    app.navPanels[0]!,
    { subPath: "" },
    {
      rpc: {
        ...rpc,
        execution_read: () => ({
          ...rpc.execution_read(),
          hosts: [
            { id: "h1", name: "Mac Mini" },
            { id: "h2", name: "OVH" },
          ],
          inherited: {
            ...projectPin,
            machine: {
              hostId: "h2",
              origin: { scope: "project", folderId: null },
            },
          },
        }),
      },
    },
  );
  await view.findByText("Project");
  fireEvent.click(view.getByRole("button", { name: "Project", expanded: false }));
  view.getByText("Section").click();
  fireEvent.click(await view.findByRole("tab", { name: "Provider" }));
  await view.findByText("Provider, model and agent");
  expect(
    view.getByRole("switch", { name: "Own machine" }).getAttribute(
      "aria-checked",
    ),
  ).toBe("false");
  const select = view.getByRole("combobox", { name: "Own machine" });
  expect(select.closest(".pf-exec-row")?.textContent).toContain(
    "from the project",
  );
  expect((select as HTMLSelectElement).disabled).toBe(true);
  expect((select as HTMLSelectElement).value).toBe("h2");
  expect(
    [...(select as HTMLSelectElement).options].map((o) => o.textContent),
  ).toEqual(["Mac Mini", "OVH"]);
  fireEvent.click(view.getByRole("switch", { name: "Own machine" }));
  expect((select as HTMLSelectElement).disabled).toBe(false);
  fireEvent.change(select, { target: { value: "h1" } });
  fireEvent.click(view.getByRole("button", { name: /Save/ }));
  await waitFor(() =>
    expect(
      view.inspection.rpcCalls.some((c) => c.method === "execution_save"),
    ).toBe(true),
  );
  const saved = view.inspection.rpcCalls.find(
    (c) => c.method === "execution_save",
  )!.input as { scope: unknown; value: unknown };
  expect(saved.scope).toEqual({
    kind: "folder",
    projectId: "p1",
    folderId: "f1",
  });
  expect(saved.value).toEqual({ hostId: "h1" });
  view.lifecycle.unmount();
});

it("labels a pin outside the offered list with its BB name", async () => {
  const view = renderSlot(
    app.navPanels[0]!,
    { subPath: "" },
    {
      rpc: {
        ...rpc,
        execution_read: () => ({
          ...rpc.execution_read(),
          own: { hostId: "h2" },
          hosts: [{ id: "h1", name: "Mac Mini" }],
          knownHosts: [
            { id: "h1", name: "Mac Mini" },
            { id: "h2", name: "OVH" },
          ],
        }),
      },
    },
  );
  await view.findByText("Project");
  fireEvent.click(view.getByRole("button", { name: "Project", expanded: false }));
  view.getByText("Section").click();
  fireEvent.click(await view.findByRole("tab", { name: "Provider" }));
  await view.findByText("Provider, model and agent");
  const select = view.getByRole("combobox", { name: "Own machine" });
  expect((select as HTMLSelectElement).value).toBe("h2");
  expect(
    [...(select as HTMLSelectElement).options].map((o) => o.textContent),
  ).toEqual(["Mac Mini", "OVH"]);
  expect(view.baseElement.textContent).not.toContain("h2");
  view.lifecycle.unmount();
});

it("labels an unknown pin as unknown machine", async () => {
  const view = renderSlot(
    app.navPanels[0]!,
    { subPath: "" },
    {
      rpc: {
        ...rpc,
        execution_read: () => ({
          ...rpc.execution_read(),
          own: { hostId: "ghost" },
          hosts: [{ id: "h1", name: "Mac Mini" }],
          knownHosts: [{ id: "h1", name: "Mac Mini" }],
        }),
      },
    },
  );
  await view.findByText("Project");
  fireEvent.click(view.getByRole("button", { name: "Project", expanded: false }));
  view.getByText("Section").click();
  fireEvent.click(await view.findByRole("tab", { name: "Provider" }));
  await view.findByText("Provider, model and agent");
  const select = view.getByRole("combobox", { name: "Own machine" });
  expect((select as HTMLSelectElement).value).toBe("ghost");
  expect(
    [...(select as HTMLSelectElement).options].map((o) => o.textContent),
  ).toEqual(["Mac Mini", "unknown machine"]);
  view.lifecycle.unmount();
});

it("seeds an offered host when the inherited pin is outside the list", async () => {
  const view = renderSlot(
    app.navPanels[0]!,
    { subPath: "" },
    {
      rpc: {
        ...rpc,
        execution_read: () => ({
          ...rpc.execution_read(),
          hosts: [{ id: "h1", name: "Mac Mini" }],
          knownHosts: [
            { id: "h1", name: "Mac Mini" },
            { id: "h2", name: "OVH" },
          ],
          inherited: {
            ...projectPin,
            machine: {
              hostId: "h2",
              origin: { scope: "project", folderId: null },
            },
          },
        }),
      },
    },
  );
  await view.findByText("Project");
  fireEvent.click(view.getByRole("button", { name: "Project", expanded: false }));
  view.getByText("Section").click();
  fireEvent.click(await view.findByRole("tab", { name: "Provider" }));
  await view.findByText("Provider, model and agent");
  const select = view.getByRole("combobox", { name: "Own machine" });
  expect((select as HTMLSelectElement).value).toBe("h2");
  expect(
    [...(select as HTMLSelectElement).options].map((o) => o.textContent),
  ).toEqual(["Mac Mini", "OVH"]);
  fireEvent.click(view.getByRole("switch", { name: "Own machine" }));
  expect((select as HTMLSelectElement).value).toBe("h1");
  fireEvent.click(view.getByRole("button", { name: /Save/ }));
  await waitFor(() =>
    expect(
      view.inspection.rpcCalls.some((c) => c.method === "execution_save"),
    ).toBe(true),
  );
  const saved = view.inspection.rpcCalls.find(
    (c) => c.method === "execution_save",
  )!.input as { value: unknown };
  expect(saved.value).toEqual({ hostId: "h1" });
  view.lifecycle.unmount();
});

it("offers the CLI Agents plugin when agents are not available", async () => {
  const view = renderSlot(
    app.navPanels[0]!,
    { subPath: "" },
    {
      rpc: {
        ...rpc,
        execution_read: () => ({
          ...rpc.execution_read(),
          agents: {
            installed: false,
            supported: false,
            agents: [],
            error: null,
          },
        }),
      },
    },
  );
  await view.findByText("Project");
  fireEvent.click(view.getByRole("button", { name: "Project", expanded: false }));
  view.getByText("Section").click();
  // The card opens on Rules; provider defaults live on their own tab.
  fireEvent.click(await view.findByRole("tab", { name: "Provider" }));
  await view.findByText("Provider, model and agent");
  expect(view.baseElement.textContent).toContain("CLI Agents");
  expect((view.getByLabelText("Agent") as HTMLSelectElement).disabled).toBe(
    true,
  );
  view.lifecycle.unmount();
});

it("never sends a switched-off group as undefined", async () => {
  // `undefined` is not a JSON value: a group turned on without a service tier,
  // or turned off again, used to travel as an explicit undefined and the rpc
  // refused the whole save.
  const view = renderSlot(app.navPanels[0]!, { subPath: "" }, { rpc });
  await view.findByText("Project");
  fireEvent.click(view.getByRole("button", { name: "Project", expanded: false }));
  view.getByText("Section").click();
  // The card opens on Rules; provider defaults live on their own tab.
  fireEvent.click(await view.findByRole("tab", { name: "Provider" }));
  await view.findByText("Provider, model and agent");
  fireEvent.click(view.getByRole("switch", { name: "Own provider and model" }));
  fireEvent.click(view.getByRole("switch", { name: "Own permission mode" }));
  fireEvent.click(view.getByRole("switch", { name: "Own permission mode" }));
  fireEvent.click(view.getByRole("button", { name: /Save/ }));
  await waitFor(() =>
    expect(
      view.inspection.rpcCalls.some((c) => c.method === "execution_save"),
    ).toBe(true),
  );
  const value = (
    view.inspection.rpcCalls.find((c) => c.method === "execution_save")!
      .input as { value: Record<string, unknown> }
  ).value;
  expect(Object.values(value).every((v) => v !== undefined)).toBe(true);
  expect("serviceTier" in value).toBe(false);
  expect("permissionMode" in value).toBe(false);
  // The group that is on still carries what the section inherits.
  expect(value).toMatchObject({
    providerId: "claude-code",
    model: "claude-opus-5",
  });
  view.lifecycle.unmount();
});

it("does not argue with the picker about a service tier it dropped", async () => {
  // The picker resolves its own catalog and reports the result back. If this
  // state answers with the inherited tier again, the two never agree and React
  // stops the panel with "Maximum update depth exceeded".
  const withTier = {
    ...rpc,
    execution_read: () => ({
      ...rpc.execution_read(),
      inherited: {
        ...projectPin,
        model: { ...projectPin.model, serviceTier: "fast" },
      },
    }),
  };
  const view = renderSlot(
    app.navPanels[0]!,
    { subPath: "" },
    { rpc: withTier },
  );
  await view.findByText("Project");
  fireEvent.click(view.getByRole("button", { name: "Project", expanded: false }));
  view.getByText("Section").click();
  // The card opens on Rules; provider defaults live on their own tab.
  fireEvent.click(await view.findByRole("tab", { name: "Provider" }));
  await view.findByText("Provider, model and agent");
  fireEvent.click(view.getByRole("switch", { name: "Own provider and model" }));
  const tier = view.getByLabelText("Service tier") as HTMLSelectElement;
  expect(tier.value).toBe("fast");
  fireEvent.change(tier, { target: { value: "" } });
  fireEvent.click(
    view.getByRole("button", { name: "Apply execution selection" }),
  );
  await waitFor(() =>
    expect(
      (view.getByLabelText("Service tier") as HTMLSelectElement).value,
    ).toBe(""),
  );
  view.lifecycle.unmount();
});

it("warns that BB's remembered provider cannot run and shows the project setting differs", async () => {
  const remembered = {
    providerId: "acp-antigravity",
    model: "gemini-3.8-flash",
    reasoningLevel: "high",
    serviceTier: "default",
    permissionMode: "full",
  };
  const view = renderSlot(
    app.navPanels[0]!,
    { subPath: "" },
    {
      rpc: {
        ...rpc,
        execution_read: (input: { scope: { kind: string } }) => ({
          ...rpc.execution_read(),
          bb:
            input.scope.kind === "project"
              ? {
                  remembered,
                  rememberedAvailable: false,
                  wanted: {
                    ...remembered,
                    providerId: "claude-code",
                    model: "claude-opus-5",
                  },
                  wantedAvailable: true,
                  matches: false,
                }
              : null,
        }),
      },
    },
  );
  (await view.findByText("Project")).click();
  fireEvent.click(await view.findByRole("tab", { name: "Provider" }));
  await view.findByText("Provider, model and agent");
  expect(view.baseElement.textContent).toContain(
    "Remembered in BB: acp-antigravity · gemini-3.8-flash · high · full.",
  );
  expect(view.baseElement.textContent).toContain(
    "chats started without an explicit provider will fail",
  );
  expect(view.queryByRole("button", { name: "Save to BB" })).toBeNull();
  view.lifecycle.unmount();
});

const machineCard = (hostId: string) => ({
  ...rpc.execution_read(),
  own: {
    providerId: "codex",
    model: `model-${hostId}`,
    permissionMode: "full",
  },
  inherited: {
    ...projectPin,
    machine: {
      hostId: "global-host",
      origin: { scope: "global", folderId: null },
    },
  },
  hostId,
  hosts: [],
});

it("routes both machine-card pickers to the selected host, ignoring the global pin", async () => {
  const { ExecutionEditor } = await import("./execution-ui");
  const view = renderSlot(
    { id: "machine", component: ExecutionEditor },
    { scope: { kind: "machine", hostId: "h2" } },
    { rpc: { execution_read: () => machineCard("h2") } },
  );
  for (const id of ["bb-provider-model-picker", "bb-permission-mode-picker"])
    expect((await view.findByTestId(id)).getAttribute("data-routing-id")).toBe(
      "h2",
    );
  view.lifecycle.unmount();
});

it("cannot save another machine's draft when a previous machine read arrives late", async () => {
  const { ExecutionEditor } = await import("./execution-ui");
  const first = Promise.withResolvers<ReturnType<typeof machineCard>>();
  const view = renderSlot(
    { id: "machine", component: ExecutionEditor },
    { scope: { kind: "machine", hostId: "h1" } },
    {
      rpc: {
        execution_read: ({ scope }: { scope: { hostId: string } }) =>
          scope.hostId === "h1" ? first.promise : machineCard(scope.hostId),
        execution_save: rpc.execution_save,
      },
    },
  );
  expect(view.queryByRole("button", { name: "Save" })).toBeNull();
  view.lifecycle.rerender(
    <ExecutionEditor scope={{ kind: "machine", hostId: "h2" }} />,
  );
  await view.findByTestId("bb-provider-model-picker");
  await act(async () => first.resolve(machineCard("h1")));
  fireEvent.click(view.getByRole("button", { name: "Save" }));
  await waitFor(() => {
    expect(
      view.inspection.rpcCalls.find((c) => c.method === "execution_save")
        ?.input,
    ).toEqual({
      scope: { kind: "machine", hostId: "h2" },
      value: { providerId: "codex", model: "model-h2", permissionMode: "full" },
    });
  });
  view.lifecycle.unmount();
});

it("does not reload an old machine or carry its save status to a new card", async () => {
  const { ExecutionEditor } = await import("./execution-ui");
  const pending = Promise.withResolvers<{ ok: boolean }>();
  const view = renderSlot(
    { id: "machine", component: ExecutionEditor },
    { scope: { kind: "machine", hostId: "h1" } },
    {
      rpc: {
        execution_read: ({ scope }: { scope: { hostId: string } }) =>
          machineCard(scope.hostId),
        execution_save: () => pending.promise,
      },
    },
  );
  fireEvent.click(await view.findByRole("button", { name: "Save" }));
  view.lifecycle.rerender(
    <ExecutionEditor scope={{ kind: "machine", hostId: "h2" }} />,
  );
  expect(
    (await view.findByRole<HTMLButtonElement>("button", { name: "Save" }))
      .disabled,
  ).toBe(false);
  await act(async () => pending.resolve({ ok: true }));
  expect(view.queryByRole("button", { name: "Saved" })).toBeNull();
  expect(
    view.inspection.rpcCalls
      .filter((c) => c.method === "execution_read")
      .map((c) => c.input),
  ).toEqual([
    { scope: { kind: "machine", hostId: "h1" } },
    { scope: { kind: "machine", hostId: "h2" } },
  ]);
  view.lifecycle.unmount();
});
