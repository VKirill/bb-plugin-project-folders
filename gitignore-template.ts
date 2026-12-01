import { z } from "zod";

export const GITIGNORE_BLOCK_START = "# bb-project-folders:gitignore:start";
export const GITIGNORE_BLOCK_END = "# bb-project-folders:gitignore:end";

const escapeLiteral = (value: string) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const blockPattern = new RegExp(
  `${escapeLiteral(GITIGNORE_BLOCK_START)}[\\s\\S]*?${escapeLiteral(GITIGNORE_BLOCK_END)}`,
);

/**
 * Standard polyglot .gitignore template modeled on GitHub's official
 * `github/gitignore` rules (OS, IDE, secrets, Node/TS, Python, Rust, logs)
 * plus BB & local AI-agent state directories so worktrees and commits stay clean.
 */
export const DEFAULT_GITIGNORE_TEMPLATE = `# OS & editors
.DS_Store
Thumbs.db
Desktop.ini
*.swp
*.swo
*~
.idea/
.vscode/*
!.vscode/extensions.json

# Secrets & local environment
.env
.env.local
.env.*.local
*.pem
*.key
*.p12
!.env.example
!.env.sample
!.env.template

# Dependencies & build outputs
node_modules/
.pnpm-store/
.venv/
venv/
__pycache__/
*.py[cod]
.pytest_cache/
.mypy_cache/
.ruff_cache/
dist/
build/
.next/
.nuxt/
.output/
.turbo/
.cache/
coverage/
target/

# Logs & temp
*.log
npm-debug.log*
yarn-debug.log*
pnpm-debug.log*
tmp/
.tmp/

# BB & local AI agent state
.bb/
.ai-factory/
.repowise/
.gitnexus/
.worktrees/
.agents/runs/
.claude/settings.local.json
.claude/worktrees/`;

export const gitignoreConfigSchema = z.object({
  createOnProject: z.boolean(),
  createOnSection: z.boolean(),
  mergeExisting: z.boolean(),
  template: z.string().max(20000),
});

export type GitignoreConfig = z.infer<typeof gitignoreConfigSchema>;

export const defaultGitignoreConfig: GitignoreConfig = {
  createOnProject: true,
  createOnSection: false,
  mergeExisting: true,
  template: DEFAULT_GITIGNORE_TEMPLATE,
};

export function parseGitignoreConfig(value: unknown): GitignoreConfig {
  const out: Record<string, unknown> = { ...defaultGitignoreConfig };
  if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) {
      const field =
        gitignoreConfigSchema.shape[
          k as keyof typeof gitignoreConfigSchema.shape
        ];
      if (field?.safeParse(v).success) out[k] = v;
    }
  }
  return out as GitignoreConfig;
}

export function gitignoreBlock(template: string): string {
  return `${GITIGNORE_BLOCK_START}\n${template.trim()}\n${GITIGNORE_BLOCK_END}`;
}

/**
 * Merge a managed .gitignore block without overwriting project-owned rules.
 * Returns null when the file does not need to change.
 */
export function applyGitignoreBlock(
  existing: string | null,
  template: string,
): string | null {
  const body = template.trim();
  if (!body) return null;
  const block = gitignoreBlock(body);
  if (existing === null || existing.trim() === "") return block + "\n";
  if (blockPattern.test(existing)) {
    const merged = existing.replace(blockPattern, block);
    return merged === existing ? null : merged;
  }
  return existing.replace(/\n*$/, "\n") + "\n" + block + "\n";
}
