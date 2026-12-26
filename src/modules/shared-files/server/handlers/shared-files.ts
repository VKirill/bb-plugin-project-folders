import { userError } from "../../../../../user-error";
import { USER_ERROR_MARK } from "../../../../../user-error-parse";
import type {
  SharedFilesChangedInput,
  SharedFilesSyncInput,
  SharedFilesSyncResult,
} from "../services/shared-files";

interface SharedFilesServiceLike {
  watch(input: SharedFilesSyncInput): Promise<SharedFilesSyncResult>;
  pull(input: SharedFilesSyncInput): Promise<SharedFilesSyncResult>;
  changed(input: SharedFilesChangedInput): Promise<SharedFilesSyncResult>;
}

async function guarded<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.includes(USER_ERROR_MARK)
    ) {
      throw error;
    }
    throw userError("file_tabs_sync_failed");
  }
}

/** RPC boundary: every synchronization failure reaching the UI is catalogued. */
export function sharedFilesHandlers(service: SharedFilesServiceLike) {
  return {
    project_file_tabs_watch: (input: SharedFilesSyncInput) =>
      guarded(() => service.watch(input)),
    project_file_tabs_pull: (input: SharedFilesSyncInput) =>
      guarded(() => service.pull(input)),
    project_file_tabs_changed: (input: SharedFilesChangedInput) =>
      guarded(() => service.changed(input)),
  };
}
