import { expect, it } from "vitest";
import { parseRawUserError } from "../../../../../user-error-parse";
import { sharedFilesHandlers } from "./shared-files";

it("translates synchronization failures through the error catalog", async () => {
  const handlers = sharedFilesHandlers({
    pull: async () => {
      throw new Error("database exploded");
    },
    changed: async () => ({ synced: true }),
  });
  const failure = await handlers
    .project_file_tabs_pull({ projectId: "p", threadId: "t" })
    .then(
      () => null,
      (error: unknown) => error,
    );
  expect(failure).toBeInstanceOf(Error);
  expect(parseRawUserError((failure as Error).message)?.id).toBe(
    "file_tabs_sync_failed",
  );
});
