import {
  DEFAULT_SIDEBAR_MODE,
  sidebarModeSchema,
  type SidebarMode,
} from "../../../../contracts/sidebar-mode";

export function sidebarModeService(repo: {
  read(): unknown;
  write(mode: SidebarMode): void;
}) {
  return {
    get() {
      const stored = repo.read();
      if (typeof stored !== "string") return DEFAULT_SIDEBAR_MODE;
      try {
        return sidebarModeSchema.safeParse(JSON.parse(stored)).data ?? DEFAULT_SIDEBAR_MODE;
      } catch {
        return DEFAULT_SIDEBAR_MODE;
      }
    },
    set(mode: SidebarMode) {
      repo.write(mode);
      return mode;
    },
  };
}
