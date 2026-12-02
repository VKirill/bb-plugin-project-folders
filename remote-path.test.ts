import { describe, expect, it } from "vitest";
import {
  basenameRemote,
  dirnameRemote,
  isAbsoluteRemote,
  isWindowsPath,
  joinRemote,
  normalizeRemote,
  relativeRemote,
  resolveRemote,
  rootOfRemote,
  withinRemote,
} from "./remote-path";

describe("remote-path", () => {
  it("handles POSIX remote paths identically on every server OS", () => {
    expect(isWindowsPath("/work/site")).toBe(false);
    expect(isAbsoluteRemote("/work/site")).toBe(true);
    expect(isAbsoluteRemote("relative/path")).toBe(false);
    expect(resolveRemote("/work", "vk-bot")).toBe("/work/vk-bot");
    expect(joinRemote("/work", ".bb/chats", "t1")).toBe("/work/.bb/chats/t1");
    expect(dirnameRemote("/work")).toBe("/");
    expect(basenameRemote("/work/site")).toBe("site");
    expect(relativeRemote("/work", "/work/a/b")).toBe("a/b");
    expect(normalizeRemote("/work/a/../b")).toBe("/work/b");
    expect(rootOfRemote("/work/a")).toBe("/");
    expect(withinRemote("/work/a", "/work")).toBe(true);
    expect(withinRemote("/work2/a", "/work")).toBe(false);
  });

  it("handles Windows remote paths identically on every server OS", () => {
    expect(isWindowsPath("C:\\work\\site")).toBe(true);
    expect(isWindowsPath("\\\\server\\share\\proj")).toBe(true);
    expect(isAbsoluteRemote("C:\\work\\site")).toBe(true);
    expect(resolveRemote("C:\\work", "vk-bot")).toBe("C:\\work\\vk-bot");
    expect(joinRemote("C:\\work", ".bb/chats", "t1")).toBe("C:\\work\\.bb\\chats\\t1");
    expect(dirnameRemote("C:\\work\\site")).toBe("C:\\work");
    expect(basenameRemote("C:\\work\\site")).toBe("site");
    expect(relativeRemote("C:\\work", "C:\\work\\a\\b")).toBe("a\\b");
    expect(rootOfRemote("C:\\work\\a")).toBe("C:\\");
    expect(withinRemote("C:\\work\\a", "C:\\work")).toBe(true);
    expect(withinRemote("C:\\work2\\a", "C:\\work")).toBe(false);
  });
});
