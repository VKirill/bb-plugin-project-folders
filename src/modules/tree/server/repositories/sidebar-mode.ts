import type { BbPluginApi } from "@get-bb/plugin-sdk";
import type { SidebarMode } from "../../../../contracts/sidebar-mode";

type Database = ReturnType<BbPluginApi["storage"]["database"]>;

// Separate row: neither the mode toggle nor a stale full preference save can
// overwrite the other's data. The existing preferences table backs up both.
const KEY = "sidebar-mode";

export function sidebarModeRepository(db: Database) {
  return {
    read: (): unknown => (db
      .prepare("SELECT data FROM preferences WHERE key = ?")
      .get(KEY) as { data: string } | undefined)?.data,
    write: (mode: SidebarMode) => {
      db.prepare(
        "INSERT INTO preferences (key, data) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET data=excluded.data",
      ).run(KEY, JSON.stringify(mode));
    },
  };
}
