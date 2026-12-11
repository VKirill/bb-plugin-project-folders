// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { threadActionLabel } from "./thread-action-label";

afterEach(() => localStorage.clear());

it("maps bb's own rows by id, including labels that change with state", () => {
  localStorage.setItem("project-folders:language", "ru");
  expect(threadActionLabel("bb--core/split", "Open in split")).toBe(
    "Открыть в разделении",
  );
  expect(threadActionLabel("bb--core/split", "Focus split")).toBe(
    "Переключиться на разделение",
  );
  expect(threadActionLabel("bb--core/pin", "Unpin")).toBe("Открепить");
  expect(threadActionLabel("bb--core/archive", "Unarchive")).toBe("Из архива");
});

it("ignores bb's wording where the id is the whole meaning", () => {
  localStorage.setItem("project-folders:language", "ru");
  expect(threadActionLabel("bb--core/rename", "Rename thread")).toBe(
    "Переименовать",
  );
});

it("leaves third-party rows and unfamiliar labels alone", () => {
  localStorage.setItem("project-folders:language", "ru");
  expect(
    threadActionLabel("push-notifications/notifications", "Notifications"),
  ).toBe("Notifications");
  expect(threadActionLabel("bb--core/archive", "Archive to bin")).toBe(
    "Archive to bin",
  );
  expect(threadActionLabel("bb--core/unknown", "Rename")).toBe("Rename");
});