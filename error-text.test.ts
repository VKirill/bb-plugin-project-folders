import { afterEach, beforeAll, describe, expect, it } from "vitest";
import {
  ensureErrorCatalogLoaded,
  errorText,
  registerErrorCatalog,
  safeErrorText,
} from "./error-text";
import { errorCatalog } from "./errors/catalog";
import { getI18nBundle } from "./src/modules/i18n/server/bundle";
import { registerI18nFetcher } from "./src/shared/ui/i18n-transport";
import { userError } from "./user-error";

const setLanguage = (lang: string) =>
  ((globalThis as { localStorage?: unknown }).localStorage = {
    getItem: () => lang,
  });
afterEach(() => {
  delete (globalThis as { localStorage?: unknown }).localStorage;
});

describe("errorText", () => {
  beforeAll(() => {
    registerErrorCatalog(errorCatalog);
  });

  it("shows the plugin's own error in the chosen language with its details", () => {
    const error = userError("device_offline", { device: "MAC Mini" });
    expect(error.message.split("\n")[0]).toBe(
      "The device “MAC Mini” is offline. Turn it on or start BB on it, then try again.",
    );
    const wrapped = new Error(`experimental_PluginRpcCallError: ${error.message}`);
    setLanguage("ru");
    expect(errorText(wrapped)).toBe(
      "Устройство «MAC Mini» сейчас не в сети. Включите его или запустите на нём BB и повторите.",
    );
    setLanguage("de");
    expect(errorText(wrapped)).toContain("„MAC Mini“");
  });

  it("explains disk, network and BB failures in plain words", () => {
    setLanguage("ru");
    expect(
      errorText(new Error("EACCES: permission denied, mkdir '/Volumes/SSD/x'")),
    ).toBe(
      "Нет прав на папку /Volumes/SSD/x. Откройте к ней доступ на устройстве или выберите другую папку.",
    );
    expect(errorText(new TypeError("fetch failed"))).toContain("Нет связи с сервером BB");
    expect(errorText("BbHttpError: HTTP 500: boom")).toContain("(boom)");
    expect(
      errorText(
        new Error('[{"code":"too_small","path":["name"],"message":"Required"}]'),
      ),
    ).toBe("Проверьте поля: name.");
  });

  it("drops the technical class prefix from anything else", () => {
    expect(
      errorText(new Error("experimental_PluginRpcCallError: Some plain text.")),
    ).toBe("Some plain text.");
  });

  it("translates raw symlink ENOENT errors into localized file_link_failed text", () => {
    setLanguage("ru");
    const msg = errorText(
      "ENOENT: no such file or directory, symlink '/Users/u/workspace/clients/a' -> '/Volumes/SSD/Old/a'",
    );
    expect(msg).toContain("не удалось создать ссылку");
    expect(msg).toContain("/Users/u/workspace/clients/a");
    expect(msg).toContain("/Volumes/SSD/Old/a");
    expect(errorText("Timed out waiting for command result")).toContain(
      "Нет связи с сервером BB",
    );
  });

  it("strips technical prefixes and fetches only the active language error slice lazily", async () => {
    registerErrorCatalog(null);
    const fetched: { lang: string; kind: string }[] = [];
    registerI18nFetcher(async (input) => {
      fetched.push(input);
      return getI18nBundle(
        input as { lang: "ru" | "en"; kind: "ui" | "errors" },
      );
    });
    try {
      const error = userError("device_offline", { device: "MAC Mini" });
      const wrapped = new Error(`experimental_PluginRpcCallError: ${error.message}`);
      setLanguage("ru");
      expect(errorText(wrapped)).toBe(
        "The device “MAC Mini” is offline. Turn it on or start BB on it, then try again.",
      );
      await ensureErrorCatalogLoaded("ru");
      expect(fetched).toEqual([{ lang: "ru", kind: "errors" }]);
      expect(errorText(wrapped)).toBe(
        "Устройство «MAC Mini» сейчас не в сети. Включите его или запустите на нём BB и повторите.",
      );
    } finally {
      registerI18nFetcher(null);
      registerErrorCatalog(errorCatalog);
    }
  });
});

describe("safeErrorText", () => {
  beforeAll(() => {
    registerErrorCatalog(errorCatalog);
  });

  it("shows the templated message of the plugin's own tagged errors", () => {
    setLanguage("ru");
    const error = userError("device_offline", { device: "MAC Mini" });
    const wrapped = new Error("experimental_PluginRpcCallError: " + error.message);
    expect(safeErrorText(wrapped, "generic")).toBe(
      "Устройство «MAC Mini» сейчас не в сети. Включите его или запустите на нём BB и повторите.",
    );
  });

  it("never leaks the raw text of unknown or internal errors", () => {
    setLanguage("ru");
    expect(
      safeErrorText(
        new Error("TypeError: Cannot read properties of undefined at /secret/path/index.js:42"),
        "generic",
      ),
    ).toBe("generic");
    expect(
      safeErrorText(new Error("EACCES: permission denied, mkdir '/private/root'"), "generic"),
    ).toBe("generic");
  });

  it("never leaks the raw fallback of a tagged error whose template is not loaded", () => {
    registerErrorCatalog(null);
    try {
      const error = userError("srv_workspace_mismatch", { section: "Website" });
      const wrapped = new Error(
        "experimental_PluginRpcCallError: internal detail /secret/path " + error.message,
      );
      const text = safeErrorText(wrapped, "generic");
      expect(text).toBe("generic");
      expect(text).not.toContain("/secret/path");
    } finally {
      registerErrorCatalog(errorCatalog);
    }
  });
});
