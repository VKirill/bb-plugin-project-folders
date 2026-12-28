import { chatTitleErrors } from "./chat-titles";
import { commonErrors } from "./common";
import { filesErrors } from "./files";
import { sectionsErrors } from "./sections";
import { serverErrors } from "./server";
import { workingFolderErrors } from "./working-folders";
import type { ErrorText } from "./types";

/** Every message the plugin can show for a failure, by stable id. */
export const errorCatalog = {
  ...commonErrors,
  ...filesErrors,
  ...sectionsErrors,
  ...serverErrors,
  ...workingFolderErrors,
  ...chatTitleErrors,
};
export type ErrorId = keyof typeof errorCatalog;
export type { ErrorText };
