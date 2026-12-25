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
import { ComposePopup, draftKey, popupErrorText, popupHostId } from "./popup";
import { PopupModelBanner, readDraftModel } from "./draft-model";
import { usePopupDestinationReporter } from "./destination-context";
import { USER_ERROR_MARK } from "../../../user-error-parse";
import { registerErrorCatalog } from "../../../error-text";
import { errorCatalog } from "../../../errors/catalog";
import { registerI18nFetcher } from "../../../src/shared/ui/i18n-transport";
import { currentPick, rememberPick } from "../../../section-tree";
let props: Record<string, unknown>;
const editor = {
  key: "test-popup-composer",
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
const defaultRpcImplementation = async (method: string) =>
  method === "execution_launch_read"
    ? { place: { hostId: "h", path: "/a" }, effective: {} }
    : { id: "new" };
const rpc = {
  call: vi.fn(defaultRpcImplementation),
};
const spawn = vi.fn();
let send: (r: unknown) => Promise<void>;
let modelBannerMounted = true;
let reportDestination:
  | ((destination: {
      projectId: string;
      folderId: string | null;
      hostId?: string;
    }) => void)
  | null;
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
    const DestinationProbe = () => {
      reportDestination = usePopupDestinationReporter();
      return null;
    };
    return (
      <span>
        {p.draftKey}
        {modelBannerMounted ? <PopupModelBanner /> : null}
        <DestinationProbe />
      </span>
    );
  },
  experimental_Icon: () => null,
}));
afterEach(() => {
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
  rememberPick(null);
  reportDestination = null;
  modelBannerMounted = true;
  vi.clearAllMocks();
  rpc.call.mockImplementation(defaultRpcImplementation);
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
    await expect(
      send({ projectId: "p", environment: props.defaultEnvironment }),
    ).rejects.toThrow("Couldn't create the chat. Try again.");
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
    defaultProjectId: "p",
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
    await expect(send({ projectId: "p" })).rejects.toThrow(
      "Couldn't create the chat. Try again.",
    );
  });
  expect(readDraftModel(key)).toEqual(expected);
  editor.selection = { ...initial, projectId: "other" };
  reopened.rerender(popup());
  expect(readDraftModel(key)).toEqual({
    defaultProjectId: "other",
    defaultProviderId: "codex",
    defaultModel: "one",
    defaultReasoningLevel: "auto",
    defaultServiceTier: "default",
  });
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

it("clears the remembered section when the draft is erased", async () => {
  const key = draftKey(target);
  rememberPick({
    composerKey: editor.key,
    projectId: "p",
    hostId: "h",
    folderId: "f-picked",
  });
  editor.isEmpty = false;
  const popup = () => (
    <ComposePopup target={target} folders={[]} close={vi.fn()} />
  );
  const view = render(popup());
  await screen.findByText(key);
  editor.isEmpty = true;
  view.rerender(popup());
  expect(readDraftModel(key)).toEqual({});
  expect(currentPick(editor.key)).toBeNull();
});

it("clears the remembered section after a successful submission", async () => {
  const key = draftKey(target);
  rememberPick({
    composerKey: editor.key,
    projectId: "p",
    hostId: "h",
    folderId: "f-picked",
  });
  editor.isEmpty = false;
  render(<ComposePopup target={target} folders={[]} close={vi.fn()} />);
  await screen.findByText(key);
  await act(async () => send({ projectId: "p" }));
  expect(readDraftModel(key)).toEqual({});
  expect(currentPick(editor.key)).toBeNull();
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

it("uses the tree machine only for group targets", () => {
  const folder = {
    id: "f-device",
    projectId: "p",
    name: "Section",
    path: "/a/section",
    parentId: null,
    hostId: "home",
  };
  expect(popupHostId(folder, false, "tree-machine")).toBe("home");
  expect(popupHostId(folder, true, "tree-machine")).toBe("home");
  expect(popupHostId({ ...folder, kind: "group" }, false, "tree-machine")).toBe(
    "tree-machine",
  );
  expect(popupHostId({ ...folder, kind: "group" }, false)).toBe("home");
});

const sectionEnvironment = (folderId: string, hostId: string) =>
  ({
    type: "provider",
    environmentProviderId: "section",
    machine: { type: "existing", hostId },
    inputs: { folderId },
  }) as const;

const sectionTarget = {
  projectId: "p",
  folder: {
    id: "f-old",
    projectId: "p",
    name: "Old section",
    path: "/a/old",
    parentId: null,
    hostId: "h",
  },
};

it("submits the section currently picked in the dialog", async () => {
  render(
    <ComposePopup
      target={sectionTarget}
      folders={[
        sectionTarget.folder,
        {
          id: "f-new",
          projectId: "p",
          name: "New section",
          path: "/a/new",
          parentId: null,
          hostId: "h2",
        },
      ]}
      close={vi.fn()}
    />,
  );
  await screen.findByText("project-folders:f-old");
  rpc.call.mockClear();
  await act(async () =>
    send({
      projectId: "p",
      environment: sectionEnvironment("f-new", "h2"),
    }),
  );
  expect(rpc.call).toHaveBeenCalledWith(
    "spawn",
    expect.objectContaining({
      projectId: "p",
      folderId: "f-new",
      hostId: "h2",
    }),
  );
});

it("uses the project root when a worktree-pinned section is changed to it", async () => {
  rpc.call.mockImplementationOnce(async () => ({
    place: { hostId: "h", path: "/a/old" },
    effective: { environment: { value: "worktree" } },
  }));
  render(
    <ComposePopup
      target={sectionTarget}
      folders={[sectionTarget.folder]}
      close={vi.fn()}
    />,
  );
  await screen.findByText("project-folders:f-old");
  rpc.call.mockClear();
  await act(async () =>
    reportDestination?.({ projectId: "p", hostId: "h", folderId: null }),
  );
  await act(async () =>
    send({
      projectId: "p",
      environment: {
        type: "provider",
        environmentProviderId: "project-checkout",
        machine: { type: "existing", hostId: "h" },
        inputs: { path: "/a" },
      },
    }),
  );
  expect(rpc.call).toHaveBeenCalledWith(
    "spawn",
    expect.objectContaining({
      projectId: "p",
      folderId: null,
    }),
  );
});

it("uses the project root after a restored branch when the dialog chooses it", async () => {
  const key = draftKey(sectionTarget);
  localStorage.setItem(
    key + ":model:v1",
    JSON.stringify({
      projectId: "p",
      destination: { folderId: null, hostId: "h" },
      environment: {
        type: "provider",
        machine: { type: "existing", hostId: "h" },
        environmentProviderId: "project-checkout",
        inputs: { branch: { kind: "existing", name: "feature/search" } },
      },
    }),
  );
  render(
    <ComposePopup
      target={sectionTarget}
      folders={[sectionTarget.folder]}
      close={vi.fn()}
    />,
  );
  await screen.findByText(key);
  rpc.call.mockClear();
  await act(async () =>
    send({
      projectId: "p",
      environment: {
        type: "provider",
        environmentProviderId: "project-checkout",
        machine: { type: "existing", hostId: "h" },
        inputs: { path: "/a" },
      },
    }),
  );
  expect(rpc.call).toHaveBeenCalledWith(
    "spawn",
    expect.objectContaining({ projectId: "p", folderId: null }),
  );
});

it("keeps the section when only a branch is restored", async () => {
  const initial = editor.selection;
  const key = draftKey(sectionTarget);
  const popup = () => (
    <ComposePopup
      target={sectionTarget}
      folders={[sectionTarget.folder]}
      close={vi.fn()}
    />
  );
  try {
    const view = render(popup());
    await screen.findByText(key);
    editor.selection = { ...initial, environment: branchChoices[0] };
    view.rerender(popup());
    view.unmount();
    expect(readDraftModel(key)).not.toHaveProperty("destination");
    render(popup());
    await screen.findByText(key);
    rpc.call.mockClear();
    await act(async () =>
      send({ projectId: "p", environment: branchChoices[0] }),
    );
    expect(rpc.call).toHaveBeenCalledWith(
      "spawn",
      expect.objectContaining({ projectId: "p", folderId: "f-old" }),
    );
  } finally {
    editor.selection = initial;
  }
});

it("restores the chosen project root separately from its branch", async () => {
  const initial = editor.selection;
  const key = draftKey(sectionTarget);
  const popup = () => (
    <ComposePopup
      target={sectionTarget}
      folders={[sectionTarget.folder]}
      close={vi.fn()}
    />
  );
  try {
    const view = render(popup());
    await screen.findByText(key);
    await act(async () =>
      reportDestination?.({ projectId: "p", hostId: "h", folderId: null }),
    );
    editor.selection = { ...initial, environment: branchChoices[0] };
    view.rerender(popup());
    view.unmount();
    expect(readDraftModel(key)).toMatchObject({
      destination: { folderId: null, hostId: "h" },
    });
    render(popup());
    await screen.findByText(key);
    rpc.call.mockClear();
    await act(async () =>
      send({ projectId: "p", environment: branchChoices[0] }),
    );
    expect(rpc.call).toHaveBeenCalledWith(
      "spawn",
      expect.objectContaining({ projectId: "p", folderId: null }),
    );
  } finally {
    editor.selection = initial;
  }
});

it("restores a chosen project root with the root launch settings", async () => {
  const key = draftKey(sectionTarget);
  const popup = () => (
    <ComposePopup
      target={sectionTarget}
      folders={[sectionTarget.folder]}
      close={vi.fn()}
    />
  );
  const view = render(popup());
  await screen.findByText(key);
  const initialSelection = editor.selection;
  try {
    await act(async () =>
      reportDestination?.({ projectId: "p", hostId: "h", folderId: null }),
    );
    // BB applies the seeded environment to the composer, so the selection
    // the observer serializes carries the machine with it.
    editor.selection = {
      ...initialSelection,
      projectId: "p",
      environment: props.defaultEnvironment as never,
    };
    view.rerender(popup());
    view.unmount();
  } finally {
    editor.selection = initialSelection;
  }
  expect(readDraftModel(key)).toMatchObject({
    destination: { projectId: "p", hostId: "h", folderId: null },
  });
  rpc.call.mockClear();
  render(popup());
  await screen.findByText(key);
  expect(rpc.call).toHaveBeenCalledWith(
    "execution_launch_read",
    expect.objectContaining({ projectId: "p", folderId: null, hostId: "h" }),
  );
  expect(props.defaultEnvironment).toMatchObject({
    environmentProviderId: "project-checkout",
    inputs: { path: "/a" },
  });
  rpc.call.mockClear();
  await act(async () =>
    send({ projectId: "p", environment: props.defaultEnvironment }),
  );
  expect(rpc.call).toHaveBeenCalledWith(
    "spawn",
    expect.objectContaining({
      projectId: "p",
      folderId: null,
      request: expect.objectContaining({
        environment: expect.objectContaining({
          environmentProviderId: "project-checkout",
        }),
      }),
    }),
  );
});

it("restores a chosen section with that section's launch settings", async () => {
  const key = draftKey(sectionTarget);
  const newSection = {
    id: "f-new",
    projectId: "p",
    name: "New section",
    path: "/a/new",
    parentId: null,
    hostId: "h2",
  };
  rpc.call.mockImplementation(
    async (
      method: string,
      input?: {
        folderId?: string | null;
      },
    ) => {
      if (method !== "execution_launch_read") return { id: "new" };
      return input?.folderId === "f-new"
        ? { place: { hostId: "h2", path: "/a/new" }, effective: {} }
        : { place: { hostId: "h", path: "/a/old" }, effective: {} };
    },
  );
  const popup = () => (
    <ComposePopup
      target={sectionTarget}
      folders={[sectionTarget.folder, newSection]}
      close={vi.fn()}
    />
  );
  const view = render(popup());
  await screen.findByText(key);
  const initialSelection = editor.selection;
  try {
    await act(async () =>
      reportDestination?.({ projectId: "p", hostId: "h2", folderId: "f-new" }),
    );
    // BB applies the action's environment to the composer, so the selection
    // the observer serializes carries the picked machine with it.
    editor.selection = {
      ...initialSelection,
      projectId: "p",
      environment: {
        type: "provider",
        environmentProviderId: "section",
        machine: { type: "existing", hostId: "h2" },
        inputs: { folderId: "f-new" },
      },
    };
    view.rerender(popup());
    view.unmount();
  } finally {
    editor.selection = initialSelection;
  }
  rpc.call.mockClear();
  render(popup());
  await screen.findByText(key);
  expect(rpc.call).toHaveBeenCalledWith(
    "execution_launch_read",
    expect.objectContaining({
      projectId: "p",
      folderId: "f-new",
      hostId: "h2",
    }),
  );
  expect(props.defaultEnvironment).toMatchObject({
    environmentProviderId: "section",
    machine: { type: "existing", hostId: "h2" },
    inputs: { folderId: "f-new" },
  });
  rpc.call.mockClear();
  await act(async () =>
    send({ projectId: "p", environment: props.defaultEnvironment }),
  );
  expect(rpc.call).toHaveBeenCalledWith(
    "spawn",
    expect.objectContaining({
      projectId: "p",
      folderId: "f-new",
      hostId: "h2",
      request: expect.objectContaining({
        environment: expect.objectContaining({
          inputs: { folderId: "f-new" },
        }),
      }),
    }),
  );
});

it("restores a picked section branch on the picked machine", async () => {
  const initial = editor.selection;
  const key = draftKey(sectionTarget);
  const newSection = {
    id: "f-new",
    projectId: "p",
    name: "New section",
    path: "/a/new",
    parentId: null,
    hostId: "h2",
  };
  const branchEnvironment = {
    type: "host",
    hostId: "h2",
    workspace: {
      type: "managed-worktree",
      baseBranch: { kind: "named", name: "release" },
    },
  } as const;
  rpc.call.mockImplementation(
    async (
      method: string,
      input?: {
        folderId?: string | null;
      },
    ) => {
      if (method !== "execution_launch_read") return { id: "new" };
      return input?.folderId === "f-new"
        ? {
            place: { hostId: "h2", path: "/a/new" },
            effective: { environment: { value: "worktree" } },
          }
        : { place: { hostId: "h", path: "/a/old" }, effective: {} };
    },
  );
  const popup = () => (
    <ComposePopup
      target={sectionTarget}
      folders={[sectionTarget.folder, newSection]}
      close={vi.fn()}
    />
  );
  try {
    const view = render(popup());
    await screen.findByText(key);
    await act(async () =>
      reportDestination?.({ projectId: "p", hostId: "h2", folderId: "f-new" }),
    );
    editor.selection = { ...initial, environment: branchEnvironment };
    view.rerender(popup());
    view.unmount();
    rpc.call.mockClear();
    render(popup());
    await screen.findByText(key);
    expect(props.defaultEnvironment).toEqual(branchEnvironment);
    rpc.call.mockClear();
    await act(async () =>
      send({ projectId: "p", environment: branchEnvironment }),
    );
    expect(rpc.call).toHaveBeenCalledWith(
      "spawn",
      expect.objectContaining({
        projectId: "p",
        folderId: "f-new",
        hostId: "h2",
      }),
    );
  } finally {
    editor.selection = initial;
  }
});

it("submits a picked section even when its launch settings use a worktree", async () => {
  render(
    <ComposePopup
      target={sectionTarget}
      folders={[sectionTarget.folder]}
      close={vi.fn()}
    />,
  );
  await screen.findByText("project-folders:f-old");
  rpc.call.mockClear();
  await act(async () =>
    reportDestination?.({
      projectId: "p",
      hostId: "h2",
      folderId: "f-new",
    }),
  );
  await act(async () =>
    send({
      projectId: "p",
      environment: {
        type: "host",
        hostId: "h2",
        workspace: {
          type: "managed-worktree",
          baseBranch: { kind: "default" },
        },
      },
    }),
  );
  expect(rpc.call).toHaveBeenCalledWith(
    "spawn",
    expect.objectContaining({
      projectId: "p",
      folderId: "f-new",
      hostId: "h2",
    }),
  );
});

it("submits a picked section with a worktree provider environment", async () => {
  render(
    <ComposePopup
      target={sectionTarget}
      folders={[sectionTarget.folder]}
      close={vi.fn()}
    />,
  );
  await screen.findByText("project-folders:f-old");
  rpc.call.mockClear();
  await act(async () =>
    reportDestination?.({
      projectId: "p",
      hostId: "h2",
      folderId: "f-new",
    }),
  );
  await act(async () =>
    send({
      projectId: "p",
      environment: {
        type: "provider",
        environmentProviderId: "git-worktree",
        machine: { type: "existing", hostId: "h2" },
        inputs: {
          branch: { kind: "named", name: "origin/develop" },
          folders: [],
        },
      },
    }),
  );
  expect(rpc.call).toHaveBeenCalledWith(
    "spawn",
    expect.objectContaining({
      projectId: "p",
      folderId: "f-new",
      hostId: "h2",
    }),
  );
});

it("keeps an unchanged group as the filing target", async () => {
  const anchor = {
    id: "f-anchor",
    projectId: "p",
    name: "Anchor",
    path: "/a/anchor",
    parentId: null,
    hostId: "h",
  };
  const group = {
    id: "g",
    projectId: "p",
    name: "Group",
    path: "@group/g",
    parentId: "f-anchor",
    hostId: "h",
    kind: "group" as const,
  };
  render(
    <ComposePopup
      target={{ projectId: "p", folder: group }}
      folders={[group, anchor]}
      close={vi.fn()}
    />,
  );
  await screen.findByText("project-folders:g");
  rpc.call.mockClear();
  await act(async () =>
    send({
      projectId: "p",
      environment: sectionEnvironment("f-anchor", "h"),
    }),
  );
  expect(rpc.call).toHaveBeenCalledWith(
    "spawn",
    expect.objectContaining({
      projectId: "p",
      folderId: "g",
      request: expect.objectContaining({
        environment: expect.objectContaining({
          inputs: { folderId: "f-anchor" },
        }),
      }),
    }),
  );
});

it("uses the launch target rather than a restored branch for a group", async () => {
  const initial = editor.selection;
  const anchor = {
    id: "f-anchor",
    projectId: "p",
    name: "Anchor",
    path: "/a/anchor",
    parentId: null,
    hostId: "h",
  };
  const group = {
    id: "g",
    projectId: "p",
    name: "Group",
    path: "@group/g",
    parentId: "f-anchor",
    hostId: "h",
    kind: "group" as const,
  };
  const popup = () => (
    <ComposePopup
      target={{ projectId: "p", folder: group }}
      folders={[group, anchor]}
      close={vi.fn()}
    />
  );
  try {
    const view = render(popup());
    await screen.findByText("project-folders:g");
    editor.selection = { ...initial, environment: branchChoices[0] };
    view.rerender(popup());
    view.unmount();
    render(popup());
    await screen.findByText("project-folders:g");
    expect(props.defaultEnvironment).toMatchObject({
      inputs: { branch: { kind: "existing", name: "feature/search" } },
    });
    rpc.call.mockClear();
    await act(async () =>
      send({
        projectId: "p",
        environment: {
          type: "provider",
          environmentProviderId: "project-checkout",
          machine: { type: "existing", hostId: "h" },
          inputs: { path: "/a" },
        },
      }),
    );
    expect(rpc.call).toHaveBeenCalledWith(
      "spawn",
      expect.objectContaining({ projectId: "p", folderId: "g" }),
    );
  } finally {
    editor.selection = initial;
  }
});

it("restores a project root chosen from a group separately from its branch", async () => {
  const initial = editor.selection;
  const anchor = {
    id: "f-anchor",
    projectId: "p",
    name: "Anchor",
    path: "/a/anchor",
    parentId: null,
    hostId: "h",
  };
  const group = {
    id: "g",
    projectId: "p",
    name: "Group",
    path: "@group/g",
    parentId: "f-anchor",
    hostId: "h",
    kind: "group" as const,
  };
  const popup = () => (
    <ComposePopup
      target={{ projectId: "p", folder: group }}
      folders={[group, anchor]}
      close={vi.fn()}
    />
  );
  try {
    const view = render(popup());
    await screen.findByText("project-folders:g");
    await act(async () =>
      reportDestination?.({ projectId: "p", hostId: "h", folderId: null }),
    );
    editor.selection = { ...initial, environment: branchChoices[0] };
    view.rerender(popup());
    view.unmount();
    expect(readDraftModel("project-folders:g")).toMatchObject({
      destination: { folderId: null, hostId: "h" },
    });
    render(popup());
    await screen.findByText("project-folders:g");
    rpc.call.mockClear();
    await act(async () =>
      send({ projectId: "p", environment: branchChoices[0] }),
    );
    expect(rpc.call).toHaveBeenCalledWith(
      "spawn",
      expect.objectContaining({ projectId: "p", folderId: null }),
    );
  } finally {
    editor.selection = initial;
  }
});

it("saves the machine that will submit with a moved destination", async () => {
  const initial = editor.selection;
  const key = draftKey(target);
  const environment = {
    ...branchChoices[0],
    machine: { type: "existing", hostId: "h2" },
  } as const;
  rpc.call.mockImplementation(
    async (method: string, input?: { hostId?: string }) =>
      method === "execution_launch_read"
        ? {
            place: { hostId: input?.hostId ?? "h", path: "/a" },
            effective: {},
          }
        : { id: "new" },
  );
  const popup = () => (
    <ComposePopup target={target} folders={[]} close={vi.fn()} />
  );
  try {
    const view = render(popup());
    await screen.findByText(key);
    await act(async () =>
      reportDestination?.({ projectId: "p", hostId: "h", folderId: null }),
    );
    editor.selection = { ...initial, environment };
    view.rerender(popup());
    expect(readDraftModel(key)).toMatchObject({
      destination: { folderId: null, hostId: "h2" },
      defaultEnvironment: environment,
    });
    view.unmount();
    rpc.call.mockClear();
    render(popup());
    await screen.findByText(key);
    expect(rpc.call).toHaveBeenCalledWith(
      "execution_launch_read",
      expect.objectContaining({ folderId: null, hostId: "h2" }),
    );
    expect(props.defaultEnvironment).toEqual(environment);
  } finally {
    editor.selection = initial;
    rpc.call.mockImplementation(defaultRpcImplementation);
  }
});

it("restores a branch saved for the machine the launch settings chose", async () => {
  const initial = editor.selection;
  const key = draftKey(target);
  const environment = {
    ...branchChoices[0],
    machine: { type: "existing", hostId: "h2" },
  } as const;
  const launch = async (method: string) =>
    method === "execution_launch_read"
      ? { place: { hostId: "h2", path: "/b" }, effective: {} }
      : { id: "new" };
  rpc.call.mockImplementation(launch);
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
    render(popup());
    await screen.findByText(key);
    expect(props).toMatchObject({
      defaultPermissionMode: "accept-edits",
      defaultEnvironment: environment,
    });
  } finally {
    editor.selection = initial;
    rpc.call.mockImplementation(async (method: string) =>
      method === "execution_launch_read"
        ? { place: { hostId: "h", path: "/a" }, effective: {} }
        : { id: "new" },
    );
  }
});

it("restores a manually chosen machine and its branch without an explicit destination", async () => {
  const initial = editor.selection;
  const key = draftKey(target);
  const environment = {
    ...branchChoices[0],
    machine: { type: "existing", hostId: "h2" },
  } as const;
  // The server honors an explicitly chosen host over the pinned one: asking
  // for h2 with preferHost reads h2's place and defaults.
  rpc.call.mockImplementation(
    async (
      method: string,
      input?: { hostId?: string; preferHost?: boolean },
    ) => {
      if (method === "execution_launch_read") {
        if (input?.hostId === "h2" && input?.preferHost === true)
          return { place: { hostId: "h2", path: "/b" }, effective: {} };
        return { place: { hostId: "h", path: "/a" }, effective: {} };
      }
      return { id: "new" };
    },
  );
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
    rpc.call.mockClear();
    render(popup());
    await screen.findByText(key);
    expect(rpc.call).toHaveBeenCalledWith(
      "execution_launch_read",
      expect.objectContaining({ hostId: "h2", preferHost: true }),
    );
    expect(props).toMatchObject({
      defaultPermissionMode: "accept-edits",
      defaultEnvironment: environment,
    });
  } finally {
    editor.selection = initial;
    rpc.call.mockImplementation(defaultRpcImplementation);
  }
});

it("still opens the draft when the foreign machine read fails", async () => {
  const key = draftKey(target);
  rpc.call.mockImplementation(async (method: string) => {
    if (method === "execution_launch_read")
      throw new Error("srv_section_or_project_missing: gone");
    return { id: "new" };
  });
  localStorage.setItem(
    key + ":model:v1",
    JSON.stringify({ projectId: "other", hostId: "h2" }),
  );
  render(<ComposePopup target={target} folders={[]} close={vi.fn()} />);
  expect(await screen.findByText(key)).toBeTruthy();
  expect(props).toBeTruthy();
});

it("restores a machine chosen for a foreign project without a picked place", async () => {
  const key = draftKey(target);
  // The foreign project really has a copy on h2, so the launch read resolves
  // there when the draft asks for it.
  rpc.call.mockImplementation(
    async (
      method: string,
      input?: { projectId?: string; hostId?: string; preferHost?: boolean },
    ) => {
      if (method !== "execution_launch_read") return { id: "new" };
      return input?.preferHost && input.hostId === "h2"
        ? { place: { hostId: "h2", path: "/srv/other" }, effective: {} }
        : { place: { hostId: "h", path: "/a" }, effective: {} };
    },
  );
  localStorage.setItem(
    key + ":model:v1",
    JSON.stringify({ projectId: "other", hostId: "h2" }),
  );
  render(<ComposePopup target={target} folders={[]} close={vi.fn()} />);
  await screen.findByText(key);
  expect(rpc.call).toHaveBeenCalledWith(
    "execution_launch_read",
    expect.objectContaining({
      projectId: "other",
      folderId: null,
      hostId: "h2",
      preferHost: true,
    }),
  );
  expect(props.defaultEnvironment).toMatchObject({
    machine: { type: "existing", hostId: "h2" },
  });
});

it("restores the machine of a legacy draft that only stored its branch", async () => {
  const key = draftKey(target);
  // Drafts written before the machine was stored on its own only carry the
  // branch environment: the machine still has to be read back out of it.
  localStorage.setItem(
    key + ":model:v1",
    JSON.stringify({
      projectId: "p",
      environment: {
        ...branchChoices[0],
        machine: { type: "existing", hostId: "h2" },
      },
    }),
  );
  render(<ComposePopup target={target} folders={[]} close={vi.fn()} />);
  await screen.findByText(key);
  expect(rpc.call).toHaveBeenCalledWith(
    "execution_launch_read",
    expect.objectContaining({ hostId: "h2", preferHost: true }),
  );
});

it("restores a switched project together with its execution choices", async () => {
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
      projectId: "other",
      permissionMode: "full",
      environment: branchChoices[0],
    };
    view.rerender(popup());
    view.unmount();
    expect(readDraftModel(key)).toMatchObject({
      defaultProjectId: "other",
      defaultPermissionMode: "full",
      defaultEnvironment: branchChoices[0],
    });
    render(popup());
    await screen.findByText(key);
    expect(props).toMatchObject({
      defaultProjectId: "other",
      defaultPermissionMode: "full",
      defaultEnvironment: branchChoices[0],
    });
  } finally {
    editor.selection = initial;
  }
});

it("restores a switched project's branch on its own machine", async () => {
  const initial = editor.selection;
  const key = draftKey(target);
  const environment = {
    ...branchChoices[0],
    machine: { type: "existing", hostId: "h2" },
  } as const;
  // The foreign project really has a copy on h2, so the launch read resolves
  // there when the draft asks for it.
  rpc.call.mockImplementation(
    async (
      method: string,
      input?: { projectId?: string; hostId?: string; preferHost?: boolean },
    ) => {
      if (method !== "execution_launch_read") return { id: "new" };
      return input?.preferHost && input.hostId === "h2"
        ? { place: { hostId: "h2", path: "/srv/other" }, effective: {} }
        : { place: { hostId: "h", path: "/a" }, effective: {} };
    },
  );
  const popup = () => (
    <ComposePopup target={target} folders={[]} close={vi.fn()} />
  );
  try {
    const view = render(popup());
    await screen.findByText(key);
    editor.selection = {
      ...initial,
      projectId: "other",
      permissionMode: "full",
      environment,
    };
    view.rerender(popup());
    view.unmount();
    render(popup());
    await screen.findByText(key);
    expect(props).toMatchObject({
      defaultProjectId: "other",
      defaultPermissionMode: "full",
      defaultEnvironment: environment,
    });
  } finally {
    editor.selection = initial;
  }
});

it("does not carry the original launch environment into a switched project", async () => {
  const initial = editor.selection;
  const key = draftKey(target);
  const popup = () => (
    <ComposePopup target={target} folders={[]} close={vi.fn()} />
  );
  try {
    const view = render(popup());
    await screen.findByText(key);
    editor.selection = { ...initial, projectId: "other" };
    view.rerender(popup());
    view.unmount();
    render(popup());
    await screen.findByText(key);
    expect(props.defaultProjectId).toBe("other");
    expect(props.defaultEnvironment).toBeUndefined();
    rpc.call.mockClear();
    spawn.mockClear();
    await act(async () => send({ projectId: "other" }));
    expect(spawn).toHaveBeenCalledWith(
      expect.objectContaining({ projectId: "other" }),
    );
    expect(rpc.call).not.toHaveBeenCalledWith("spawn", expect.anything());
  } finally {
    editor.selection = initial;
  }
});

it("submits and restores a picked section of another project", async () => {
  const initial = editor.selection;
  const key = draftKey(target);
  const branchEnvironment = {
    type: "host",
    hostId: "h2",
    workspace: {
      type: "managed-worktree",
      baseBranch: { kind: "named", name: "release" },
    },
  } as const;
  rpc.call.mockImplementation(
    async (
      method: string,
      input?: {
        projectId?: string;
        folderId?: string | null;
      },
    ) => {
      if (method !== "execution_launch_read") return { id: "new" };
      return input?.projectId === "other" && input.folderId === "f-other"
        ? {
            place: { hostId: "h2", path: "/b/section" },
            effective: { environment: { value: "worktree" } },
          }
        : { place: { hostId: "h", path: "/a" }, effective: {} };
    },
  );
  const popup = () => (
    <ComposePopup target={target} folders={[]} close={vi.fn()} />
  );
  try {
    const view = render(popup());
    await screen.findByText(key);
    await act(async () =>
      reportDestination?.({
        projectId: "other",
        hostId: "h2",
        folderId: "f-other",
      }),
    );
    editor.selection = {
      ...initial,
      projectId: "other",
      environment: branchEnvironment,
    };
    view.rerender(popup());
    rpc.call.mockClear();
    await act(async () =>
      send({ projectId: "other", environment: branchEnvironment }),
    );
    expect(rpc.call).toHaveBeenCalledWith(
      "spawn",
      expect.objectContaining({
        projectId: "other",
        folderId: "f-other",
        hostId: "h2",
      }),
    );
    expect(spawn).not.toHaveBeenCalled();
    view.unmount();

    localStorage.setItem(
      key + ":model:v1",
      JSON.stringify({
        projectId: "other",
        destination: {
          projectId: "other",
          hostId: "h2",
          folderId: "f-other",
        },
        environment: branchEnvironment,
      }),
    );
    rpc.call.mockClear();
    render(popup());
    await screen.findByText(key);
    expect(rpc.call).toHaveBeenCalledWith(
      "execution_launch_read",
      expect.objectContaining({
        projectId: "other",
        folderId: "f-other",
        hostId: "h2",
      }),
    );
    expect(props).toMatchObject({
      defaultProjectId: "other",
      defaultEnvironment: branchEnvironment,
    });
  } finally {
    editor.selection = initial;
    editor.isEmpty = true;
  }
});

it("saves a project switch when BB remounts the model observer", async () => {
  const initial = editor.selection;
  const key = draftKey(target);
  const popup = () => (
    <ComposePopup target={target} folders={[]} close={vi.fn()} />
  );
  try {
    const view = render(popup());
    await screen.findByText(key);
    editor.selection = { ...initial, projectId: "other" };
    modelBannerMounted = false;
    view.rerender(popup());
    modelBannerMounted = true;
    view.rerender(popup());
    expect(readDraftModel(key)).toMatchObject({ defaultProjectId: "other" });
  } finally {
    editor.selection = initial;
  }
});

it("opens the composer when a saved destination no longer exists", async () => {
  const key = draftKey(target);
  localStorage.setItem(
    key + ":model:v1",
    JSON.stringify({
      projectId: "p",
      destination: { projectId: "p", hostId: "h", folderId: "missing" },
      environment: branchChoices[0],
    }),
  );
  rpc.call.mockImplementation(
    async (method: string, input?: { folderId?: string | null }) => {
      if (method === "execution_launch_read" && input?.folderId === "missing")
        throw new Error(
          "missing section" +
            USER_ERROR_MARK +
            JSON.stringify({
              id: "srv_section_or_project_missing",
              params: {},
            }),
        );
      return defaultRpcImplementation(method);
    },
  );
  const popup = () => (
    <ComposePopup target={target} folders={[]} close={vi.fn()} />
  );
  const view = render(popup());
  await screen.findByText(key);
  expect(rpc.call).toHaveBeenCalledWith(
    "execution_launch_read",
    expect.objectContaining({ folderId: "missing" }),
  );
  expect(props.defaultEnvironment).toEqual(branchChoices[0]);
  // The draft must not silently fall back to the original section: the popup
  // warns and refuses to submit until the user explicitly picks a new place.
  await screen.findByRole("alert");
  rpc.call.mockClear();
  await act(async () => {
    await expect(send({ projectId: "p" })).rejects.toThrow(
      "That section is no longer available here. Choose another.",
    );
  });
  expect(rpc.call).not.toHaveBeenCalledWith("spawn", expect.anything());
  expect(spawn).not.toHaveBeenCalled();
  // Closing without choosing must not lift the block: the destination stays
  // in the draft and the next open warns and blocks again.
  view.unmount();
  render(popup());
  await screen.findByText(key);
  await screen.findByRole("alert");
  await act(async () => {
    await expect(send({ projectId: "p" })).rejects.toThrow();
  });
  expect(rpc.call).not.toHaveBeenCalledWith("spawn", expect.anything());
  expect(spawn).not.toHaveBeenCalled();
  await act(async () => {
    (reportDestination as unknown as (d: unknown, opts: unknown) => void)?.(
      { projectId: "p", hostId: "h", folderId: "root-p" },
      { explicit: true },
    );
  });
  await act(async () => send({ projectId: "p" }));
  expect(rpc.call).toHaveBeenCalledWith(
    "spawn",
    expect.objectContaining({ projectId: "p" }),
  );
});

it("blocks a foreign project's missing destination until an explicit choice", async () => {
  const key = draftKey(target);
  localStorage.setItem(
    key + ":model:v1",
    JSON.stringify({
      projectId: "other",
      destination: { projectId: "other", hostId: "h2", folderId: "missing" },
      environment: branchChoices[0],
    }),
  );
  rpc.call.mockImplementation(
    async (method: string, input?: { folderId?: string | null }) => {
      if (method === "execution_launch_read" && input?.folderId === "missing")
        throw new Error(
          "missing section" +
            USER_ERROR_MARK +
            JSON.stringify({
              id: "srv_section_or_project_missing",
              params: {},
            }),
        );
      return defaultRpcImplementation(method);
    },
  );
  render(<ComposePopup target={target} folders={[]} close={vi.fn()} />);
  await screen.findByText(key);
  await screen.findByRole("alert");
  rpc.call.mockClear();
  spawn.mockClear();
  // The restored draft belongs to another project, but its missing place
  // must still block the submission: direct sdk.threads.spawn is no excuse.
  await act(async () => {
    await expect(send({ projectId: "other" })).rejects.toThrow();
  });
  expect(rpc.call).not.toHaveBeenCalledWith("spawn", expect.anything());
  expect(spawn).not.toHaveBeenCalled();
  await act(async () => {
    (reportDestination as unknown as (d: unknown, opts: unknown) => void)?.(
      { projectId: "other", hostId: "h2", folderId: "f-new" },
      { explicit: true },
    );
  });
  await act(async () => send({ projectId: "other" }));
  expect(rpc.call).toHaveBeenCalledWith(
    "spawn",
    expect.objectContaining({ projectId: "other", folderId: "f-new" }),
  );
});

it("keeps the missing-destination block when the choice belongs to another project", async () => {
  const key = draftKey(target);
  localStorage.setItem(
    key + ":model:v1",
    JSON.stringify({
      projectId: "p",
      destination: { projectId: "p", hostId: "h", folderId: "missing" },
    }),
  );
  rpc.call.mockImplementation(
    async (method: string, input?: { folderId?: string | null }) => {
      if (method === "execution_launch_read" && input?.folderId === "missing")
        throw new Error(
          "missing section" +
            USER_ERROR_MARK +
            JSON.stringify({
              id: "srv_section_or_project_missing",
              params: {},
            }),
        );
      return defaultRpcImplementation(method);
    },
  );
  render(<ComposePopup target={target} folders={[]} close={vi.fn()} />);
  await screen.findByText(key);
  await screen.findByRole("alert");
  // A detour through another project must not lift the block: the user
  // never replaced the missing place of the draft's own project.
  await act(async () => {
    (reportDestination as unknown as (d: unknown, opts: unknown) => void)?.(
      { projectId: "other", hostId: "h2", folderId: "f-other" },
      { explicit: true },
    );
  });
  rpc.call.mockClear();
  spawn.mockClear();
  await act(async () => {
    await expect(send({ projectId: "p" })).rejects.toThrow();
  });
  expect(rpc.call).not.toHaveBeenCalledWith("spawn", expect.anything());
  expect(spawn).not.toHaveBeenCalled();
  await screen.findByRole("alert");
});

it("still opens the draft when a foreign destination read fails otherwise", async () => {
  const key = draftKey(target);
  localStorage.setItem(
    key + ":model:v1",
    JSON.stringify({
      projectId: "other",
      destination: { projectId: "other", hostId: "h2", folderId: "f-other" },
    }),
  );
  rpc.call.mockImplementation(async (method: string) => {
    if (method === "execution_launch_read")
      throw new Error("srv_project_moving: try again later");
    return { id: "new" };
  });
  render(<ComposePopup target={target} folders={[]} close={vi.fn()} />);
  expect(await screen.findByText(key)).toBeTruthy();
  expect(props).toBeTruthy();
});

it("drops the destination host when the environment reuses another one", async () => {
  const key = draftKey(target);
  const popup = () => (
    <ComposePopup target={target} folders={[]} close={vi.fn()} />
  );
  render(popup());
  await screen.findByText(key);
  await act(async () => {
    (reportDestination as unknown as (d: unknown, opts: unknown) => void)?.(
      { projectId: "p", hostId: "h2", folderId: "f1" },
      { explicit: true },
    );
  });
  rpc.call.mockClear();
  await act(async () =>
    send({
      projectId: "p",
      environment: { type: "reuse", environmentId: "env-1" },
    }),
  );
  // The reused environment runs on its own machine, resolved server-side:
  // forwarding the host the destination was picked on can only misroute or
  // reject a valid submission.
  const call = rpc.call.mock.calls.find((c) => c[0] === "spawn");
  expect(call).toBeTruthy();
  const input = (call as unknown as [string, Record<string, unknown>])[1];
  expect(input).not.toHaveProperty("hostId");
});

it("does not persist the stale destination host beside a reuse environment", async () => {
  const initial = editor.selection;
  const key = draftKey(target);
  const popup = () => (
    <ComposePopup target={target} folders={[]} close={vi.fn()} />
  );
  try {
    const view = render(popup());
    await screen.findByText(key);
    await act(async () => {
      (reportDestination as unknown as (d: unknown, opts: unknown) => void)?.(
        { projectId: "p", hostId: "h2", folderId: "f1" },
        { explicit: true },
      );
    });
    editor.selection = {
      ...initial,
      projectId: "p",
      environment: { type: "reuse", environmentId: "env-1" },
    };
    view.rerender(popup());
    view.unmount();
    const raw = localStorage.getItem(key + ":model:v1");
    expect(raw).toBeTruthy();
    const stored = JSON.parse(raw!);
    expect(stored.destination).toBeTruthy();
    expect(stored.destination).not.toHaveProperty("hostId");
  } finally {
    editor.selection = initial;
  }
});

it("hides an allowed error fallback while its catalog is not loaded", async () => {
  registerErrorCatalog(null);
  try {
    const text = await popupErrorText(
      new Error(
        "internal fallback with /secret/path" +
          USER_ERROR_MARK +
          JSON.stringify({
            id: "srv_workspace_mismatch",
            params: { section: "Website" },
          }),
      ),
    );
    expect(text).toBe("Couldn't create the chat. Try again.");
    expect(text).not.toContain("/secret/path");
  } finally {
    registerErrorCatalog(errorCatalog);
  }
});

it("formats the error template in the language it loaded", async () => {
  registerErrorCatalog(null);
  localStorage.setItem("project-folders:language", "en");
  registerI18nFetcher(async ({ lang, kind }) => {
    expect(lang).toBe("en");
    expect(kind).toBe("errors");
    return {
      entries: {
        srv_workspace_mismatch: "Safe English template for {section}",
      },
    };
  });
  try {
    const textPromise = popupErrorText(
      new Error(
        "internal fallback with /secret/path" +
          USER_ERROR_MARK +
          JSON.stringify({
            id: "srv_workspace_mismatch",
            params: { section: "Website" },
          }),
      ),
    );
    localStorage.setItem("project-folders:language", "ru");
    const text = await textPromise;
    expect(text).toBe("Safe English template for Website");
    expect(text).not.toContain("/secret/path");
  } finally {
    registerI18nFetcher(null);
    registerErrorCatalog(errorCatalog);
  }
});

it("hides the fallback of an unknown tagged error", async () => {
  rpc.call.mockRejectedValueOnce(
    new Error(
      "password stored at /secret/log" +
        USER_ERROR_MARK +
        JSON.stringify({ id: "not_a_catalog_error", params: {} }),
    ),
  );
  render(<ComposePopup target={target} folders={[]} close={vi.fn()} />);
  const alert = await screen.findByRole("alert");
  expect(alert.textContent).toBe("Couldn't create the chat. Try again.");
  expect(alert.textContent).not.toContain("password");
  expect(alert.textContent).not.toContain("/secret/log");
});

it("shows a known safe launch error", async () => {
  const text = await popupErrorText(
    new Error(
      "fallback must not be needed" +
        USER_ERROR_MARK +
        JSON.stringify({
          id: "srv_workspace_mismatch",
          params: { section: "Website" },
        }),
    ),
  );
  expect(text).toContain("Website");
  expect(text).not.toContain("fallback must not be needed");
});

it("hides internal launch error details behind a safe message", async () => {
  rpc.call.mockRejectedValueOnce(
    new Error("HTTP 500: database password written to /secret/log"),
  );
  render(<ComposePopup target={target} folders={[]} close={vi.fn()} />);
  const alert = await screen.findByRole("alert");
  expect(alert.textContent).toBe("Couldn't create the chat. Try again.");
  expect(alert.textContent).not.toContain("HTTP 500");
  expect(alert.textContent).not.toContain("password");
  expect(alert.textContent).not.toContain("/secret/log");
});
