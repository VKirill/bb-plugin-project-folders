#!/usr/bin/env node
// Clean BB smoke check for GitHub Actions (ubuntu-latest, macos-latest, windows-latest).
// 1. Always tests the exact checked-out commit in a clean git clone with `core.longpaths=false`
//    inside a deep BB-like plugins path, installs deps-only (`npm ci --omit=dev`), builds via
//    `bb plugin build`, starts a clean `bb-server`, runs `bb plugin install path:... --yes`,
//    verifies `status === "running"`, and removes it.
// 2. When `CLEAN_BB_VERIFY_REMOTE_GIT=1` (e.g. push to main/tags), also runs
//    `bb plugin install git:<PLUGIN_REPO_URL>@<PLUGIN_REPO_REF> --yes` end-to-end against GitHub.
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import os from "node:os";
import path from "node:path";

const bbVersion = process.env.BB_APP_VERSION || "0.50.1";
const repoDir = process.cwd();
const verifyRemoteGit = process.env.CLEAN_BB_VERIFY_REMOTE_GIT === "1";
const repoUrl = process.env.PLUGIN_REPO_URL;
const repoRef = process.env.PLUGIN_REPO_REF;

const win = process.platform === "win32";
const baseTmp = process.env.RUNNER_TEMP || os.tmpdir();
const work = mkdtempSync(path.join(baseTmp, "clean-bb-smoke-"));
const bareDir = path.join(work, "plugin-origin.git");
const appDir = path.join(work, "bb-app");
const homeDir = path.join(work, "bb-home");
const dataDir = path.join(work, "bb-data");
// Mimic real BB plugin checkout depth (`<dataDir>/plugins/staging-project-folders`) to catch Windows MAX_PATH regressions.
const cloneParent = path.join(dataDir, "plugins");
const cloneDir = path.join(cloneParent, "staging-project-folders");

function run(label, cmd, args, env, cwd = work) {
  const t0 = Date.now();
  const r = spawnSync(cmd, args, {
    cwd,
    env,
    encoding: "utf8",
    shell: win && cmd === "npm",
    timeout: 8 * 60 * 1000,
    maxBuffer: 20 * 1024 * 1024,
  });
  const sec = ((Date.now() - t0) / 1000).toFixed(1);
  if (r.status !== 0 || r.error) {
    console.error(`✖ ${label} (${sec}s): exit ${r.status ?? r.error?.message}`);
    if (r.stdout) console.error(r.stdout.slice(-3000));
    if (r.stderr) console.error(r.stderr.slice(-3000));
    throw new Error(`${label} failed`);
  }
  console.log(`✔ ${label} (${sec}s)`);
  return r.stdout ?? "";
}

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = createServer();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      srv.close(() => resolve(addr.port));
    });
  });
}

function parsePlugins(out) {
  const idx = out.search(/[[{]/);
  if (idx < 0) throw new Error(`unexpected plugin list output: ${out.slice(0, 400)}`);
  const d = JSON.parse(out.slice(idx));
  return Array.isArray(d) ? d : d.plugins ?? [];
}

let server = null;
try {
  const cleanEnv = Object.fromEntries(
    Object.entries(process.env).filter(([k]) => !k.startsWith("BB_"))
  );

  mkdirSync(cloneParent, { recursive: true });
  run("create local bare repo of HEAD", "git", ["init", "--bare", "--initial-branch=main", bareDir], cleanEnv);
  run("allow shallow push", "git", ["-C", bareDir, "config", "receive.shallowUpdate", "true"], cleanEnv);
  run("push HEAD to local bare repo", "git", ["push", "--quiet", bareDir, "HEAD:refs/heads/main"], cleanEnv, repoDir);
  // Enforce Windows default MAX_PATH (`core.longpaths=false`) to catch long-path regressions before release.
  run(
    "git clone (core.longpaths=false)",
    "git",
    ["clone", "-c", "core.longpaths=false", "--quiet", bareDir, cloneDir],
    cleanEnv
  );
  run("npm ci --omit=dev (managed install deps)", "npm", ["ci", "--omit=dev", "--no-audit", "--no-fund"], cleanEnv, cloneDir);

  run(
    `install bb-app@${bbVersion}`,
    "npm",
    ["install", "--prefix", appDir, `bb-app@${bbVersion}`, "--no-audit", "--no-fund"],
    cleanEnv
  );

  const dist = path.join(appDir, "node_modules", "bb-app", "dist");
  const installedVer = JSON.parse(readFileSync(path.join(appDir, "node_modules", "bb-app", "package.json"), "utf8")).version;
  console.log(`  bb-app version: ${installedVer}`);

  const port = await freePort();
  const daemonPort = await freePort();
  const bbEnv = {
    ...cleanEnv,
    HOME: homeDir,
    USERPROFILE: homeDir,
    BB_SERVER_URL: `http://127.0.0.1:${port}`,
    BB_HOST_DAEMON_PORT: String(daemonPort),
    BB_TELEMETRY: "false",
    NO_COLOR: "1",
  };

  run("bb plugin build (deps-only clone)", process.execPath, [path.join(dist, "bb.js"), "plugin", "build", "."], bbEnv, cloneDir);

  const tStart = Date.now();
  server = spawn(
    process.execPath,
    [path.join(dist, "bb-server.js"), "--data-dir", dataDir, "--server-bind-host", "127.0.0.1", "--server-port", String(port)],
    { env: bbEnv, detached: !win, stdio: "ignore" }
  );

  let up = false;
  for (let i = 0; i < 120 && !up; i++) {
    up = await fetch(`http://127.0.0.1:${port}/`).then((r) => r.ok, () => false);
    if (!up) await new Promise((r) => setTimeout(r, 1000));
  }
  if (!up) throw new Error("bb-server did not answer within 120s");
  console.log(`✔ clean bb-server up on 127.0.0.1:${port} (${((Date.now() - tStart) / 1000).toFixed(1)}s)`);

  const bbCli = (label, ...args) => run(label, process.execPath, [path.join(dist, "bb.js"), ...args], bbEnv);

  const verifyInstall = (sourceLabel, sourceArg) => {
    bbCli(`bb plugin install (${sourceLabel})`, "plugin", "install", sourceArg, "--yes");
    const listOut = bbCli(`bb plugin list (${sourceLabel})`, "plugin", "list", "--json");
    const all = parsePlugins(listOut);
    const mine = all.find((p) => p.id === "project-folders");
    if (!mine) {
      throw new Error(`plugin not listed after install (${sourceLabel}): ${JSON.stringify(all.map((p) => p.id))}`);
    }
    if (mine.status !== "running") {
      try { bbCli("bb plugin logs", "plugin", "logs", mine.id); } catch {}
      throw new Error(`expected plugin status "running", got "${mine.status}": ${JSON.stringify(mine)}`);
    }
    console.log(`✔ plugin running (${sourceLabel}): ${mine.id}@${mine.version}`);
    bbCli(`bb plugin remove (${sourceLabel})`, "plugin", "remove", mine.id, "--yes");
    const after = parsePlugins(bbCli(`bb plugin list post-remove (${sourceLabel})`, "plugin", "list", "--json"));
    if (after.some((p) => p.id === mine.id)) {
      throw new Error(`plugin ${mine.id} still listed after remove (${sourceLabel})`);
    }
  };

  verifyInstall("clean-clone path", `path:${cloneDir}`);

  if (verifyRemoteGit && repoUrl && repoRef) {
    verifyInstall("remote git", `git:${repoUrl}@${repoRef}`);
  }

  console.log("✔ clean BB smoke test passed");
} finally {
  if (server?.pid) {
    if (win) {
      spawnSync("taskkill", ["/PID", String(server.pid), "/T", "/F"], { stdio: "ignore" });
    } else {
      try { process.kill(-server.pid, "SIGTERM"); } catch {}
      await new Promise((r) => setTimeout(r, 1000));
      try { process.kill(-server.pid, "SIGKILL"); } catch {}
    }
  }
  try { rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 }); } catch {}
}
process.exit(0);
