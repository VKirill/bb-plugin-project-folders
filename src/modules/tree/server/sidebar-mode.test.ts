import { createFakePluginHost } from "@get-bb/plugin-sdk/testing";
import { expect, it } from "vitest";
import { defaultPrefs } from "../../../../preferences";
import plugin from "../../../../server";

it("persists sidebar mode without overwriting preferences, even with a later full preference save", async () => {
  let host = createFakePluginHost({ pluginId: "project-folders" });
  await plugin(host.bb);
  try {
    const call = host.harness.behavior.callRpc;
    expect(await call("sidebar_mode_get", null)).toEqual({ mode: "tree" });

    const prefs = { ...defaultPrefs, view: { ...defaultPrefs.view, indent: 24 } };
    const items = { "p:hidden": { hidden: true } };
    await call("prefs_save", { prefs, items });
    expect(await call("sidebar_mode_set", { mode: "chats" })).toEqual({ mode: "chats" });
    expect(await call("prefs_get", null)).toEqual({ prefs, items, stored: true });

    await call("prefs_save", { prefs: defaultPrefs });
    await expect(call("sidebar_mode_set", { mode: "invalid" })).rejects.toThrow();
    host = await host.harness.lifecycle.reload(plugin);
    expect(await host.harness.behavior.callRpc("sidebar_mode_get", null)).toEqual({ mode: "chats" });
    expect(await host.harness.behavior.callRpc("prefs_get", null)).toEqual({
      prefs: defaultPrefs, items, stored: true,
    });
  } finally {
    await host.harness.lifecycle.dispose();
  }
});
