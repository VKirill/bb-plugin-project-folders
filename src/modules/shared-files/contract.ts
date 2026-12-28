import { defineRpcContract } from "@get-bb/plugin-sdk";
import { z } from "zod";

const projectThread = {
  projectId: z.string().min(1),
  threadId: z.string().min(1),
};
const tabKey = z.string().min(1).max(4_194_304);
const version = z.number().int().min(0);
/** `version` is the project's action counter; panes send it back as `base`. */
const syncOutput = z.object({ synced: z.boolean(), version });

/** Realtime channel telling panes that `version` has grown. */
export const SHARED_FILES_CHANNEL = "shared-files";
export const sharedFilesSignal = z.object({
  projectId: z.string(),
  version,
});

/** Shared app/server contract. Payloads stay inside the plugin server; panes report only tab-key diffs. */
export const sharedFilesRpc = defineRpcContract({
  /** Tells a pane the current version and lets the server learn its saved tabs. */
  project_file_tabs_watch: {
    input: z.object({
      ...projectThread,
      inheritedIds: z.array(tabKey).max(200).optional(),
    }),
    output: syncOutput.extend({ inheritedSaved: z.boolean().optional() }),
  },
  project_file_tabs_pull: {
    input: z.object({
      ...projectThread,
      removed: z.array(tabKey).max(200).optional(),
      removedPaths: z
        .record(tabKey, z.string().min(1).max(4_096))
        .refine((paths) => Object.keys(paths).length <= 200)
        .optional(),
    }),
    output: syncOutput,
  },
  project_file_tabs_changed: {
    input: z.object({
      ...projectThread,
      added: z.array(tabKey).max(200),
      removed: z.array(tabKey).max(200),
      visible: z.array(z.string().min(1)).max(200),
      /** The version the pane knew when it saw this change; 0 before it knows one. */
      base: version,
      /** One mounted pane; its own reports arrive in order. */
      paneId: z.string().min(1).max(100),
    }),
    output: syncOutput,
  },
});
