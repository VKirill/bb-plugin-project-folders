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
