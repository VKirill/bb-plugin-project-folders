// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { userError } from "../../../../user-error";
import { ProjectWorkingFoldersPane } from "./working-folders";

const { rpc } = vi.hoisted(() => ({ rpc: { call: vi.fn() } }));
vi.mock("@get-bb/plugin-sdk/app", async (original) => ({
  ...(await original<object>()),
  useRpc: () => rpc,
}));

const h1 = {
  projectId: "p1",
  hostId: "h1",
  projectPath: "/first",
  hasCopy: true,
  connected: true,
};
const h2 = { ...h1, hostId: "h2", projectPath: "/second" };
const listing = { path: "/first", parent: "/", directories: [] };
const result = (path: string) => ({
  available: true,
  folders: [{ id: path, path, kind: "main" }],
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

afterEach(() => {
  cleanup();
  rpc.call.mockReset();
});

it("does not render a late folder list from the previous device", async () => {
  const first = deferred<ReturnType<typeof result>>();
  rpc.call.mockImplementation((_name, { hostId }) =>
    hostId === "h1" ? first.promise : Promise.resolve(result("/second")),
  );
  const browseOnHost = vi.fn();
  const view = render(
    <ProjectWorkingFoldersPane {...h1} browseOnHost={browseOnHost} />,
  );
  view.rerender(
    <ProjectWorkingFoldersPane {...h2} browseOnHost={browseOnHost} />,
  );
  await screen.findByText("/second");
  await act(async () => {
    first.resolve(result("/first"));
  });
  expect(screen.queryByText("/first")).toBeNull();
  expect(screen.getByText("/second")).toBeTruthy();
});

it("does not open a stale picker for the previous device", async () => {
  const first = deferred<typeof listing>();
  const browseOnHost = vi.fn(() => first.promise);
  rpc.call.mockImplementation((_name, { hostId }) =>
    Promise.resolve(result(hostId === "h1" ? "/first" : "/second")),
  );
  const view = render(
    <ProjectWorkingFoldersPane {...h1} browseOnHost={browseOnHost} />,
  );
  fireEvent.click(await screen.findByRole("button", { name: "Add folder" }));
  view.rerender(
    <ProjectWorkingFoldersPane {...h2} browseOnHost={browseOnHost} />,
  );
  await act(async () => {
    first.resolve(listing);
  });
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.getByText("/second")).toBeTruthy();
});

it("shows a rejected folder inside the picker without closing it", async () => {
  rpc.call
    .mockResolvedValueOnce(result("/first"))
    .mockRejectedValueOnce(userError("srv_working_folder_root"));
  const browseOnHost = vi.fn(async () => listing);
  render(<ProjectWorkingFoldersPane {...h1} browseOnHost={browseOnHost} />);
  fireEvent.click(await screen.findByRole("button", { name: "Add folder" }));
  const dialog = await screen.findByRole("dialog");
  fireEvent.click(
    within(dialog).getByRole("button", { name: "Choose folder" }),
  );
  expect((await within(dialog).findByRole("alert")).textContent).toBe(
    "The project root is already included.",
  );
  expect(rpc.call).toHaveBeenLastCalledWith("project_working_folder_add", {
    projectId: "p1",
    hostId: "h1",
    path: "/first",
  });
});
