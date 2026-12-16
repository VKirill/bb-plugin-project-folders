import { useSyncExternalStore } from "react";
import { bootTranslations } from "./i18n-boot";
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

const catalogLoaders: Record<NonRussianLanguage, () => Promise<Dictionary>> = {
  en: () => import("./translations").then((m) => m.english),
  es: () => import("./locales/es.json").then((m) => m.default as Dictionary),
  fr: () => import("./locales/fr.json").then((m) => m.default as Dictionary),
  de: () => import("./locales/de.json").then((m) => m.default as Dictionary),
  pt: () => import("./locales/pt.json").then((m) => m.default as Dictionary),
  zh: () => import("./locales/zh.json").then((m) => m.default as Dictionary),
  ja: () => import("./locales/ja.json").then((m) => m.default as Dictionary),
  ko: () => import("./locales/ko.json").then((m) => m.default as Dictionary),
  hi: () => import("./locales/hi.json").then((m) => m.default as Dictionary),
  ar: () => import("./locales/ar.json").then((m) => m.default as Dictionary),
};

const loadedCatalogs: Partial<Record<NonRussianLanguage, Dictionary>> = {};
const inFlightLoads: Partial<
  Record<NonRussianLanguage, Promise<Dictionary | null>>
> = {};
let catalogRevision = 0;

function emitLanguageChange(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("project-folders:language"));
  }
}

export function registerLoadedCatalogs(
  entries: Partial<Record<NonRussianLanguage, Dictionary>>,
): void {
  for (const [lang, dict] of Object.entries(entries)) {
    if (dict) loadedCatalogs[lang as NonRussianLanguage] = dict;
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
  catalogRevision += 1;
}

export function ensureLanguageLoaded(
  lang: Language,
): Promise<Dictionary | null> {
  if (lang === "ru") return Promise.resolve(null);
  const existing = loadedCatalogs[lang];
  if (existing) return Promise.resolve(existing);
  const pending = inFlightLoads[lang];
  if (pending) return pending;
  const loader = catalogLoaders[lang];
  const promise = loader()
    .then((dict) => {
      loadedCatalogs[lang] = dict;
      catalogRevision += 1;
      emitLanguageChange();
      return dict;
    })
    .catch(() => {
      // If a non-English locale fails to load, fall back to English rather than Russian.
      if (lang !== "en" && !loadedCatalogs.en) {
        void ensureLanguageLoaded("en");
      }
      return null;
    })
    .finally(() => {
      if (inFlightLoads[lang] === promise) delete inFlightLoads[lang];
    });
  inFlightLoads[lang] = promise;
  return promise;
}

const key = "project-folders:language";
function preference(): string {
  try {
    const saved = localStorage.getItem(key) || "";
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
  useSyncExternalStore(subscribe, () => catalogRevision, () => 0);
  const lang = useSyncExternalStore(subscribe, language, () => "en" as Language);
  if (lang !== "ru" && !loadedCatalogs[lang]) {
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
  const dict = loadedCatalogs[lang];
  if (dict) {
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
        localStorage.setItem(key, next);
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

// Kick off loading the single active non-Russian locale immediately on boot
// without pulling the other 9 languages into the entry bundle.
if (typeof window !== "undefined") {
  const initial = language();
  if (initial !== "ru") void ensureLanguageLoaded(initial);
}
