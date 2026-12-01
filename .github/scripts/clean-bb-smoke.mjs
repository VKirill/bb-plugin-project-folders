#!/usr/bin/env node
// Clean BB smoke check for GitHub Actions (ubuntu-latest, macos-latest, windows-latest).
// Starts an isolated bb-server with a fresh HOME & data-dir, installs this plugin via
// `bb plugin install git:<repo>@<ref> --yes`, verifies status === "running", removes it,
// and cleans up the entire process tree.
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import os from "node:os";
import path from "node:path";

const bbVersion = process.env.BB_APP_VERSION || "0.50.1";
const repoUrl = process.env.PLUGIN_REPO_URL;
const repoRef = process.env.PLUGIN_REPO_REF;
if (!repoUrl || !repoRef) {
  console.error("PLUGIN_REPO_URL and PLUGIN_REPO_REF are required");
  process.exit(2);
}

const win = process.platform === "win32";
const baseTmp = process.env.RUNNER_TEMP || os.tmpdir();
const work = mkdtempSync(path.join(baseTmp, "clean-bb-smoke-"));
const appDir = path.join(work, "bb-app");
const homeDir = path.join(work, "bb-home");
const dataDir = path.join(work, "bb-data");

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
  run(`install bb-app@${bbVersion}`, "npm", ["install", "--prefix", appDir, `bb-app@${bbVersion}`, "--no-audit", "--no-fund"], cleanEnv);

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
  const source = `git:${repoUrl}@${repoRef}`;
  bbCli(`bb plugin install ${source}`, "plugin", "install", source, "--yes");

  const listOut = bbCli("bb plugin list", "plugin", "list", "--json");
  const all = parsePlugins(listOut);
  const repoSlug = repoUrl.replace(/\.git$/, "");
  const mine = all.find((p) => String(p.source ?? "").includes(repoSlug) || p.id === "project-folders");
  if (!mine) {
    throw new Error(`plugin not listed after install: ${JSON.stringify(all.map((p) => p.id))}`);
  }
  if (mine.status !== "running") {
    try { bbCli("bb plugin logs", "plugin", "logs", mine.id); } catch {}
    throw new Error(`expected plugin status "running", got "${mine.status}": ${JSON.stringify(mine)}`);
  }
  console.log(`✔ plugin running: ${mine.id}@${mine.version}`);

  bbCli("bb plugin remove", "plugin", "remove", mine.id, "--yes");
  const after = parsePlugins(bbCli("bb plugin list (post-remove)", "plugin", "list", "--json"));
  if (after.some((p) => p.id === mine.id)) {
    throw new Error(`plugin ${mine.id} still listed after remove`);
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
