// @vitest-environment jsdom
import { afterEach, beforeAll, expect, it } from "vitest";
import { cleanup, waitFor } from "@testing-library/react";
import { loadPluginApp, renderSlot } from "@get-bb/plugin-sdk/testing/app";
import { installTestMatchMedia } from "../../../test-match-media";
import { parsePrefs } from "../../../preferences";
import { defaults } from "../../contracts/message-time";

let app: Awaited<ReturnType<typeof loadPluginApp>>;
beforeAll(async () => {
  installTestMatchMedia();
  app = await loadPluginApp(() => import("../../../app"));
});
afterEach(cleanup);

it("formats local calendar dates across a year boundary", async () => {
  const { formatMessageTime } = await import("./metadata");
  const now = new Date(2026, 0, 1, 13, 4, 9);
  expect(formatMessageTime(now, defaults, now)).toBe("13:04");
  expect(
    formatMessageTime(now, { ...defaults, seconds: true, hour24: false }, now),
  ).toBe("1:04:09 PM");
  expect(formatMessageTime(new Date(2025, 11, 31, 0, 5), defaults, now)).toBe(
    "Вчера, 00:05",
  );
  expect(formatMessageTime(new Date(2024, 4, 10, 5, 7), defaults, now)).toMatch(
    /10 мая 2024.*05:07/,
  );
  expect(parsePrefs({}).view.messageTime?.enabled ?? false).toBe(false);
});

it.each(["assistant", "user"] as const)(
  "registers above the %s message using its actual timestamp",
  async (role) => {
    const slot = app.messageMetadata.find((s) => s.id === "message-time")!;
    expect(slot.placement).toBe("above");
    const date = new Date();
    date.setHours(15, 37, 12);
    const message = {
      id: "m",
      threadId: "t",
      turnId: null,
      messageSeq: 1,
      createdAt: date.getTime(),
      role,
      initiator: "user" as const,
    };
    const prefs = parsePrefs({
      view: { messageTime: { ...defaults, enabled: true } },
    });
    const view = renderSlot(
      slot,
      { message },
      { rpc: { prefs_get: () => ({ prefs, stored: true, items: {} }) } },
    );
    await waitFor(() =>
      expect(view.getByText("15:37").getAttribute("datetime")).toBe(
        date.toISOString(),
      ),
    );
    expect(view.getByText("15:37").title).toContain("15:37:12");
    view.lifecycle.unmount();
  },
);

it("uses the selected language for yesterday and the full date", async () => {
  const slot = app.messageMetadata.find((s) => s.id === "message-time")!;
  const date = new Date();
  date.setDate(date.getDate() - 1);
  date.setHours(15, 37, 12);
  const prefs = parsePrefs({
    view: { messageTime: { ...defaults, enabled: true } },
  });
  localStorage.setItem("project-folders:language", "de");
  try {
    const view = renderSlot(
      slot,
      {
        message: {
          id: "m",
          threadId: "t",
          turnId: null,
          messageSeq: 1,
          createdAt: date.getTime(),
          role: "assistant",
        },
      },
      { rpc: { prefs_get: () => ({ prefs, stored: true, items: {} }) } },
    );
    const time = await view.findByText("Gestern, 15:37");
    expect(time.title).toContain(
      new Intl.DateTimeFormat("de", { month: "long" }).format(date),
    );
    view.lifecycle.unmount();
  } finally {
    localStorage.removeItem("project-folders:language");
  }
});
