// @vitest-environment jsdom
import { StrictMode } from "react";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NativeDraftBanner } from "./native";

const storage = "project-folders:native-draft:v1";
const settings = {
  providerId: "codex",
  model: "chosen",
  reasoningLevel: "high",
  serviceTier: "fast",
  permissionMode: "accept-edits",
};
let enabled: boolean;
let submitted: () => void;
function editor() {
  return {
    key: "bb.promptbox.contents-draft-3",
    scope: { kind: "new-thread", projectId: "a" },
    selection: {
      projectId: "a",
      ...settings,
      environment: { type: "reuse", environmentId: "private" },
    },
    isEmpty: false,
    isSubmitting: false,
    setSelection: vi.fn(async () => {}),
    onSubmitted: (fn: () => void) => {
      submitted = fn;
      return () => {};
    },
  };
}
let composer: ReturnType<typeof editor>;
vi.mock("@get-bb/plugin-sdk/app", () => ({
  useComposer: () => composer,
  experimental_useRpcQuery: () => ({
    data: {
      prefs: { view: { nativeDraftSettings: enabled, composePopup: false } },
    },
  }),
}));
beforeEach(() => {
  enabled = true;
  composer = editor();
});
afterEach(() => {
  cleanup();
  localStorage.clear();
});

it("restores native settings once without copying project, environment or content", async () => {
  const first = render(<NativeDraftBanner />);
  expect(JSON.parse(localStorage.getItem(storage)!)).toEqual({
    projectId: "a",
    ...settings,
  });
  first.unmount();
  composer.selection = {
    ...composer.selection,
    model: "default",
    permissionMode: "auto",
  };
  let resolve!: () => void;
  composer.setSelection.mockImplementation(
    () => new Promise<void>((r) => (resolve = r)),
  );
  const banner = () => (
    <StrictMode>
      <NativeDraftBanner />
    </StrictMode>
  );
  const next = render(banner());
  expect(composer.setSelection).toHaveBeenCalledExactlyOnceWith(settings);
  composer.selection = { ...composer.selection, model: "intermediate" };
  next.rerender(banner());
  expect(localStorage.getItem(storage)).toContain("chosen");
  composer.selection = { ...composer.selection, ...settings };
  await act(async () => resolve());
  expect(composer.setSelection).toHaveBeenCalledTimes(1);
  composer.selection = { ...composer.selection, reasoningLevel: "medium" };
  next.rerender(banner());
  expect(localStorage.getItem(storage)).toContain("medium");
  act(() => submitted());
  expect(localStorage.getItem(storage)).toBeNull();
});
it("never applies settings from another project or restores into an empty draft", () => {
  localStorage.setItem(
    storage,
    JSON.stringify({ ...settings, permissionMode: "full", projectId: "b" }),
  );
  const view = render(<NativeDraftBanner />);
  expect(composer.setSelection).not.toHaveBeenCalled();
  expect(localStorage.getItem(storage)).not.toContain("full");
  composer.isSubmitting = true;
  composer.isEmpty = true;
  view.rerender(<NativeDraftBanner />);
  expect(localStorage.getItem(storage)).not.toBeNull();
  composer.isSubmitting = false;
  composer.isEmpty = false;
  view.rerender(<NativeDraftBanner />);
  expect(localStorage.getItem(storage)).not.toBeNull();
  composer.isEmpty = true;
  view.rerender(<NativeDraftBanner />);
  expect(localStorage.getItem(storage)).toBeNull();
});
it("ignores plugin editors and the disabled switch", () => {
  enabled = false;
  const view = render(<NativeDraftBanner />);
  expect(localStorage.getItem(storage)).toBeNull();
  enabled = true;
  composer.key = "bb.promptbox.contents-plugin-draft-test-3";
  view.rerender(<NativeDraftBanner />);
  expect(localStorage.getItem(storage)).toBeNull();
  expect(composer.setSelection).not.toHaveBeenCalled();
});
it("keeps the current choice if BB rejects an invalid selection", async () => {
  localStorage.setItem(
    storage,
    JSON.stringify({ ...settings, model: "removed", projectId: "a" }),
  );
  composer.setSelection.mockRejectedValueOnce(new Error("not available"));
  await act(async () => {
    render(<NativeDraftBanner />);
  });
  expect(composer.setSelection).toHaveBeenCalledTimes(1);
  expect(localStorage.getItem(storage)).toContain("chosen");
});
