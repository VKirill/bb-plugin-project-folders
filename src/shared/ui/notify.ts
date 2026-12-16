import { experimental_showErrorToast } from "@get-bb/plugin-sdk/app";
import {
  ensureErrorCatalogLoaded,
  errorText,
  isErrorCatalogLoaded,
} from "../../../error-text";
import { t } from "../../../i18n";
import type { english } from "../../../translations";

export type TranslationKey = keyof typeof english;

function dispatchToast(error: unknown, fallbackKey?: TranslationKey): void {
  const message =
    typeof error === "string" && error.length > 0 ? error : errorText(error);
  const fallbackMessage = fallbackKey ? t(fallbackKey) : message;
  experimental_showErrorToast({
    error: new Error(message),
    fallbackMessage,
  });
}

/**
 * Displays a localized error toast via BB's host toast helper.
 * Loads the lazy error catalog on demand before formatting non-string errors
 * so the 11-language error table never bloats initial plugin startup.
 */
export function showPluginError(
  error: unknown,
  fallbackKey?: TranslationKey,
): void {
  if (typeof error === "string" || isErrorCatalogLoaded()) {
    dispatchToast(error, fallbackKey);
    return;
  }
  void ensureErrorCatalogLoaded().finally(() => {
    dispatchToast(error, fallbackKey);
  });
}
