// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { defaultPrefs } from "./preferences";
import { RepoLink, RepoHostingSettings } from "./src/modules/repo-hosting/ui";

const state = vi.hoisted(() => ({ saved: null as any, save: vi.fn(async (prefs: any) => { state.saved = prefs; }) }));
vi.mock("./prefs-store", () => ({ usePrefs: () => ({ prefs: defaultPrefs, loaded: true, savePrefs: state.save }) }));

afterEach(() => { cleanup(); state.saved = null; state.save.mockClear(); });

it("keeps edits when navigating hosting tabs and selects a newly added host", () => {
  render(<RepoHostingSettings />);
  fireEvent.change(screen.getByRole("textbox", { name: "Host or SSH alias" }), { target: { value: "github.internal" } });
  fireEvent.change(screen.getByRole("textbox", { name: "Additional SSH aliases" }), { target: { value: "gitwork, gitbackup" } });
  fireEvent.click(screen.getByRole("tab", { name: "GitLab" }));
  expect((screen.getByRole("textbox", { name: "Host or SSH alias" }) as HTMLInputElement).value).toBe("gitlab.com");
  fireEvent.click(screen.getByRole("tab", { name: "GitHub" }));
  expect((screen.getByRole("textbox", { name: "Host or SSH alias" }) as HTMLInputElement).value).toBe("github.internal");
  expect((screen.getByRole("textbox", { name: "Additional SSH aliases" }) as HTMLInputElement).value).toBe("gitwork, gitbackup");
  fireEvent.click(screen.getByRole("button", { name: "Add hosting service" }));
  expect(screen.getByRole("tab", { selected: true }).textContent).toContain("Custom service");
  expect((screen.getByRole("textbox", { name: "Host or SSH alias" }) as HTMLInputElement).value).toBe("");
});

it("saves SSH aliases and rejects collisions with another configured host", async () => {
  render(<RepoHostingSettings />);
  fireEvent.change(screen.getByRole("textbox", { name: "Additional SSH aliases" }), { target: { value: "work-git, gitlab.com" } });
  fireEvent.click(screen.getByRole("button", { name: "Save hosting services" }));
  expect(screen.getByRole("alert").textContent).toContain("unique SSH hosts");
  expect(state.save).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("tab", { name: "GitHub" }));
  fireEvent.change(screen.getByRole("textbox", { name: "Additional SSH aliases" }), { target: { value: "work-git, gitbackup" } });
  fireEvent.click(screen.getByRole("button", { name: "Save hosting services" }));
  await waitFor(() => expect(state.saved?.projects.repoHosts[0].aliases).toEqual(["work-git", "gitbackup"]));
});

it("removes a hosting entry only from the saved list", async () => {
  render(<RepoHostingSettings />);
  fireEvent.click(screen.getByRole("tab", { name: "GitLab" }));
  fireEvent.click(screen.getByRole("button", { name: "Remove from list" }));
  expect(screen.queryByRole("tab", { name: "GitLab" })).toBeNull();
  expect(screen.getByRole("tab", { selected: true }).textContent).toBe("Bitbucket");
  fireEvent.click(screen.getByRole("button", { name: "Save hosting services" }));
  await waitFor(() => expect(state.saved?.projects.repoHosts.map((host: { name: string }) => host.name)).toEqual(["GitHub", "Bitbucket"]));
});

it("renders a safe fallback for a saved icon that is not in the catalog", () => {
  const view = render(<RepoLink folder={{ id: "f1", projectId: "p1", hostId: "h1", parentId: null,
    name: "Project", path: "/work", repoUrl: "https://github.com/acme/demo", repoProvider: "github", repoIcon: "constructor" }} />);
  const link = view.getByRole("link", { name: "Open GitHub repository" });
  expect(link.querySelector('[data-icon="Github"], svg')).not.toBeNull();
});

it("selects and saves a built-in icon, uploads an SVG, and renders the saved icon on the project link", async () => {
  render(<RepoHostingSettings />);
  expect(screen.getByRole("tab", { name: "GitHub", selected: true })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Choose icon" }));
  fireEvent.click(screen.getByRole("button", { name: "Gitea" }));
  fireEvent.click(screen.getByRole("button", { name: "Save hosting services" }));
  await waitFor(() => expect(state.saved?.projects.repoHosts[0].icon).toBe("Gitea"));
  fireEvent.click(screen.getByRole("radio", { name: "Upload your own" }));
  const file = new File(['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><path d="M0 0h8v8z"/></svg>'], "icon.svg", { type: "image/svg+xml" });
  fireEvent.change(screen.getByLabelText("Upload an SVG or PNG icon"), { target: { files: [file] } });
  expect(screen.getByRole("button", { name: "Save hosting services" }).matches(":disabled")).toBe(true);
  expect(screen.getByRole("button", { name: "Remove from list" }).matches(":disabled")).toBe(true);
  const preview = await screen.findByRole("img", { name: "Current icon" });
  expect(preview.getAttribute("src")).toMatch(/^data:image\/svg\+xml;base64,/);
  fireEvent.click(screen.getByRole("button", { name: "Save hosting services" }));
  await waitFor(() => expect(state.saved?.projects.repoHosts[0].icon).toBe(preview.getAttribute("src")));
  const icon = state.saved.projects.repoHosts[0].icon;
  const view = render(<RepoLink folder={{ id: "f1", projectId: "p1", hostId: "h1", parentId: null, name: "Project", path: "/work", repoUrl: "https://github.com/acme/demo", repoProvider: "github", repoIcon: icon }} />);
  const link = view.getByRole("link", { name: "Open GitHub repository" });
  expect(link.querySelector("img")?.getAttribute("src")).toBe(icon);
  const png = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l7sAAAAASUVORK5CYII="), (c) => c.charCodeAt(0));
  fireEvent.change(screen.getByLabelText("Upload an SVG or PNG icon"), { target: { files: [new File([png], "icon.png", { type: "image/png" })] } });
  await waitFor(() => expect(preview.getAttribute("src")).toMatch(/^data:image\/png;base64,/));
  fireEvent.click(screen.getByRole("button", { name: "Save hosting services" }));
  await waitFor(() => expect(state.saved?.projects.repoHosts[0].icon).toBe(preview.getAttribute("src")));
});
