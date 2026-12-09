// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { readRepoIcon, MAX_REPO_ICON_BYTES } from "./src/modules/repo-hosting/ui/repo-icon-upload";
import { repoHostsSchema } from "./src/modules/repo-hosting";

const svg = (value: string) => new File([value], "icon.svg", { type: "image/svg+xml" });
describe("repository icon uploads", () => {
  it("embeds a valid SVG in the settings contract", async () => {
    const icon = await readRepoIcon(svg('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><path d="M0 0h8v8z"/></svg>'));
    expect(icon).toMatch(/^data:image\/svg\+xml;base64,/);
    expect(repoHostsSchema.safeParse([{ name: "Custom", host: "git.example.com", provider: "custom", webUrl: "https://git.example.com", icon }]).success).toBe(true);
  });
  it("embeds a PNG image", async () => {
    const bytes = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l7sAAAAASUVORK5CYII="), (c) => c.charCodeAt(0));
    expect(await readRepoIcon(new File([bytes], "icon.png", { type: "image/png" }))).toMatch(/^data:image\/png;base64,/);
  });
  it("rejects unsafe SVG, unsupported content, and oversized files", async () => {
    await expect(readRepoIcon(svg('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'))).rejects.toThrow();
    await expect(readRepoIcon(svg('<svg xmlns="http://www.w3.org/2000/svg"><path onload="alert(1)"/></svg>'))).rejects.toThrow();
    await expect(readRepoIcon(new File(["not a PNG"], "icon.png", { type: "image/png" }))).rejects.toThrow();
    await expect(readRepoIcon(new File(["x".repeat(MAX_REPO_ICON_BYTES + 1)], "icon.svg", { type: "image/svg+xml" }))).rejects.toThrow();
  });
});
