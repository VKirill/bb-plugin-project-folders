import { z } from "zod";

export const sidebarModeSchema = z.enum(["tree", "chats"]);
export type SidebarMode = z.infer<typeof sidebarModeSchema>;
export const DEFAULT_SIDEBAR_MODE: SidebarMode = "tree";

const selection = z.object({ mode: sidebarModeSchema });

export const sidebarModeContract = {
  sidebar_mode_get: { input: z.null(), output: selection },
  sidebar_mode_set: { input: selection, output: selection },
};
