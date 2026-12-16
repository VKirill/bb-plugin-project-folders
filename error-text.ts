import type { ErrorId, errorCatalog as ErrorCatalogShape } from "./errors/catalog";
import { language } from "./i18n";
import {
  fillText,
  parseRawUserError,
  type ErrorParams,
} from "./user-error-parse";

type ErrorCatalog = typeof ErrorCatalogShape;

let loadedCatalog: ErrorCatalog | null = null;
let loadingPromise: Promise<ErrorCatalog | null> | null = null;

export function isErrorCatalogLoaded(): boolean {
  return loadedCatalog !== null;
}

export function registerErrorCatalog(catalog: ErrorCatalog | null): void {
  loadedCatalog = catalog;
}

export function ensureErrorCatalogLoaded(): Promise<ErrorCatalog | null> {
  if (loadedCatalog) return Promise.resolve(loadedCatalog);
  if (!loadingPromise) {
    loadingPromise = import("./errors/catalog")
      .then((mod) => {
        loadedCatalog = mod.errorCatalog;
        return loadedCatalog;
      })
      .catch(() => null)
      .finally(() => {
        loadingPromise = null;
      });
  }
  return loadingPromise;
}

const text = (id: ErrorId, params: ErrorParams = {}, fallback?: string) => {
  if (!loadedCatalog) {
    void ensureErrorCatalogLoaded();
    return fallback || id;
  }
  const lang = language();
  const entry = loadedCatalog[id];
  if (!entry) return fallback || id;
  return fillText(entry[lang] || entry.en, params);
};

/** `EACCES: permission denied, mkdir '/a/b'` → `/a/b`. */
const quotedPath = (message: string) =>
  /'([^']+)'/.exec(message)?.[1] ?? /"(\/[^"]+)"/.exec(message)?.[1] ?? "";

const ERRNO: [RegExp, ErrorId][] = [
  [/\b(EACCES|EPERM)\b/, "fs_no_access"],
  [/\bENOENT\b/, "fs_not_found"],
  [/\bEEXIST\b/, "fs_exists"],
  [/\bENOTEMPTY\b/, "fs_not_empty"],
  [/\bENOSPC\b/, "fs_no_space"],
  [/\bEBUSY\b/, "fs_busy"],
  [/\bEROFS\b/, "fs_read_only"],
  [/\bENAMETOOLONG\b/, "fs_name_too_long"],
  [/\bEXDEV\b/, "fs_cross_device"],
];

/** Field names of a schema validation failure, when the message carries them. */
function invalidFields(message: string): string | null {
  const start = message.indexOf("[");
  if (start < 0 || !/"(code|path)"\s*:/.test(message)) return null;
  try {
    const issues = JSON.parse(message.slice(start)) as { path?: unknown[] }[];
    const names = [
      ...new Set(
        issues.map((i) => (i.path ?? []).join(".")).filter(Boolean),
      ),
    ];
    return names.join(", ") || null;
  } catch {
    return null;
  }
}

/**
 * What a person reads when an action fails: the plugin's own message in the
 * chosen language, a plain explanation of a disk, network or BB failure, or
 * the original text without the technical class prefix.
 */
const stripPrefix = (raw: string) =>
  raw.replace(/^(?:[\w$.]*(?:Error|Exception):\s*)+/, "").trim();

export function errorText(error: unknown): string {
  const raw =
    error instanceof Error ? error.message || String(error) : String(error);
  const own = parseRawUserError(raw);
  if (own) {
    const cleanFallback = stripPrefix(own.fallback);
    if (loadedCatalog && Object.hasOwn(loadedCatalog, own.id)) {
      return text(own.id as ErrorId, own.params, cleanFallback);
    }
    if (!loadedCatalog) {
      void ensureErrorCatalogLoaded();
      if (cleanFallback) return cleanFallback;
    }
  }
  const message = stripPrefix(raw);
  if (
    /fetch failed|Failed to fetch|NetworkError|Load failed|ECONNREFUSED|ECONNRESET|ETIMEDOUT|socket hang up|Timed out waiting for/i.test(
      message,
    )
  )
    return text("bb_unreachable", {}, message);
  const symlinkMatch = /\bsymlink\s+'([^']+)'\s*->\s*'([^']+)'/.exec(message);
  if (symlinkMatch)
    return text(
      "file_link_failed",
      {
        destination: symlinkMatch[1],
        source: symlinkMatch[2],
      },
      message,
    );
  for (const [pattern, id] of ERRNO)
    if (pattern.test(message))
      return text(id, { path: quotedPath(message) || "—" }, message);
  const fields = invalidFields(message);
  if (fields) return text("invalid_input", { fields }, message);
  const status = /\bHTTP (\d{3})\b/.exec(message)?.[1];
  if (status === "401" || status === "403")
    return text("bb_forbidden", {}, message);
  if (status === "404") return text("bb_not_found", {}, message);
  if (status?.startsWith("5"))
    return text(
      "bb_server_error",
      {
        detail: message.replace(/^.*?\bHTTP \d{3}:?\s*/, "") || `HTTP ${status}`,
      },
      message,
    );
  return message || text("unknown", { detail: raw }, raw);
}
