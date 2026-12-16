import { errorCatalog, type ErrorId } from "./errors/catalog";
import {
  USER_ERROR_MARK,
  fillText,
  parseRawUserError,
  type ErrorParams,
} from "./user-error-parse";

export { fillText, type ErrorParams };

/**
 * An error a person reads. The message starts with the English text, so the
 * CLI and logs stay readable; the UI finds the id and params after it and
 * shows the text in the chosen language.
 */
export function userError(id: ErrorId, params: ErrorParams = {}): Error {
  return new Error(
    fillText(errorCatalog[id].en, params) +
      USER_ERROR_MARK +
      JSON.stringify({ id, params }),
  );
}

export function parseUserError(
  message: string,
): { id: ErrorId; params: ErrorParams } | null {
  const raw = parseRawUserError(message);
  if (!raw || !Object.hasOwn(errorCatalog, raw.id)) return null;
  return {
    id: raw.id as ErrorId,
    params: raw.params,
  };
}
