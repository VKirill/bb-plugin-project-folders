// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { loadPluginApp, renderSlot } from "@get-bb/plugin-sdk/testing/app";
import type {
  PluginSidebarThread,
  PluginThreadListProps,
} from "@get-bb/plugin-sdk/app";
import { folderKey } from "../../../preferences";
import { installTestMatchMedia, setCompactViewport } from "../../../test-match-media";
import { branchStatuses, CollapsedStatus } from "./index";

let app: Awaited<ReturnType<typeof loadPluginApp>>;

beforeAll(async () => {
  installTestMatchMedia();
  app = await loadPluginApp(() => import("../../../app"));
});

afterEach(() => {
  setCompactViewport(false);
  cleanup();
  localStorage.clear();
});

const baseSlotProps = {
  activeThreadId: null,
  onNavigate() {},
} as unknown as PluginThreadListProps;

const baseThread = {
  id: "t1",
  projectId: "p1",
  title: "Example chat",
  titleFallback: null,
  parentThreadId: null,
  sectionId: null,
  originKind: null,
  originPluginId: null,
  providerId: "codex",
  hasPendingInteraction: false,
  activity: {
    workflows: 0,
    backgroundAgents: 0,
    backgroundCommands: 0,
    planMode: 0,
  },
  indicator: "none",
  indicatorLabel: null,
  isUnread: false,
  isPinned: false,
  isArchived: false,
  environment: {
    id: "e1",
    name: null,
    branchName: null,
    path: null,
    isWorktree: null,
    providerId: null,
    workspaceDisplayKind: null,
  },
  host: { id: "h1", name: "Mini", experimental_icon: "Laptop" },
  createdAt: Date.now(),
  updatedAt: Date.now(),
  lastReadAt: Date.now(),
  latestAttentionAt: Date.now(),
} as PluginSidebarThread;

const rootP1 = {
  id: "p1",
  projectId: "p1",
  hostId: "h1",
  parentId: null,
  path: "/work/p1",
  name: "Project",
};

const iconsIn = (el: Element) =>
  Array.from(el.querySelectorAll("[data-status-icon]"), (node) =>
    node.getAttribute("data-status-icon"),
  );

const overflowIn = (el: Element) =>
  el.querySelector("[data-status-overflow]")?.textContent ?? null;

describe("CollapsedStatus overflow and boundaries", () => {
  it("caps visible icons to keep narrow labels readable and folds remaining statuses into a counter", () => {
    const { container, rerender } = render(
      <CollapsedStatus
        statuses={new Set(["waiting", "working", "unread"])}
      />,
    );
    expect(iconsIn(container)).toEqual(["waiting", "working", "unread"]);
    expect(overflowIn(container)).toBeNull();

    rerender(
      <CollapsedStatus
        statuses={
          new Set([
            "queued-failed",
            "waiting",
            "working",
            "unread",
            "queued-waiting",
            "draft",
            "flag",
          ])
        }
      />,
    );
    expect(iconsIn(container)).toEqual(["queued-failed", "waiting"]);
    expect(overflowIn(container)).toBe("+5");
    const group = container.querySelector(".pf-collapsed-status");
    expect(group?.getAttribute("aria-label")).toContain("·");
    expect(group?.getAttribute("aria-label")?.split(" · ")).toHaveLength(7);
    expect(group?.getAttribute("title")).toBe(group?.getAttribute("aria-label"));
  });

  it("removes the draft pencil immediately when the last draft clears without reload", () => {
    const data = {
      folders: [],
      places: {},
      bindings: {},
      projectGroups: [],
      projectGroupMembers: {},
    };
    const withDraft = branchStatuses([baseThread], data, {
      draftIds: new Set([baseThread.id]),
    });
    const { container, rerender } = render(
      <CollapsedStatus statuses={withDraft.project("p1")} />,
    );
    expect(iconsIn(container)).toEqual(["draft"]);

    const withoutDraft = branchStatuses([baseThread], data, {
      draftIds: new Set(),
    });
    rerender(<CollapsedStatus statuses={withoutDraft.project("p1")} />);
    expect(container.querySelector(".pf-collapsed-status")).toBeNull();
    expect(iconsIn(container)).toEqual([]);
  });

  it("excludes rootless projects rendered outside a group from the group's collapsed status rollup", async () => {
    const rootlessThread: PluginSidebarThread = {
      ...baseThread,
      id: "t-rootless",
      projectId: "p-rootless",
      indicator: "unread-error",
      hasPendingInteraction: false,
      environment: null,
    };
    const groupedThread: PluginSidebarThread = {
      ...baseThread,
      id: "t-grouped",
      projectId: "p1",
      indicator: "none",
      isUnread: false,
    };
    const view = renderSlot(
      app.threadLists[0]!,
      baseSlotProps,
      {
        sidebarThreads: {
          threads: [groupedThread, rootlessThread],
          projects: [
            {
              id: "p-rootless",
              name: "Rootless",
              isPersonal: false,
              href: "/projects/p-rootless",
              settingsHref: "/projects/p-rootless/settings",
            },
          ],
        },
        rpc: {
          list: () => ({
            folders: [],
            roots: [rootP1],
            bindings: {},
            errors: [],
            projectGroups: [
              { id: "g-outer", name: "Outer", sort: 0, parentId: null },
              { id: "g-inner", name: "Inner", sort: 0, parentId: "g-outer" },
            ],
            projectGroupMembers: {
              p1: "g-inner",
              "p-rootless": "g-inner",
            },
          }),
        },
      },
    );

    const rootlessButton = (await view.findByText("Rootless")).closest("button")!;
    fireEvent.click(rootlessButton);
    await waitFor(() => expect(iconsIn(rootlessButton)).toEqual(["failed"]));

    const innerButton = (await view.findByText("Inner")).closest("button")!;
    fireEvent.click(innerButton);
    await waitFor(() => expect(innerButton.getAttribute("aria-expanded")).toBe("false"));
    expect(iconsIn(innerButton)).toEqual([]);

    const outerButton = (await view.findByText("Outer")).closest("button")!;
    fireEvent.click(outerButton);
    await waitFor(() => expect(outerButton.getAttribute("aria-expanded")).toBe("false"));
    expect(iconsIn(outerButton)).toEqual([]);

    view.lifecycle.unmount();
  });

  it("scopes collapsed status icons per machine for a project spanning two devices", async () => {
    const macRoot = { ...rootP1, id: "p1-h1", hostId: "h1" };
    const ovhRoot = { ...rootP1, id: "p1-h2", hostId: "h2", path: "/srv/p1" };
    const macThread: PluginSidebarThread = {
      ...baseThread,
      id: "t-mac",
      projectId: "p1",
      hasPendingInteraction: true,
      host: { id: "h1", name: "Mac", experimental_icon: "Laptop" },
      environment: null,
    };
    const ovhThread: PluginSidebarThread = {
      ...baseThread,
      id: "t-ovh",
      projectId: "p1",
      indicator: "unread-error",
      host: { id: "h2", name: "OVH", experimental_icon: "Server" },
      environment: null,
    };
    const view = renderSlot(
      app.threadLists[0]!,
      baseSlotProps,
      {
        sidebarThreads: { threads: [macThread, ovhThread], projects: [] },
        rpc: {
          prefs_get: () => ({
            prefs: { view: { groupByMachine: true, sidebarMode: "tree" } },
            items: {},
            stored: true,
          }),
          list: () => ({
            folders: [],
            roots: [macRoot, ovhRoot],
            machines: [
              { id: "h1", name: "Mac", connected: true },
              { id: "h2", name: "OVH", connected: true },
            ],
            bindings: {},
            errors: [],
          }),
        },
      },
    );

    const macButton = (await view.findByText("Mac")).closest("button")!;
    const ovhButton = (await view.findByText("OVH")).closest("button")!;
    fireEvent.click(macButton);
    fireEvent.click(ovhButton);

    await waitFor(() => expect(iconsIn(macButton)).toEqual(["waiting"]));
    await waitFor(() => expect(iconsIn(ovhButton)).toEqual(["failed"]));

    view.lifecycle.unmount();
  });

  it("excludes hidden sections from collapsed project statuses unless Show hidden is enabled", async () => {
    const hiddenFolder = {
      ...rootP1,
      id: "f-hidden",
      parentId: null,
      path: "/work/p1/Hidden",
      name: "Hidden",
    };
    const hiddenThread: PluginSidebarThread = {
      ...baseThread,
      id: "t-hidden",
      projectId: "p1",
      indicator: "unread-error",
      environment: { ...baseThread.environment!, id: "e-hidden" },
    };
    const renderWithShowHidden = (showHidden: boolean) =>
      renderSlot(
        app.threadLists[0]!,
        baseSlotProps,
        {
          sidebarThreads: { threads: [hiddenThread], projects: [] },
          rpc: {
            prefs_get: () => ({
              prefs: { view: { showHidden } },
              items: { [folderKey("f-hidden")]: { hidden: true } },
              stored: true,
            }),
            list: () => ({
              folders: [hiddenFolder],
              roots: [rootP1],
              bindings: { "e-hidden": "f-hidden" },
              errors: [],
            }),
          },
        },
      );

    const hiddenOff = renderWithShowHidden(false);
    const projectBtnOff = (await hiddenOff.findByText("Project")).closest("button")!;
    fireEvent.click(projectBtnOff);
    await waitFor(() => expect(iconsIn(projectBtnOff)).toEqual([]));
    hiddenOff.lifecycle.unmount();
    localStorage.clear();

    const hiddenOn = renderWithShowHidden(true);
    const projectBtnOn = (await hiddenOn.findByText("Project")).closest("button")!;
    fireEvent.click(projectBtnOn);
    await waitFor(() => expect(iconsIn(projectBtnOn)).toEqual(["failed"]));
    hiddenOn.lifecycle.unmount();
  });
});
