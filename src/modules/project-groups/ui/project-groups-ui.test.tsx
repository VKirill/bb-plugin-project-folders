// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const rpcCalls: { method: string; input: unknown }[] = [];

vi.mock("@get-bb/plugin-sdk/app", () => ({
  useRpc: () => ({
    call: async (method: string, input: unknown) => {
      rpcCalls.push({ method, input });
      if (method === "project_group_create") {
        return { id: "pg_new", name: (input as { name: string }).name, sort: 0 };
      }
      if (method === "machines") {
        return { machines: [{ id: "h1", name: "Mac", connected: true }] };
      }
      return { ok: true };
    },
  }),
  useRealtime: () => {},
  experimental_Icon: ({ name }: { name: string }) => <span data-icon={name} />,
  experimental_useRpcQuery: () => ({ data: undefined, error: null }),
  experimental_useThreadActionRegistrations: () => [],
}));

import { AssignProjectGroupDialog } from "./project-group-dialogs";
import { ProjectGroupTree } from "./index";
import { MoveDialog } from "../../../../move-dialog";

afterEach(() => {
  cleanup();
  rpcCalls.length = 0;
});

describe("AssignProjectGroupDialog", () => {
  it("creates a new project group inline and assigns the project", async () => {
    const onSaved = vi.fn();
    const onClose = vi.fn();
    render(
      <AssignProjectGroupDialog
        project={{ id: "p1", name: "Workspace" }}
        groups={[]}
        currentGroupId={null}
        onClose={onClose}
        onSaved={onSaved}
      />,
    );
    const input = screen.getByPlaceholderText(/Work|Работа/i);
    fireEvent.change(input, { target: { value: "Clients" } });
    fireEvent.submit(input.closest("form")!);

    await waitFor(() => {
      expect(rpcCalls).toContainEqual({
        method: "project_group_create",
        input: { name: "Clients" },
      });
      expect(rpcCalls).toContainEqual({
        method: "project_group_assign",
        input: { projectId: "p1", groupId: "pg_new" },
      });
    });
    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("ProjectGroupTree", () => {
  it("renders nested group branches and their projects recursively", () => {
    const parent = { id: "parent", name: "Parent", sort: 0 };
    const child = { id: "child", name: "Child", sort: 1, parentId: "parent" };
    render(
      <ProjectGroupTree
        entries={[
          { group: parent, roots: [{ projectId: "p1" }] },
          { group: child, roots: [{ projectId: "p2" }] },
        ]}
        items={{}}
        showHidden={false}
        isClosed={() => false}
        childrenClassName="pf-children"
        renderHeading={({ group, depth }) => (
          <div>{`${depth}:${group.name}`}</div>
        )}
        renderProject={(root) => <div>{root.projectId}</div>}
      />,
    );

    expect(screen.getByText("0:Parent")).toBeTruthy();
    expect(screen.getByText("1:Child")).toBeTruthy();
    expect(screen.getByText("p1")).toBeTruthy();
    expect(screen.getByText("p2")).toBeTruthy();
  });

  it("keeps an explicitly visible subgroup reachable inside a hidden parent", () => {
    const parent = { id: "parent", name: "Parent", sort: 0 };
    const child = { id: "child", name: "Child", sort: 1, parentId: "parent" };
    render(
      <ProjectGroupTree
        entries={[
          { group: parent, roots: [{ projectId: "p1" }] },
          { group: child, roots: [{ projectId: "p2" }] },
        ]}
        items={{
          "g:parent": { hidden: true },
          "g:child": { hidden: false },
        }}
        showHidden={false}
        isClosed={() => false}
        renderHeading={({ group }) => <div>{group.name}</div>}
        renderProject={(root) => <div>{root.projectId}</div>}
      />,
    );

    expect(screen.queryByText("Parent")).toBeNull();
    expect(screen.getByText("Child")).toBeTruthy();
    expect(screen.getByText("p2")).toBeTruthy();
    expect(screen.queryByText("p1")).toBeNull();
  });
});

describe("MoveDialog clean-move checkbox", () => {
  it("sends leaveSymlink: false only when the symlink option is unchecked", async () => {
    const onMoved = vi.fn();
    const onClose = vi.fn();
    render(
      <MoveDialog
        folder={{
          id: "p1",
          projectId: "p1",
          hostId: "h1",
          parentId: null,
          name: "Demo",
          path: "/work/old",
        }}
        onClose={onClose}
        onMoved={onMoved}
      />,
    );
    const pathInput = screen.getByRole("textbox");
    fireEvent.change(pathInput, { target: { value: "/work/new" } });
    const checkbox = screen.getByRole("checkbox");
    expect((checkbox as HTMLInputElement).checked).toBe(true);
    fireEvent.click(checkbox);
    expect((checkbox as HTMLInputElement).checked).toBe(false);

    fireEvent.submit(pathInput.closest("form")!);
    await waitFor(() => {
      expect(rpcCalls).toContainEqual({
        method: "project_move",
        input: {
          projectId: "p1",
          hostId: "h1",
          destination: "/work/new",
          leaveSymlink: false,
        },
      });
    });
  });
});
