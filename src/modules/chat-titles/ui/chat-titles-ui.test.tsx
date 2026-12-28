// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, waitFor } from "@testing-library/react";
import { renderSlot } from "@get-bb/plugin-sdk/testing/app";
import type { PluginAppBuilder, PluginThreadActionRegistration } from "@get-bb/plugin-sdk/app";
import { registerTitleActions } from "./register-title-actions";
import { ChatTitlesSettings } from "./settings";

type Reg = PluginThreadActionRegistration<unknown>;

beforeEach(() => localStorage.setItem("project-folders:language", "ru"));
afterEach(() => {
  cleanup();
  localStorage.clear();
});

function actions() {
  const regs = new Map<string, Reg>();
  registerTitleActions({
    slots: { experimental_threadAction: (reg: Reg) => regs.set(reg.id, reg) },
  } as unknown as PluginAppBuilder);
  return (id: string, data: object) =>
    regs.get(id)!.item({
      thread: { id: "t1", isHidden: false },
      data: { enabled: true, hasModel: true, undo: {}, titles: new Map(), ...data },
    } as never);
}

it("offers naming only when it is on", () => {
  const item = actions();
  expect(item("generate-title", {})?.label).toBe("Назвать по переписке");
  expect(item("generate-title", { enabled: false })).toBeNull();
  expect(item("generate-title", { hasModel: false })).toBeNull();
});

it("offers undo only while the plugin's name is still there", async () => {
  const item = actions();
  const call = vi.fn(async () => ({ title: "Old" }));
  const undo = { t1: "New" };
  const own = item("restore-title", { undo, titles: new Map([["t1", "New"]]), rpc: { call } });
  await own!.run({} as never);
  expect(call).toHaveBeenCalledWith("chat_title_restore", { threadId: "t1" });
  expect(item("restore-title", {})).toBeNull();
  expect(item("restore-title", { undo, titles: new Map([["t1", "Mine"]]) })).toBeNull();
});

it("turns naming on and shows why it stopped", async () => {
  const save = vi.fn((config: unknown) => config);
  const view = renderSlot({ component: ChatTitlesSettings }, {}, {
    rpc: {
      chat_titles_get: () => ({
        config: { enabled: false, model: null },
        undo: {},
        failures: [
          { threadId: "t1", title: "Починить вход", error: "лимит исчерпан", attempts: 3 },
          { threadId: "t2", title: null, error: "x", attempts: 1 },
        ],
      }),
      chat_titles_save: save,
    },
  });
  expect(await view.findByText("лимит исчерпан")).toBeTruthy();
  expect(view.getByText("Попытки остановлены")).toBeTruthy();
  expect(view.getByText("Попыток: 1 из 3")).toBeTruthy();
  fireEvent.click(view.getByRole("switch", { name: "Автоматические названия" }));
  await waitFor(() => expect(save).toHaveBeenCalled());
  expect(save.mock.calls[0]![0]).toEqual({ enabled: true, model: null });
});

vi.mock("@get-bb/plugin-sdk/app", async (load) => {
  const React = await import("react");
  return {
    ...(await load<typeof import("@get-bb/plugin-sdk/app")>()),
    experimental_ProviderModelPicker: ({onChange}: {onChange: (value: object) => void}) => {
      React.useEffect(() => { onChange({providerId:"p", model:"fallback"}); }, []);
      return null;
    },
  };
});

it("keeps the picker fallback as a draft until confirmed", async () => {
  const save = vi.fn((value: unknown) => value);
  const view = renderSlot({component: ChatTitlesSettings}, {}, {rpc:{
    chat_titles_get: () => ({config:{enabled:true, model:{providerId:"p",model:"missing"}},undo:{},failures:[]}),
    chat_titles_save: save,
  }});
  const button = await view.findByRole("button", { name: "Сохранить" });
  expect(save).not.toHaveBeenCalled();
  fireEvent.click(button);
  await waitFor(() => expect(save.mock.calls[0]?.[0]).toEqual({enabled:true,model:{providerId:"p",model:"fallback"}}));
});
