// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { FolderBrowser } from "./folder-browser";
const { call, rpc } = vi.hoisted(() => {
  const call = vi.fn().mockResolvedValue({ path: "/work/New" });
  return { call, rpc: { call } };
});
vi.mock("@get-bb/plugin-sdk/app", () => ({
  useRpc: () => rpc,
  useRealtime: vi.fn(),
}));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
it("creates on the chosen host, opens the new folder and requires confirmation before deleting", async () => {
  const refresh = vi.fn();
  const navigate = vi.fn();
  const view = render(
    <FolderBrowser
      hostId="mini"
      path="/work"
      parent="/"
      directories={[{ name: "Child", path: "/work/Child" }]}
      loading={false}
      navigate={navigate}
      refresh={refresh}
      onBusyChange={vi.fn()}
      onBack={vi.fn()}
      onChoose={vi.fn()}
    />,
  );
  expect(view.queryByRole("combobox", { name: "Drive" })).toBeNull();
  fireEvent.click(view.getByRole("button", { name: "New folder" }));
  fireEvent.change(view.getByRole("textbox", { name: "Folder name" }), {
    target: { value: "New" },
  });
  fireEvent.click(view.getByRole("button", { name: "Create" }));
  await waitFor(() => expect(navigate).toHaveBeenCalledWith("/work/New"));
  expect(refresh).not.toHaveBeenCalled();
  expect(call).toHaveBeenCalledWith("folder_edit", {
    hostId: "mini",
    parent: "/work",
    name: "New",
    action: "create",
  });
  fireEvent.click(
    view.getByRole("button", { name: "Delete empty folder: Child" }),
  );
  expect(call).toHaveBeenCalledTimes(1);
  expect(view.queryByRole("button", { name: "Child" })).toBeNull();
  fireEvent.click(view.getByRole("button", { name: "Delete" }));
  await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
  expect(call).toHaveBeenLastCalledWith("folder_edit", {
    hostId: "mini",
    parent: "/work",
    name: "Child",
    action: "delete",
  });
});
it("keeps a drive root absolute and disables drive changes while loading", () => {
  const props = {
    hostId: "desktop",
    path: "d:/",
    parent: null,
    roots: ["C:\\", "D:\\", "C:\\Users", "/"],
    directories: [],
    navigate: vi.fn(),
    refresh: vi.fn(),
    onBusyChange: vi.fn(),
    onBack: vi.fn(),
    onChoose: vi.fn(),
  };
  const view = render(<FolderBrowser {...props} loading />);
  const select = view.getByRole("combobox", { name: "Drive" }) as HTMLSelectElement;
  expect(select.disabled).toBe(true);
  expect(select.value).toBe("D:\\");
  expect(select.options).toHaveLength(2);
  view.rerender(<FolderBrowser {...props} loading={false} />);
  fireEvent.click(view.getByRole("button", { name: "Choose folder" }));
  expect(props.onChoose).toHaveBeenCalledWith("d:/");
});

it.each([
  {
    action: "adopts the exact sibling",
    source: "/src/ Work",
    parent: "/dest",
    directories: [
      { name: "Work", path: "/dest/Work" },
      { name: " Work", path: "/dest/ Work" },
    ],
    expected: { path: "/dest/ Work" },
  },
  {
    action: "adopts the full path returned by the host",
    source: "C:\\src\\Work",
    parent: "D:/dest",
    directories: [{ name: "Work", path: "D:\\dest\\Work" }],
    expected: { path: "D:\\dest\\Work" },
  },
  {
    action: "keeps spaces and literal backslashes in a new POSIX destination",
    source: "/src/ A\\B /",
    parent: "/dest/",
    directories: [],
    expected: { destination: "/dest/ A\\B " },
  },
  {
    action: "joins a Windows basename to the chosen drive root",
    source: "D:\\src\\ Work",
    parent: "D:\\",
    directories: [],
    expected: { destination: "D:\\ Work" },
  },
  {
    action: "falls back to the project name when moving from a Windows drive root",
    source: "C:\\",
    parent: "D:\\dest",
    directories: [],
    expected: { destination: "D:\\dest\\Project" },
  },
])("$action", async ({ source, parent, directories, expected }) => {
  const { MoveDialog } = await import("./move-dialog");
  call.mockResolvedValueOnce({ path: parent, parent: null, directories });
  const view = render(
    <MoveDialog
      folder={
        { projectId: "p", hostId: "h", path: source, name: "Project" } as never
      }
      onClose={vi.fn()}
      onMoved={vi.fn()}
    />,
  );
  const choose = () => view.getByRole("button", { name: "Choose folder" });
  fireEvent.click(choose());
  await view.findByText(parent);
  fireEvent.click(choose());
  const adopt = "path" in expected;
  fireEvent.click(
    view.getByRole("button", { name: adopt ? "Use this folder" : "Move" }),
  );
  await waitFor(() =>
    expect(call).toHaveBeenLastCalledWith(adopt ? "copy_edit" : "project_move", {
      projectId: "p",
      hostId: "h",
      ...expected,
    }),
  );
});

it("lets the section path dialog create folders on the picked device", async () => {
  const { SectionMoveDialog } = await import("./move-dialog");
  call.mockImplementation(async (method: string) =>
    method === "machines"
      ? { machines: [{ id: "mini", name: "Mini", connected: true }] }
      : { path: "/Users/me", parent: "/Users", directories: [] },
  );
  const view = render(
    <SectionMoveDialog
      folder={
        { id: "f", hostId: "linux", path: "/home/u/s", name: "s" } as never
      }
      presetHost="mini"
      onClose={vi.fn()}
      onMoved={vi.fn()}
    />,
  );
  fireEvent.click(view.getByRole("button", { name: "Choose folder" }));
  fireEvent.click(await view.findByRole("button", { name: "New folder" }));
  fireEvent.change(view.getByRole("textbox", { name: "Folder name" }), {
    target: { value: "New" },
  });
  fireEvent.click(view.getByRole("button", { name: "Create" }));
  await waitFor(() =>
    expect(call).toHaveBeenCalledWith("folder_edit", {
      hostId: "mini",
      parent: "/Users/me",
      name: "New",
      action: "create",
    }),
  );
});

it("chooses a folder typed but not confirmed: creates it, or takes the existing one", async () => {
  call.mockResolvedValue({ path: "/work/My Santa" });
  const onChoose = vi.fn();
  const props = {
    hostId: "mini",
    path: "/work",
    parent: "/",
    directories: [{ name: "Child", path: "/work/Child" }],
    loading: false,
    navigate: vi.fn(),
    refresh: vi.fn(),
    onBusyChange: vi.fn(),
    onBack: vi.fn(),
    onChoose,
  };
  const view = render(<FolderBrowser {...props} />);
  fireEvent.click(view.getByRole("button", { name: "Choose folder" }));
  expect(onChoose).toHaveBeenLastCalledWith("/work");
  fireEvent.click(view.getByRole("button", { name: "New folder" }));
  fireEvent.change(view.getByRole("textbox", { name: "Folder name" }), {
    target: { value: "My Santa" },
  });
  fireEvent.click(view.getByRole("button", { name: "Choose folder" }));
  await waitFor(() => expect(onChoose).toHaveBeenLastCalledWith("/work/My Santa"));
  expect(call).toHaveBeenCalledWith("folder_edit", {
    hostId: "mini",
    parent: "/work",
    name: "My Santa",
    action: "create",
  });
  fireEvent.change(view.getByRole("textbox", { name: "Folder name" }), {
    target: { value: "Child" },
  });
  call.mockClear();
  fireEvent.click(view.getByRole("button", { name: "Choose folder" }));
  await waitFor(() => expect(onChoose).toHaveBeenLastCalledWith("/work/Child"));
  expect(call).not.toHaveBeenCalled();
});

it.each([
  {
    title: "keeps relative path with leading space on Windows",
    base: "C:\\work",
    childName: " Work",
    pickedPath: "C:\\work\\ Work",
    buttonName: "Work",
    expectedRelative: " Work",
  },
  {
    title: "keeps 999-char nested path relative so it stays within the 1000-char limit",
    base: "/work",
    childName: "deep-leaf",
    pickedPath: "/work/" + "a/".repeat(495) + "deep-leaf",
    buttonName: "deep-leaf",
    expectedRelative: "a/".repeat(495) + "deep-leaf",
  },
])(
  "FolderDialog $title",
  async ({ base, childName, pickedPath, buttonName, expectedRelative }) => {
    const { FolderDialog } = await import(
      "./src/modules/management/ui/dialogs/folder-dialog"
    );
    call.mockImplementation(async (method: string, input: any) => {
      if (method === "locations")
        return {
          locations: [
            {
              hostId: "win",
              name: "Host",
              path: base,
              available: true,
              reason: null,
            },
          ],
        };
      if (method === "project_browse")
        return {
          path: input.path,
          parent: null,
          roots: base.includes("\\") ? ["C:\\", "D:\\"] : ["/"],
          directories:
            input.path === base
              ? [{ name: childName, path: pickedPath }]
              : [],
        };
      if (method === "archive_matches") return { archives: [] };
      if (method === "create")
        return {
          id: "sec1",
          projectId: "p1",
          hostId: "win",
          parentId: "parent-1",
          name: input.name,
          path: pickedPath,
        };
      return {};
    });
    const view = render(
      <FolderDialog
        modal={{
          action: "create",
          target: { projectId: "p1", folderId: "parent-1" },
          folder: {
            id: "parent-1",
            projectId: "p1",
            hostId: "win",
            parentId: null,
            name: "Area",
            path: base,
          } as never,
        }}
        onClose={vi.fn()}
        onCreated={vi.fn()}
      />,
    );
    const pickBtn = view.getByRole("button", { name: "Choose folder" });
    await waitFor(() =>
      expect((pickBtn as HTMLButtonElement).disabled).toBe(false),
    );
    fireEvent.click(pickBtn);
    fireEvent.click(await view.findByRole("button", { name: buttonName }));
    await view.findByText(pickedPath);
    fireEvent.click(view.getByRole("button", { name: "Choose folder" }));
    fireEvent.click(view.getByRole("button", { name: "Create" }));
    await waitFor(() =>
      expect(call).toHaveBeenCalledWith("create", {
        projectId: "p1",
        folderId: "parent-1",
        hostId: "win",
        name: childName,
        relativePath: expectedRelative,
        allowFresh: false,
      }),
    );
  },
);
