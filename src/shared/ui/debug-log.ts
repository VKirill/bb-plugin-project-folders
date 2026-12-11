const DEBUG_STORAGE_KEY = "project-folders:debug";

export function isPfDebugEnabled(): boolean {
  try {
    return (
      typeof localStorage !== "undefined" &&
      localStorage.getItem(DEBUG_STORAGE_KEY) === "1"
    );
  } catch {
    return false;
  }
}

export function pfDebug(
  scope: string,
  message: string,
  data?: Record<string, unknown>,
): void {
  if (!isPfDebugEnabled()) return;
  if (data !== undefined) {
    console.debug(`[project-folders:${scope}] ${message}`, data);
  } else {
    console.debug(`[project-folders:${scope}] ${message}`);
  }
}
