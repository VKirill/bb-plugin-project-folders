import type { PluginAppBuilder } from "@get-bb/plugin-sdk/app";

/** Registered through the public plugin SDK icon API so every BB host gets the glyph. */
export const THREAD_FLAG_ICON = "project-folders/Flag";

export function ThreadFlagIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z" />
      <line x1="4" x2="4" y1="22" y2="15" />
    </svg>
  );
}

export function registerThreadFlagIcon(app: PluginAppBuilder): void {
  if (typeof app.experimental_icons?.register !== "function") return;
  app.experimental_icons.register({
    name: THREAD_FLAG_ICON,
    component: ThreadFlagIcon,
  });
}
