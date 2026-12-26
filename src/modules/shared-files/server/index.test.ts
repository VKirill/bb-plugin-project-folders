import { expect, it, vi } from "vitest";
import { createSharedFilesModule } from "./index";

it("listens for tab changes only once the feature is used, until disposed", async () => {
  const unsubscribe = vi.fn();
  let changed!: (event: { id?: string; changes: readonly string[] }) => void;
  const subscribe = vi.fn((args: { callback: typeof changed }) => {
    changed = args.callback;
    return unsubscribe;
  });
  const row = {
    id: "here",
    projectId: "project",
    environmentId: "env",
    archivedAt: null,
  };
  const publish = vi.fn();
  const get = vi.fn(async () => ({ revision: 1, tabs: [] }));
  const module = createSharedFilesModule(
    {
      threads: {
        get: async () => row,
        list: async () => [row],
        tabs: { get, update: async () => ({ revision: 2, tabs: [] }) },
      },
      subscribe,
    },
    publish,
  );
  expect(subscribe).not.toHaveBeenCalled();
  const input = { projectId: "project", threadId: "here" };
  await module.handlers.project_file_tabs_watch(input);
  await module.handlers.project_file_tabs_pull(input);
  expect(subscribe).toHaveBeenCalledTimes(1);
  get.mockClear();
  changed({ id: "here", changes: ["title-changed"] });
  changed({ id: "never-shared", changes: ["tabs-changed"] });
  expect(get).not.toHaveBeenCalled();
  changed({ id: "here", changes: ["tabs-changed"] });
  expect(get).toHaveBeenCalledTimes(1);
  module.dispose();
  expect(unsubscribe).toHaveBeenCalledTimes(1);
});
