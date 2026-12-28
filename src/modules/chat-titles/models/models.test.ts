import { describe, expect, it } from "vitest";
import {
  mayRename,
  newTitleRecord,
  observeTitle,
  recordFailure,
  recordSuccess,
} from "./policy";
import { buildTranscript, cleanTitle } from "./prompt";

const fresh = newTitleRecord("t1");
const MIN = 60_000;

describe("who owns the title", () => {
  it("preserves even the first nonempty title", () => {
    expect(observeTitle(fresh, "Mine").manual).toBe(true);
    expect(observeTitle(fresh, null)).toBe(fresh);
  });
});

describe("retries", () => {
  it("waits 5 and 30 minutes and stops after the third failure", () => {
    let r = recordFailure(fresh, "e", 0);
    expect([mayRename(r, 5 * MIN - 1), mayRename(r, 5 * MIN)]).toEqual([false, true]);
    r = recordFailure(r, "e", 0);
    expect([mayRename(r, 30 * MIN - 1), mayRename(r, 30 * MIN)]).toEqual([false, true]);
    r = recordFailure(r, "e", 0);
    expect(mayRename(r, Number.MAX_SAFE_INTEGER)).toBe(false);
  });
  it("clears the failure on success and offers undo only for a real change", () => {
    const failed = recordFailure(fresh, "e", 0);
    expect(recordSuccess(failed, "New", "Old")).toMatchObject({
      done: true, written: "New", previous: "Old", attempts: 0, lastError: null,
    });
    expect(recordSuccess(failed, "Old", "Old").written).toBeNull();
  });
});

describe("prompt", () => {
  it("keeps the first and the newest messages within the limit", () => {
    const items = ["aaaa", "bbbb", "cccc"].map((preview) => ({ role: "user" as const, preview }));
    const text = buildTranscript(items, 22);
    expect(text).toContain("aaaa");
    expect(text).toContain("cccc");
    expect(text).not.toContain("bbbb");
    expect(text).toContain("1 earlier messages omitted");
  });
  it("cleans the model's answer", () => {
    expect(cleanTitle('\n**Title: "Починить вход."**\nещё')).toBe("Починить вход");
    expect(cleanTitle(" \n")).toBeNull();
    expect([...cleanTitle("я".repeat(200))!]).toHaveLength(80);
  });
});
