import { expect, it } from "vitest";
import { statusForIcon } from "./status-icon";

it("keeps the chat's own status unless a folded branch hides a higher-priority one", () => {
  const waiting = { expanded: false, summary: { attention: "waiting", busy: true, unread: true } } as const;
  const working = { expanded: false, summary: { attention: null, busy: true, unread: true } } as const;
  const unread = { expanded: false, summary: { attention: null, busy: false, unread: true } } as const;

  expect(statusForIcon("inactive")).toBe("inactive");
  expect(statusForIcon("unread", { expanded: false, summary: null })).toBe("unread");
  expect(statusForIcon("unread", { ...waiting, expanded: true })).toBe("unread");
  expect(statusForIcon("unread", waiting)).toBe("waiting");
  expect(statusForIcon("failed", waiting)).toBe("failed");
  expect(statusForIcon("inactive", working)).toBe("working");
  expect(statusForIcon("working", unread)).toBe("working");
  expect(statusForIcon("inactive", unread)).toBe("unread");
});
