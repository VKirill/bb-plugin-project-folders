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
  sameRemotePath,
  hasReservedComponentRemote,
  withinRemote,
  withinRemoteNormalized,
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

  it("keeps relocation matching byte-exact and scopes normalization to the guard helper", () => {
    // withinRemote is the matcher relocation relies on: a match is a literal
    // prefix, so `destination + p.slice(source.length)` rewrites stay correct.
    expect(withinRemote("C:\\work\\proj\\docs", "C:\\work\\proj")).toBe(true);
    expect(withinRemote("C:\\work\\proj\\docs", "C:\\work\\proj\\")).toBe(true);
    expect(withinRemote("C:\\work\\proj\\", "C:\\work\\proj")).toBe(true);
    expect(withinRemote("C:\\Work\\Proj\\docs", "C:\\work\\proj")).toBe(false);
    expect(withinRemote("C:\\work\\proj\\docs", "c:/work/proj")).toBe(false);
    expect(withinRemote("/work/proj/docs", "/work/proj")).toBe(true);
    expect(withinRemote("/Work/proj/docs", "/work/proj")).toBe(false);
    expect(withinRemote("/work/proj2/docs", "/work/proj")).toBe(false);
    // The purge and policy guards match Windows paths by normalized components.
    expect(
      withinRemoteNormalized("c:/work/proj/docs", "C:\\Work\\Proj"),
    ).toBe(true);
    expect(
      withinRemoteNormalized("C:\\work\\proj\\..\\proj\\docs", "C:\\work\\proj"),
    ).toBe(true);
    expect(withinRemoteNormalized("C:\\work\\proj", "c:\\WORK\\PROJ\\")).toBe(
      true,
    );
    expect(
      withinRemoteNormalized("C:\\WORK\\PROJ2\\docs", "C:\\work\\proj"),
    ).toBe(false);
    expect(withinRemoteNormalized("/work/proj/docs", "/Work/Proj")).toBe(false);
    expect(sameRemotePath("c:/Work/Proj", "C:\\work\\PROJ\\")).toBe(true);
    expect(sameRemotePath("C:\\work\\proj", "C:\\work\\proj2")).toBe(false);
    // A Windows path and a POSIX path are never the same folder.
    expect(sameRemotePath("C:\\work", "/work")).toBe(false);
    expect(withinRemoteNormalized("C:\\work\\proj", "/work")).toBe(false);
    expect(withinRemoteNormalized("/work/proj", "C:\\work")).toBe(false);
    // POSIX stays byte-exact for both matchers: case and spelling matter.
    expect(sameRemotePath("/Work/Proj", "/work/proj")).toBe(false);
    expect(withinRemoteNormalized("/Work/Proj/docs", "/work/proj")).toBe(false);
  });

  it("finds reserved folder names the way each OS matches them", () => {
    expect(hasReservedComponentRemote("/work/.bb/chats")).toBe(true);
    expect(hasReservedComponentRemote("/work/.git/config")).toBe(true);
    expect(hasReservedComponentRemote("/work/x/.Bb/y")).toBe(false);
    expect(hasReservedComponentRemote("/work/.bbbackup/x")).toBe(false);
    expect(hasReservedComponentRemote("C:\\work\\.bb\\chats")).toBe(true);
    expect(hasReservedComponentRemote("C:\\work\\.BB\\chats")).toBe(true);
    expect(hasReservedComponentRemote("c:/work/x/.Git/config")).toBe(true);
    expect(hasReservedComponentRemote("C:\\work\\.bbbackup")).toBe(false);
  });
});

it("matches a Windows folder against another case of its name, with or without a trailing separator", () => {
  expect(withinRemoteNormalized("c:/work/content/DZEN/inner", "C:\\work\\Content\\Dzen")).toBe(true);
  expect(withinRemoteNormalized("c:/work/content/DZEN/inner", "C:\\work\\Content\\Dzen\\")).toBe(true);
  expect(withinRemoteNormalized("C:\\work\\Content\\DZEN\\inner", "C:\\work\\Content\\Dzen")).toBe(true);
});
