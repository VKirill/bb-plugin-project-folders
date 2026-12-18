import type { PluginAppBuilder } from "@get-bb/plugin-sdk/app";

/** Registered through the public plugin SDK icon API so older BB hosts get the glyph. */
export const THREAD_FLAG_ICON = "project-folders/Hourglass";

export function FlagHourglassIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M5 2h14" />
      <path d="M5 22h14" />
      <path d="M7 2v4.17a2 2 0 0 0 .59 1.42L12 12l4.41-4.41A2 2 0 0 0 17 6.17V2" />
      <path d="M17 22v-4.17a2 2 0 0 0-.59-1.42L12 12l-4.41 4.41A2 2 0 0 0 7 17.83V22" />
    </svg>
  );
}

export function registerThreadFlagIcon(app: PluginAppBuilder): void {
  if (typeof app.experimental_icons?.register !== "function") return;
  app.experimental_icons.register({
    name: THREAD_FLAG_ICON,
    component: FlagHourglassIcon,
  });
}
