import type {
  ErrorId,
  errorCatalog as ErrorCatalogShape,
} from "./errors/catalog";
import { language, type Language } from "./i18n";
import {
  fetchI18nBundle,
  getPluginStoragePrefix,
  hasI18nFetcher,
} from "./src/shared/ui/i18n-transport";
import {
  fillText,
  parseRawUserError,
  type ErrorParams,
} from "./user-error-parse";

type ErrorCatalog = typeof ErrorCatalogShape;

const ERROR_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

let loadedFullCatalog: ErrorCatalog | null = null;
const loadedByLang: Partial<Record<Language, Record<string, string>>> = {};
const staleCachedErrorLangs = new Set<Language>();
const loadingByLang: Partial<
  Record<Language, Promise<Record<string, string> | null>>
> = {};

function errorCacheKey(lang: Language): string {
  return `${getPluginStoragePrefix()}:i18n:errors:v2:${lang}`;
}

function readCachedErrors(
  lang: Language,
): { entries: Record<string, string>; stale: boolean } | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(errorCacheKey(lang));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      savedAt?: unknown;
      entries?: unknown;
    } | null;
    if (
      !parsed ||
      typeof parsed !== "object" ||
      !parsed.entries ||
      typeof parsed.entries !== "object" ||
      Array.isArray(parsed.entries)
    ) {
      return null;
    }
    const clean: Record<string, string> = {};
    let count = 0;
    for (const [k, v] of Object.entries(
      parsed.entries as Record<string, unknown>,
    )) {
      if (typeof v === "string") {
        clean[k] = v;
        count += 1;
      }
    }
    if (count === 0) return null;
    const savedAt = typeof parsed.savedAt === "number" ? parsed.savedAt : 0;
    return { entries: clean, stale: Date.now() - savedAt > ERROR_CACHE_TTL_MS };
  } catch {
    return null;
  }
}

function writeCachedErrors(
  lang: Language,
  entries: Record<string, string>,
): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      errorCacheKey(lang),
      JSON.stringify({ savedAt: Date.now(), entries }),
    );
  } catch {
    // Ignore storage quota / private-mode restrictions.
  }
}

function hydrateErrors(lang: Language): Record<string, string> | null {
  const existing = loadedByLang[lang];
  if (existing) return existing;
  const cached = readCachedErrors(lang);
  if (!cached) return null;
  loadedByLang[lang] = cached.entries;
  if (cached.stale) staleCachedErrorLangs.add(lang);
  return cached.entries;
}

export function isErrorCatalogLoaded(lang: Language = language()): boolean {
  if (loadedFullCatalog !== null) return true;
  return hydrateErrors(lang) !== null;
}

export function registerErrorCatalog(catalog: ErrorCatalog | null): void {
  loadedFullCatalog = catalog;
  if (catalog === null) {
    for (const key of Object.keys(loadedByLang) as Language[]) {
      delete loadedByLang[key];
    }
    staleCachedErrorLangs.clear();
  }
}

export function ensureErrorCatalogLoaded(
  lang: Language = language(),
): Promise<Record<string, string> | null> {
  if (loadedFullCatalog) {
    const slice: Record<string, string> = {};
    for (const [id, entry] of Object.entries(loadedFullCatalog)) {
      slice[id] = entry[lang] || entry.en;
    }
    return Promise.resolve(slice);
  }
  const hydrated = hydrateErrors(lang);
  if (hydrated && !staleCachedErrorLangs.has(lang)) {
    return Promise.resolve(hydrated);
  }
  const pending = loadingByLang[lang];
  if (pending) return pending;
  if (!hasI18nFetcher()) return Promise.resolve(hydrated);
  const promise = fetchI18nBundle(lang, "errors")
    .then((entries) => {
      if (entries && Object.keys(entries).length > 0) {
        loadedByLang[lang] = entries;
        staleCachedErrorLangs.delete(lang);
        writeCachedErrors(lang, entries);
        return entries;
      }
      return hydrated;
    })
    .finally(() => {
      if (loadingByLang[lang] === promise) delete loadingByLang[lang];
    });
  loadingByLang[lang] = promise;
  return promise;
}

function lookupTemplate(id: ErrorId, lang: Language): string | null {
  if (loadedFullCatalog) {
    const entry = loadedFullCatalog[id];
    return entry ? entry[lang] || entry.en : null;
  }
  const slice = hydrateErrors(lang);
  if (slice) {
    if (staleCachedErrorLangs.has(lang)) void ensureErrorCatalogLoaded(lang);
    return Object.hasOwn(slice, id) ? slice[id]! : null;
  }
  return null;
}

const text = (id: ErrorId, params: ErrorParams = {}, fallback?: string) => {
  const lang = language();
  const template = lookupTemplate(id, lang);
  if (!template) {
    void ensureErrorCatalogLoaded(lang);
    return fallback || id;
  }
  return fillText(template, params);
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

/**
 * What a nested popup control may show: the plugin's own templated message,
 * or the generic fallback. Never the raw text — inside the popup an internal
 * path or error class must not leak, and a template that has not loaded yet
 * is no excuse to show it.
 */
export function safeErrorText(error: unknown, fallback: string): string {
  const raw =
    error instanceof Error ? error.message || String(error) : String(error);
  const own = parseRawUserError(raw);
  if (own) {
    const lang = language();
    const template = lookupTemplate(own.id as ErrorId, lang);
    if (template) return fillText(template, own.params);
    void ensureErrorCatalogLoaded(lang);
  }
  return fallback;
}

export function errorText(error: unknown): string {
  const raw =
    error instanceof Error ? error.message || String(error) : String(error);
  const own = parseRawUserError(raw);
  if (own) {
    const cleanFallback = stripPrefix(own.fallback);
    const lang = language();
    const template = lookupTemplate(own.id as ErrorId, lang);
    if (template) {
      return fillText(template, own.params);
    }
    void ensureErrorCatalogLoaded(lang);
    if (cleanFallback) return cleanFallback;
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
