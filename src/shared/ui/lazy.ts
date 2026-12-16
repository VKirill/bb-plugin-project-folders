import { lazy, type ComponentType } from "react";
import { experimental_lazy } from "@get-bb/plugin-sdk/app";
import { hasRuntimeMember } from "./runtime";

/**
 * Calls BB's `experimental_lazy` directly at module scope so the host recognizes
 * every lazy surface and restores it in the right order, while falling back to
 * `React.lazy` in isolated unit tests imported before the test runtime mounts.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function lazyComponent<T extends ComponentType<any>>(
  load: () => Promise<{ default: T }>,
): T {
  if (hasRuntimeMember("experimental_lazy")) {
    return experimental_lazy(load) as unknown as T;
  }
  return lazy(load) as unknown as T;
}
