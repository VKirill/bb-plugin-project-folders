import { describe, expect, it } from "vitest";
import {
  applyGitignoreBlock,
  DEFAULT_GITIGNORE_TEMPLATE,
  defaultGitignoreConfig,
  GITIGNORE_BLOCK_END,
  GITIGNORE_BLOCK_START,
  parseGitignoreConfig,
} from "./gitignore-template";

describe("gitignore-template", () => {
  it("creates a managed block for a new or empty file", () => {
    const out = applyGitignoreBlock(null, ".env\nnode_modules/");
    expect(out).toBe(
      `${GITIGNORE_BLOCK_START}\n.env\nnode_modules/\n${GITIGNORE_BLOCK_END}\n`,
    );
    expect(applyGitignoreBlock("   \n", ".env")).toContain(".env");
  });

  it("appends managed block to an existing .gitignore without clobbering custom lines", () => {
    const existing = "# Custom rules\nmy-secret.txt\n";
    const merged = applyGitignoreBlock(existing, ".bb/\n.repowise/");
    expect(merged).toContain("my-secret.txt");
    expect(merged).toContain(GITIGNORE_BLOCK_START);
    expect(merged).toContain(".repowise/");
    expect(applyGitignoreBlock(merged, ".bb/\n.repowise/")).toBeNull();
  });

  it("updates only the managed block when the template changes", () => {
    const existing =
      "custom-dir/\n\n" +
      `${GITIGNORE_BLOCK_START}\n.bb/\n${GITIGNORE_BLOCK_END}\n` +
      "\n# trailing note\n";
    const updated = applyGitignoreBlock(existing, ".bb/\n.repowise/\n.gitnexus/");
    expect(updated).toContain("custom-dir/");
    expect(updated).toContain("# trailing note");
    expect(updated).toContain(".gitnexus/");
  });

  it("ignores empty templates", () => {
    expect(applyGitignoreBlock(null, "   ")).toBeNull();
  });

  it("parses partial or invalid config safely with defaults", () => {
    expect(parseGitignoreConfig(null)).toEqual(defaultGitignoreConfig);
    expect(
      parseGitignoreConfig({
        createOnProject: false,
        createOnSection: true,
        mergeExisting: "bad",
      }),
    ).toEqual({
      ...defaultGitignoreConfig,
      createOnProject: false,
      createOnSection: true,
    });
    expect(DEFAULT_GITIGNORE_TEMPLATE).toContain(".repowise/");
    expect(DEFAULT_GITIGNORE_TEMPLATE).toContain(".gitnexus/");
    expect(DEFAULT_GITIGNORE_TEMPLATE).toContain(".bb/");
    expect(DEFAULT_GITIGNORE_TEMPLATE).toContain(".ai-factory/");
    expect(DEFAULT_GITIGNORE_TEMPLATE).toContain(".env");
  });
});
