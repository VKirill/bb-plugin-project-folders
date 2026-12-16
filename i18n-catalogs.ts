import { english } from "./translations";
import es from "./locales/es.json";
import fr from "./locales/fr.json";
import de from "./locales/de.json";
import pt from "./locales/pt.json";
import zh from "./locales/zh.json";
import ja from "./locales/ja.json";
import ko from "./locales/ko.json";
import hi from "./locales/hi.json";
import ar from "./locales/ar.json";

export type Dictionary = Record<keyof typeof english, string>;

/**
 * Full static catalog map used strictly by completeness tests and test setup.
 * Never import this module from `app.tsx` or runtime UI code — `i18n.tsx` loads
 * individual languages lazily so unused translations never bloat startup.
 */
export const allCatalogs = {
  en: english,
  es,
  fr,
  de,
  pt,
  zh,
  ja,
  ko,
  hi,
  ar,
} satisfies Record<string, Dictionary>;
