// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { loadPluginApp, renderSlot } from "@get-bb/plugin-sdk/testing/app";
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import { installTestMatchMedia } from "../../../../test-match-media";
import type { ProjectSettings } from "../contract";

let app: Awaited<ReturnType<typeof loadPluginApp>>;
beforeAll(async () => {
  installTestMatchMedia();
  app = await loadPluginApp(() => import("../../../../app"));
}, 60_000);

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const settings = (id = "p1"): ProjectSettings => ({
  capabilities: { folders: true, defaults: false, environment: false },
  project: {
    id,
    name: id === "p1" ? "Project A" : "Project B",
    gitRemoteUrl: null,
    createdAt: 0,
  },
  sources: [{ id: "s1", hostId: "h1", path: "/work/current", isDefault: true }],
  machines: [
    { id: "h1", name: "Desktop", connected: true },
    { id: "h2", name: "Laptop", connected: true },
  ],
  defaults: null,
  variables: [],
  inheritedVariables: [],
});
const listing = {
  path: "/work/current",
  parent: "/work",
  directories: [{ name: "next", path: "/work/current/next" }],
};
const ok = () => ({ ok: true as const });

function mount(rpc: Record<string, unknown> = {}) {
  return renderSlot(
    app.navPanels[0]!,
    { subPath: "project-settings/p1" },
    {
      rpc: {
        list: () => ({
          folders: [],
          roots: [],
          bindings: {},
          errors: [],
          machines: [],
        }),
        project_working_folders_capability: () => ({ available: false }),
        project_working_folders: () => ({ available: false, folders: [] }),
        project_settings_get: ({ projectId }: { projectId: string }) =>
          settings(projectId),
        project_browse: () => listing,
        copy_edit: ok,
        copy_add: ok,
        copy_remove: ok,
        project_settings_source_add: ok,
        project_settings_source_update: ok,
        project_settings_source_remove: ok,
        ...rpc,
      } as never,
    },
  );
}

it("requires a fresh deletion confirmation after switching projects", async () => {
  const view = mount();
  fireEvent.click(await view.findByRole("button", { name: "Delete project" }));
  await view.findByText("Delete “Project A” and all its chats?");
  const Panel = app.navPanels[0]!.component;
  view.lifecycle.rerender(<Panel subPath="project-settings/p2" />);
  await view.findByRole("heading", { name: "Project B" });
  expect(view.queryByText(/and all its chats/)).toBeNull();
  expect(
    view.queryByRole("radio", { name: "Move files to archive" }),
  ).toBeNull();
  fireEvent.click(view.getByRole("button", { name: "Delete project" }));
  await view.findByText("Delete “Project B” and all its chats?");
  expect(
    view.inspection.rpcCalls.some(({ method }) => method === "project_delete"),
  ).toBe(false);
});

it.each([
  ["Change path", "copy_edit", "h1", "/work/current"],
  ["Set up", "copy_add", "h2", "/work/current"],
  ["Delete", "copy_remove", "h1", undefined],
] as const)(
  "uses the guarded folder workflow for %s",
  async (action, method, hostId, path) => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const write = vi.fn((_input: unknown) => ok());
    const view = mount({ [method]: write });
    fireEvent.click(await view.findByRole("button", { name: action }));
    if (path) {
      await waitFor(() => {
        expect(
          (
            view.getByRole("button", {
              name: "Choose folder",
            }) as HTMLButtonElement
          ).disabled,
        ).toBe(false);
      });
      fireEvent.click(view.getByRole("button", { name: "Choose folder" }));
    }
    await waitFor(() =>
      expect(write.mock.calls[0]?.[0]).toEqual({
        projectId: "p1",
        hostId,
        ...(path ? { path } : {}),
      }),
    );
  },
);

it("does not allow choosing a stale directory while navigation is pending or fails", async () => {
  let reject!: (error: Error) => void;
  const request = new Promise<never>((_, fail) => {
    reject = fail;
  });
  const view = mount({
    project_browse: ({ path }: { path?: string }) =>
      path === "/work/current/next" ? request : listing,
  });
  fireEvent.click(await view.findByRole("button", { name: "Change path" }));
  fireEvent.click(await view.findByRole("button", { name: "next" }));
  const choose = view.getByRole("button", { name: "Choose folder" });
  expect(choose.hasAttribute("disabled")).toBe(true);
  await act(async () => reject(new Error("Cannot list directory")));
  await view.findByRole("alert");
  expect(view.queryByRole("button", { name: "Choose folder" })).toBeNull();
});

it("ignores a browse reply from a picker closed before switching devices", async () => {
  let finishDesktop!: (result: typeof listing) => void;
  const desktop = new Promise<typeof listing>((resolve) => {
    finishDesktop = resolve;
  });
  const view = mount({
    project_browse: ({ hostId }: { hostId: string }) =>
      hostId === "h1" ? desktop : { ...listing, path: "/laptop/work" },
  });
  fireEvent.click(await view.findByRole("button", { name: "Change path" }));
  // The pending picker is still cancellable.
  fireEvent.click(view.getAllByRole("button", { name: "Back" }).at(-1)!);
  fireEvent.click(await view.findByRole("button", { name: "Set up" }));
  await view.findByText("/laptop/work");
  await act(async () => finishDesktop({ ...listing, path: "/late/desktop" }));
  expect(view.queryByText("/late/desktop")).toBeNull();
  expect(view.getByText("/laptop/work")).toBeTruthy();
});

it("keeps variable Add and explicit replacement separate", async () => {
  const write = vi.fn((_input: unknown) => ok());
  const view = mount({
    project_settings_get: () => ({
      ...settings(),
      capabilities: { folders: false, defaults: false, environment: true },
      variables: [{ name: "EXAMPLE", note: "Original note" }],
    }),
    project_settings_variable_set: write,
  });
  const name = await view.findByLabelText("Variable name");
  fireEvent.change(name, { target: { value: "NEW_NAME" } });
  fireEvent.change(view.getByLabelText("Value"), {
    target: { value: "new-value" },
  });
  fireEvent.click(view.getByRole("button", { name: "Add variable" }));
  await waitFor(() =>
    expect(write).toHaveBeenCalledWith(
      expect.objectContaining({ name: "NEW_NAME", operation: "add" }),
    ),
  );
  fireEvent.click(view.getByRole("button", { name: "Edit: EXAMPLE" }));
  expect(
    (view.getByLabelText("Variable name") as HTMLInputElement).disabled,
  ).toBe(true);
  fireEvent.change(view.getByLabelText("Value"), {
    target: { value: "replacement" },
  });
  fireEvent.click(view.getByRole("button", { name: "Replace value" }));
  await waitFor(() =>
    expect(write).toHaveBeenLastCalledWith({
      projectId: "p1",
      name: "EXAMPLE",
      value: "replacement",
      note: "Original note",
      operation: "replace",
    }),
  );
});

it("puts the lower settings inside the same scrolling surface as the header", async () => {
  const css = document.createElement("style");
  css.textContent = readFileSync(
    resolve(import.meta.dirname, "../../../../style.css"),
    "utf8",
  );
  document.head.append(css);
  try {
    const view = mount();
    const header = await view.findByRole("heading", { name: "Project A" });
    const danger = view.getByRole("heading", { name: "Danger zone" });
    const scrollParents = [];
    for (let node = danger.parentElement; node; node = node.parentElement) {
      const style = window.getComputedStyle(node);
      if (
        [style.overflowY, style.overflow].some((value) =>
          /^(auto|scroll)$/u.test(value),
        )
      )
        scrollParents.push(node);
    }
    expect(scrollParents.some((node) => node.contains(header))).toBe(true);
  } finally {
    css.remove();
  }
});
