// @vitest-environment jsdom
import {
  cleanup,
  render,
  screen,
  fireEvent,
  act,
} from "@testing-library/react";
import { it, expect, vi, afterEach } from "vitest";
import type { ComposerSelection } from "@get-bb/plugin-sdk/app";
import { ComposePopup, draftKey } from "./popup";
import { PopupModelBanner, readDraftModel } from "./draft-model";
let props: Record<string, unknown>;
const editor = {
  selection: {
    projectId: "p",
    providerId: "codex",
    model: "one",
    reasoningLevel: "auto",
    serviceTier: "default",
  } as ComposerSelection,
  isEmpty: true,
  isSubmitting: false,
};
const rpc = {
  call: vi.fn(async (method: string) =>
    method === "execution_launch_read"
      ? { place: { hostId: "h", path: "/a" }, effective: {} }
      : { id: "new" },
  ),
};
const spawn = vi.fn();
let send: (r: unknown) => Promise<void>;
vi.mock("@get-bb/plugin-sdk/app", () => ({
  useRpc: () => rpc,
  useComposer: () => editor,
  useSdk: () => ({ threads: { spawn } }),
  experimental_NewThreadComposer: (p: {
    draftKey: string;
    onSubmit: typeof send;
  }) => {
    send = p.onSubmit;
    props = p;
    return (
      <span>
        {p.draftKey}
        <PopupModelBanner />
      </span>
    );
  },
  experimental_Icon: () => null,
}));
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.clearAllMocks();
});
const target = {
  projectId: "p",
  folder: {
    id: "root-p",
    projectId: "p",
    name: "Project",
    path: "/a",
    parentId: null,
    hostId: "h",
  },
  root: true,
};
it("keeps existing draft keys and closes without dispatch", async () => {
  const close = vi.fn();
  render(<ComposePopup target={target} folders={[]} close={close} />);
  await screen.findByText("project-folders:root-p");
  expect(draftKey({ projectId: "personal" })).not.toBe(draftKey(target));
  expect(
    screen.queryByText(/Save draft and close|Сохранить черновик и закрыть/),
  ).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  expect(close).toHaveBeenCalledOnce();
  expect(spawn).not.toHaveBeenCalled();
  expect(rpc.call).toHaveBeenCalledOnce();
});
it("keeps the draft after failure and changes project without carrying old scope", async () => {
  const close = vi.fn();
  render(<ComposePopup target={target} folders={[]} close={close} />);
  await screen.findByText("project-folders:root-p");
  rpc.call.mockRejectedValueOnce(new Error("failed"));
  await act(async () => {
    await expect(send({ projectId: "p" })).rejects.toThrow("failed");
  });
  expect(close).not.toHaveBeenCalled();
  expect(rpc.call).toHaveBeenLastCalledWith(
    "spawn",
    expect.objectContaining({ hostId: "h", projectId: "p", folderId: null }),
  );
  const request = {
    projectId: "other",
    pluginSubmission: { pluginId: "drafts", data: { kind: "draft" } },
  };
  await act(() => send(request));
  expect(spawn).toHaveBeenCalledWith(request);
  expect(close).toHaveBeenCalledOnce();
});

it("restores the native picker per draft until successful submission", async () => {
  const key = draftKey(target);
  const popup = () => (
    <ComposePopup target={target} folders={[]} close={vi.fn()} />
  );
  const view = render(popup());
  await screen.findByText(key);
  expect(readDraftModel(key)).toEqual({});
  const initial = editor.selection;
  editor.selection = {
    ...initial,
    model: "two",
    reasoningLevel: "high",
    serviceTier: "fast",
  };
  view.rerender(popup());
  view.unmount();
  const expected = {
    defaultProviderId: "codex",
    defaultModel: "two",
    defaultReasoningLevel: "high",
    defaultServiceTier: "fast",
  };
  expect(readDraftModel(key)).toEqual(expected);
  expect(readDraftModel(draftKey({ projectId: "other" }))).toEqual({});
  editor.isEmpty = false;
  const reopened = render(popup());
  await screen.findByText(key);
  expect(props).toMatchObject(expected);
  rpc.call.mockRejectedValueOnce(new Error("failed"));
  await act(async () => {
    await expect(send({ projectId: "p" })).rejects.toThrow("failed");
  });
  expect(readDraftModel(key)).toEqual(expected);
  editor.selection = { ...initial, projectId: "other" };
  reopened.rerender(popup());
  expect(readDraftModel(key)).toEqual(expected);
  await act(async () => send({ projectId: "other" }));
  expect(readDraftModel(key)).toEqual({});
  editor.selection = initial;
  editor.isEmpty = true;
});

it("clears model settings when the draft is erased and ignores outside editors", async () => {
  const key = draftKey(target);
  editor.isEmpty = false;
  const popup = () => (
    <ComposePopup target={target} folders={[]} close={vi.fn()} />
  );
  const view = render(popup());
  await screen.findByText(key);
  expect(readDraftModel(key)).toMatchObject({ defaultModel: "one" });
  editor.isEmpty = true;
  view.rerender(popup());
  expect(readDraftModel(key)).toEqual({});
  editor.isEmpty = false;
  view.rerender(<PopupModelBanner />);
  expect(readDraftModel(key)).toEqual({});
  editor.isEmpty = true;
});

const machine = { type: "existing", hostId: "h" } as const;
const branchChoices: NonNullable<ComposerSelection["environment"]>[] = [
  {
    type: "provider",
    machine,
    environmentProviderId: "project-checkout",
    inputs: { branch: { kind: "existing", name: "feature/search" } },
  },
  {
    type: "provider",
    machine,
    environmentProviderId: "project-checkout",
    inputs: { branch: { kind: "new", baseBranch: "main" } },
  },
  {
    type: "provider",
    machine,
    environmentProviderId: "git-worktree",
    inputs: {
      branch: { kind: "named", name: "origin/develop" },
      folders: ["docs"],
    },
  },
  {
    type: "host",
    hostId: "h",
    workspace: {
      type: "managed-worktree",
      baseBranch: { kind: "named", name: "release" },
    },
  },
  {
    type: "host",
    hostId: "h",
    workspace: {
      type: "unmanaged",
      path: null,
      branch: { kind: "existing", name: "main" },
    },
  },
];

it.each(branchChoices)(
  "restores branch choice %# with permissions on reopen",
  async (environment) => {
    const initial = editor.selection;
    const key = draftKey(target);
    const popup = () => (
      <ComposePopup target={target} folders={[]} close={vi.fn()} />
    );
    try {
      const view = render(popup());
      await screen.findByText(key);
      editor.selection = {
        ...initial,
        permissionMode: "accept-edits",
        environment,
      };
      view.rerender(popup());
      view.unmount();
      expect(readDraftModel(key, "other")).not.toHaveProperty(
        "defaultEnvironment",
      );
      render(popup());
      await screen.findByText(key);
      expect(props).toMatchObject({
        defaultPermissionMode: "accept-edits",
        defaultEnvironment: environment,
      });
      await act(async () => send({ projectId: "p" }));
      expect(readDraftModel(key)).toEqual({});
    } finally {
      editor.selection = initial;
    }
  },
);

it("restores a permission-only change and drops stale branch data", async () => {
  const initial = editor.selection;
  const key = draftKey(target);
  const popup = () => (
    <ComposePopup target={target} folders={[]} close={vi.fn()} />
  );
  try {
    editor.selection = {
      ...initial,
      permissionMode: "full",
      environment: branchChoices[0],
    };
    const view = render(popup());
    await screen.findByText(key);
    editor.selection = { ...initial, permissionMode: "full" };
    view.rerender(popup());
    expect(readDraftModel(key)).not.toHaveProperty("defaultEnvironment");
    editor.selection = { ...initial, permissionMode: "auto" };
    view.rerender(popup());
    view.unmount();
    render(popup());
    await screen.findByText(key);
    expect(props.defaultPermissionMode).toBe("auto");
    expect(props.defaultEnvironment).toMatchObject({ inputs: { path: "/a" } });
  } finally {
    editor.selection = initial;
  }
});
