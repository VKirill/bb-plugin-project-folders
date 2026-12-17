import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

/** Returns the nesting depth of each rule selector, ignoring comments and strings. */
function topLevelSelectors(css: string) {
  const source = css
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, '""');
  const selectors = new Map<string, number>();
  let depth = 0;
  let minDepth = 0;
  let start = 0;
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (ch === "{") {
      const selector = source.slice(start, i).trim().split(";").pop()!.trim();
      if (depth === 0 && !selectors.has(selector)) selectors.set(selector, depth);
      depth++;
      start = i + 1;
    } else if (ch === "}") {
      depth--;
      minDepth = Math.min(minDepth, depth);
      start = i + 1;
    } else if (ch === ";") {
      start = i + 1;
    }
  }
  return { selectors, depth, minDepth };
}

it("keeps every style.css block closed so later rules stay top-level", () => {
  const { selectors, depth, minDepth } = topLevelSelectors(
    readFileSync("style.css", "utf8"),
  );
  expect(depth).toBe(0);
  expect(minDepth).toBe(0);
  // Regression: an unclosed mobile @media block once swallowed these rules,
  // so the sidebar search rendered unstyled on desktop.
  for (const selector of [
    ".pf-search-row",
    ".pf-search-wrap",
    ".pf-search-input",
    ".pf-tree .pf-new-project",
    ".pf-filter-chips",
  ])
    expect(selectors.has(selector), selector).toBe(true);
});
