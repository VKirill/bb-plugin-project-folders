/** Separates the readable English text from the data the UI translates. */
export const USER_ERROR_MARK = "\n\u2063pf-error:";

export type ErrorParams = Record<string, string | number>;

export const fillText = (text: string, params: ErrorParams = {}) =>
  text.replace(/\{(\w+)\}/g, (all, name: string) =>
    Object.hasOwn(params, name) ? String(params[name]) : all,
  );

/**
 * Emits the same tagged error format as `userError()` without pulling the full
 * 11-language error catalog into the client entry bundle.
 */
export function clientUserError(
  id: string,
  fallbackEnglish: string,
  params: ErrorParams = {},
): Error {
  return new Error(
    fillText(fallbackEnglish, params) +
      USER_ERROR_MARK +
      JSON.stringify({ id, params }),
  );
}

/**
 * Extracts the structured error id, params, and server-formatted English
 * fallback without pulling the full 11-language error catalog into the client
 * entry bundle.
 */
export function parseRawUserError(
  message: string,
): { id: string; params: ErrorParams; fallback: string } | null {
  const at = message.indexOf(USER_ERROR_MARK);
  if (at < 0) return null;
  try {
    const data = JSON.parse(message.slice(at + USER_ERROR_MARK.length)) as {
      id?: unknown;
      params?: unknown;
    };
    if (typeof data.id !== "string" || data.id.length === 0) return null;
    return {
      id: data.id,
      params:
        data.params && typeof data.params === "object"
          ? (data.params as ErrorParams)
          : {},
      fallback: message.slice(0, at),
    };
  } catch {
    return null;
  }
}
