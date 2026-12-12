import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// The BB marketplace crawler drops PLUGIN_OVERVIEW.md longer than 4000
// characters and keeps the stale legacy overview instead.
describe("PLUGIN_OVERVIEW.md", () => {
  const text = readFileSync(new URL("./PLUGIN_OVERVIEW.md", import.meta.url), "utf8");

  it("fits the marketplace overview limit", () => {
    expect(text.length).toBeLessThanOrEqual(4000);
    // Keep headroom for Windows checkouts where Git expands LF to CRLF.
    expect(text.replace(/\r?\n/g, "\r\n").length).toBeLessThanOrEqual(4000);
  });

  it("does not claim Windows paths are unsupported", () => {
    expect(text).not.toMatch(/Windows paths are not supported/i);
  });
});
