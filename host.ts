import { editFolder } from "./folder-files";
import { repoRemotes } from "./src/modules/repo-hosting/host";
import { githubRemotes } from "./github-remote";
import { sessionInventory } from "./session-inventory";
import { worktreeOrigins } from "./worktree-origin";
import { writeFileChunk } from "./src/modules/history-export";
import { experimental_defineHostEntry } from "@get-bb/plugin-sdk/host";
import { moveHostContract } from "./move-contract";
import {
  inspectMove,
  moveDirectory,
  linkDirectory,
  checkCompatibilityLink,
  unlinkCompatibilityLink,
} from "./move-files";
export default experimental_defineHostEntry({
  contract: moveHostContract,
  handlers: {
    folder_edit: editFolder,
    inspect: inspectMove,
    move: moveDirectory,
    link: linkDirectory,
    link_status: checkCompatibilityLink,
    unlink_link: unlinkCompatibilityLink,
    github_remotes: githubRemotes,
    repo_remotes: repoRemotes,
    session_inventory: sessionInventory,
    worktree_origins: worktreeOrigins,
    write_file_chunk: writeFileChunk,
  },
});
