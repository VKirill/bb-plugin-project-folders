import { defineRpcContract } from "@get-bb/plugin-sdk";
import { z } from "zod";
import { errorCatalog } from "../../../../errors/catalog";
import { allCatalogs } from "../../../../i18n-catalogs";
import type { Language, NonRussianLanguage } from "../../../../i18n";

const languageSchema = z.enum([
  "ru",
  "en",
  "es",
  "fr",
  "de",
  "pt",
  "zh",
  "ja",
  "ko",
  "hi",
  "ar",
]);

export const i18nRpc = defineRpcContract({
  i18n_bundle: {
    input: z.object({
      lang: languageSchema,
      kind: z.enum(["ui", "errors"]),
    }),
    output: z.object({
      lang: languageSchema,
      kind: z.enum(["ui", "errors"]),
      entries: z.record(z.string(), z.string()),
    }),
  },
});

const errorSlices = new Map<Language, Record<string, string>>();

function buildErrorSlice(lang: Language): Record<string, string> {
  const cached = errorSlices.get(lang);
  if (cached) return cached;
  const slice: Record<string, string> = {};
  for (const [id, entry] of Object.entries(errorCatalog)) {
    slice[id] = entry[lang] || entry.en;
  }
  errorSlices.set(lang, slice);
  return slice;
}

export function getI18nBundle(input: {
  lang: Language;
  kind: "ui" | "errors";
}): {
  lang: Language;
  kind: "ui" | "errors";
  entries: Record<string, string>;
} {
  if (input.kind === "errors") {
    return {
      lang: input.lang,
      kind: "errors",
      entries: buildErrorSlice(input.lang),
    };
  }
  if (input.lang === "ru") {
    return { lang: "ru", kind: "ui", entries: {} };
  }
  const dict = allCatalogs[input.lang as NonRussianLanguage];
  return {
    lang: input.lang,
    kind: "ui",
    entries: dict ? { ...dict } : {},
  };
}
