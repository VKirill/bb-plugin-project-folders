// @vitest-environment jsdom
import { cleanup, fireEvent, within } from "@testing-library/react";
import { loadPluginApp, renderSlot } from "@get-bb/plugin-sdk/testing/app";
import { afterEach, expect, it, vi } from "vitest";
import { defaultPrefs, machineKey, type ItemStyles } from "./preferences";
import { installTestMatchMedia } from "./test-match-media";

afterEach(() => {
  cleanup();
  localStorage.clear();
});

it("applies chat sorting and limits saved from the machine dialog with visual cascade off", async () => {
  installTestMatchMedia();
  const app = await loadPluginApp(() => import("./app"));
  const machine = { id: "host", name: "Work machine", connected: true };
  const root = {
    id: "project",
    projectId: "project",
    hostId: machine.id,
    parentId: null,
    name: "Work project",
    path: "/work",
  };
  const now = Date.now();
  const threads = ["Zebra chat", "Alpha chat"].map((title, index) => {
    const id = `thr_${index}`;
    return {
      id,
      projectId: root.projectId,
      title,
      titleFallback: title,
      displayTitle: title,
      href: `/threads/${id}`,
      host: { id: machine.id, name: machine.name },
      providerId: "claude-code",
      status: "idle",
      indicator: "none",
      indicatorLabel: "Idle",
      hasPendingInteraction: false,
      activity: {
        workflows: 0,
        backgroundAgents: 0,
        backgroundCommands: 0,
        planMode: 0,
        goals: 0,
      },
      isPinned: false,
      isArchived: false,
      isUnread: false,
      createdAt: now - index * 1000,
      updatedAt: now - index * 1000,
      latestAttentionAt: now - index * 1000,
    };
  });

  const prefs = {
    ...defaultPrefs,
    view: { ...defaultPrefs.view, groupByMachine: true },
  };
  const itemStyleSave = vi.fn(() => ({ ok: true }));
  const view = renderSlot(
    app.threadLists[0]!,
    { activeThreadId: null, onNavigate() {} },
    {
      sidebarThreads: { threads: threads as never, projects: [] },
      rpc: {
        list: () => ({ folders: [], roots: [root], bindings: {}, errors: [], machines: [machine] }),
        prefs_get: () => ({ prefs, items: {} as ItemStyles, stored: true }),
        item_style_save: itemStyleSave,
      },
    },
  );

  const machineHeading = await view.findByRole("button", { name: machine.name });
  const first = await view.findByText("Zebra chat");
  const second = view.getByText("Alpha chat");
  expect(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

  fireEvent.contextMenu(machineHeading);
  fireEvent.click(await view.findByRole("menuitem", { name: "Appearance" }));
  const dialog = within(await view.findByRole("dialog"));
  const cascade = dialog.getByRole<HTMLInputElement>("checkbox");
  expect(cascade.checked).toBe(false);
  fireEvent.change(dialog.getByLabelText(/Chat sorting/), { target: { value: "title" } });
  fireEvent.change(dialog.getByLabelText(/Chats per section/), { target: { value: "1" } });
  fireEvent.click(dialog.getByRole("button", { name: "Save" }));

  expect(itemStyleSave).toHaveBeenCalledWith({
    key: machineKey(machine.id),
    style: { sort: "title", limit: 1 },
  });
  expect(view.getByText("Alpha chat")).toBeTruthy();
  expect(view.queryByText("Zebra chat")).toBeNull();
  view.lifecycle.unmount();
});
