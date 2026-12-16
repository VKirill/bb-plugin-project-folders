import { useSyncExternalStore } from "react";
import { bootTranslations } from "./i18n-boot";
import {
  fetchI18nBundle,
  getPluginStoragePrefix,
  hasI18nFetcher,
  onI18nFetcherReady,
  useBindI18nTransport,
} from "./src/shared/ui/i18n-transport";
import type { english } from "./translations";

export type TranslationKey = keyof typeof english;
export type Dictionary = Record<TranslationKey, string>;

export const languages = {
  en: "English",
  ru: "Русский",
  es: "Español",
  fr: "Français",
  de: "Deutsch",
  pt: "Português",
  zh: "简体中文",
  ja: "日本語",
  ko: "한국어",
  hi: "हिन्दी",
  ar: "العربية",
};
export type Language = keyof typeof languages;
export type NonRussianLanguage = Exclude<Language, "ru">;

const UI_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

const loadedCatalogs: Partial<Record<NonRussianLanguage, Dictionary>> = {};
const staleCachedLangs = new Set<NonRussianLanguage>();
const inFlightLoads: Partial<
  Record<NonRussianLanguage, Promise<Dictionary | null>>
> = {};
let catalogRevision = 0;

function uiCacheKey(lang: NonRussianLanguage): string {
  return `${getPluginStoragePrefix()}:i18n:ui:v1:${lang}`;
}

function languageStorageKey(): string {
  return `${getPluginStoragePrefix()}:language`;
}

function emitLanguageChange(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("project-folders:language"));
  }
}

function readCachedUiDictionary(
  lang: NonRussianLanguage,
): { dict: Dictionary; stale: boolean } | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(uiCacheKey(lang));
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
    const entries = parsed.entries as Record<string, unknown>;
    const clean: Record<string, string> = {};
    let count = 0;
    for (const [k, v] of Object.entries(entries)) {
      if (typeof v === "string") {
        clean[k] = v;
        count += 1;
      }
    }
    if (count === 0) return null;
    const savedAt = typeof parsed.savedAt === "number" ? parsed.savedAt : 0;
    const stale = Date.now() - savedAt > UI_CACHE_TTL_MS;
    return { dict: clean as Dictionary, stale };
  } catch {
    return null;
  }
}

function writeCachedUiDictionary(
  lang: NonRussianLanguage,
  dict: Dictionary,
): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      uiCacheKey(lang),
      JSON.stringify({ savedAt: Date.now(), entries: dict }),
    );
  } catch {
    // Ignore storage quota or private-mode restrictions.
  }
}

function hydrateFromStorage(lang: NonRussianLanguage): Dictionary | null {
  const existing = loadedCatalogs[lang];
  if (existing) return existing;
  const cached = readCachedUiDictionary(lang);
  if (!cached) return null;
  loadedCatalogs[lang] = cached.dict;
  if (cached.stale) staleCachedLangs.add(lang);
  return cached.dict;
}

export function registerLoadedCatalogs(
  entries: Partial<Record<NonRussianLanguage, Dictionary>>,
): void {
  for (const [lang, dict] of Object.entries(entries)) {
    if (dict) {
      loadedCatalogs[lang as NonRussianLanguage] = dict;
      staleCachedLangs.delete(lang as NonRussianLanguage);
    }
  }
  catalogRevision += 1;
  emitLanguageChange();
}

export function clearLoadedCatalogsForTests(): void {
  for (const key of Object.keys(loadedCatalogs) as NonRussianLanguage[]) {
    delete loadedCatalogs[key];
  }
  for (const key of Object.keys(inFlightLoads) as NonRussianLanguage[]) {
    delete inFlightLoads[key];
  }
  staleCachedLangs.clear();
  catalogRevision += 1;
}

export function ensureLanguageLoaded(
  lang: Language,
): Promise<Dictionary | null> {
  if (lang === "ru") return Promise.resolve(null);
  const hydrated = hydrateFromStorage(lang);
  const needsRefresh = !hydrated || staleCachedLangs.has(lang);
  if (!needsRefresh) return Promise.resolve(hydrated);
  const pending = inFlightLoads[lang];
  if (pending) return pending;
  if (!hasI18nFetcher()) return Promise.resolve(hydrated);
  const promise = fetchI18nBundle(lang, "ui")
    .then((entries) => {
      if (entries && Object.keys(entries).length > 0) {
        const dict = entries as Dictionary;
        loadedCatalogs[lang] = dict;
        staleCachedLangs.delete(lang);
        writeCachedUiDictionary(lang, dict);
        catalogRevision += 1;
        emitLanguageChange();
        return dict;
      }
      if (!hydrated && lang !== "en" && !loadedCatalogs.en) {
        void ensureLanguageLoaded("en");
      }
      return hydrated;
    })
    .finally(() => {
      if (inFlightLoads[lang] === promise) delete inFlightLoads[lang];
    });
  inFlightLoads[lang] = promise;
  return promise;
}

// Legacy key kept as read fallback so existing saved preferences migrate seamlessly.
const legacyLanguageKey = "project-folders:language";
function preference(): string {
  try {
    const scoped = localStorage.getItem(languageStorageKey()) || "";
    if (scoped) return scoped;
    const saved = localStorage.getItem(legacyLanguageKey) || "";
    if (saved) return saved;
  } catch {
    // Storage failure means no saved choice: fall through to the environment.
  }
  if (
    typeof document !== "undefined" &&
    document.documentElement.lang.toLowerCase().startsWith("ru")
  )
    return "ru";
  const primary =
    (typeof navigator !== "undefined" ? navigator.language : "")
      .split("-")[0]
      ?.toLowerCase() ?? "";
  return Object.hasOwn(languages, primary) ? primary : "en";
}
export function resolveLanguage(value: string): Language {
  return Object.hasOwn(languages, value) ? (value as Language) : "en";
}
export function language() {
  return resolveLanguage(preference());
}
function subscribe(listener: () => void) {
  window.addEventListener("storage", listener);
  window.addEventListener("project-folders:language", listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener("project-folders:language", listener);
  };
}
export function useLanguage() {
  useBindI18nTransport();
  useSyncExternalStore(
    subscribe,
    () => catalogRevision,
    () => 0,
  );
  const lang = useSyncExternalStore(
    subscribe,
    language,
    () => "en" as Language,
  );
  if (lang !== "ru" && (!loadedCatalogs[lang] || staleCachedLangs.has(lang))) {
    void ensureLanguageLoaded(lang);
  }
  return lang;
}
export function direction() {
  return language() === "ar" ? ("rtl" as const) : ("ltr" as const);
}
export function t(text: TranslationKey): string {
  const lang = language();
  if (lang === "ru") return text;
  const dict = hydrateFromStorage(lang);
  if (dict) {
    if (staleCachedLangs.has(lang)) void ensureLanguageLoaded(lang);
    return (
      dict[text] ||
      loadedCatalogs.en?.[text] ||
      bootTranslations[lang]?.[text] ||
      bootTranslations.en?.[text] ||
      text
    );
  }
  void ensureLanguageLoaded(lang);
  return (
    bootTranslations[lang]?.[text] ||
    loadedCatalogs.en?.[text] ||
    bootTranslations.en?.[text] ||
    text
  );
}
export function LanguagePicker() {
  const lang = useLanguage();
  return (
    <select
      aria-label={t("Язык")}
      title={t("Язык")}
      className="bg-background border rounded-md px-2 py-1 text-sm max-w-40"
      value={lang}
      onChange={(e) => {
        const next = resolveLanguage(e.target.value);
        try {
          localStorage.setItem(languageStorageKey(), next);
        } catch {}
        void ensureLanguageLoaded(next);
        emitLanguageChange();
      }}
    >
      {Object.entries(languages).map(([id, label]) => (
        <option value={id} key={id}>
          {label}
        </option>
      ))}
    </select>
  );
}

// Synchronously hydrate any previously cached active locale on boot, and fetch
// the single active non-Russian locale once BB's RPC transport binds.
if (typeof window !== "undefined") {
  const initial = language();
  if (initial !== "ru") {
    hydrateFromStorage(initial);
  }
  onI18nFetcherReady(() => {
    const active = language();
    if (active !== "ru") void ensureLanguageLoaded(active);
  });
}
