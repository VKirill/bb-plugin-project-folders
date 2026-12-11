import { experimental_showErrorToast } from "@get-bb/plugin-sdk/app";
import { errorText } from "../../../error-text";
import { t } from "../../../i18n";
import type { english } from "../../../translations";

export type TranslationKey = keyof typeof english;

/**
 * Displays a localized error toast via BB's host toast helper.
 * Wraps `errorText(error)` in an Error so plugin `userError` ids stay localized.
 */
export function showPluginError(
  error: unknown,
  fallbackKey?: TranslationKey,
): void {
  const message =
    typeof error === "string" && error.length > 0 ? error : errorText(error);
  const fallbackMessage = fallbackKey ? t(fallbackKey) : message;
  experimental_showErrorToast({
    error: new Error(message),
    fallbackMessage,
  });
}
