// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, waitFor } from "@testing-library/react";
import { renderSlot } from "@get-bb/plugin-sdk/testing/app";
import { crashReport, guardSlot } from "./ui/slot-guard";
import { createClientErrorReporter } from "./server/report";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function Boom(): never {
  throw new TypeError("undefined is not an object (evaluating 'x.y')");
}

describe("guarded composer surfaces", () => {
  it("render nothing on a crash and send the crash to the server", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const reports: unknown[] = [];
    const view = renderSlot(
      { id: "guarded", component: guardSlot("composer:test", Boom) },
      {},
      {
        rpc: {
          client_error_report: (input: unknown) => {
            reports.push(input);
            return { logged: true };
          },
        },
      },
    );
    await waitFor(() => expect(reports).toHaveLength(1));
    expect(view.container.textContent).toBe("");
    expect(reports[0]).toMatchObject({
      surface: "composer:test",
      message: "TypeError: undefined is not an object (evaluating 'x.y')",
    });
    expect((reports[0] as { componentStack?: string }).componentStack).toMatch(
      /Boom/,
    );
  });

  it("leave a working surface untouched", () => {
    const Fine = () => <span>section</span>;
    const view = renderSlot(
      { id: "guarded", component: guardSlot("composer:test", Fine) },
      {},
      { rpc: { client_error_report: () => ({ logged: true }) } },
    );
    expect(view.container.textContent).toBe("section");
  });

  it("trim a report to the limits the server accepts", () => {
    const report = crashReport("s".repeat(300), new Error("m".repeat(5000)), {
      componentStack: "c".repeat(20_000),
    });
    expect(report.surface).toHaveLength(100);
    expect(report.message.length).toBeLessThanOrEqual(2_000);
    expect(report.componentStack).toHaveLength(8_000);
  });
});

describe("the server side of crash reports", () => {
  it("logs the crash with its stacks", () => {
    const lines: string[] = [];
    const report = createClientErrorReporter((m) => lines.push(m));
    expect(
      report({
        surface: "composer:project-chip",
        message: "TypeError: boom",
        stack: "at f (app.js:1:2)",
        componentStack: "\n at ComposerProjectChip",
        userAgent: "iPhone",
      }),
    ).toEqual({ logged: true });
    expect(lines[0]).toContain(
      "UI crash in composer:project-chip: TypeError: boom",
    );
    expect(lines[0]).toContain("at f (app.js:1:2)");
    expect(lines[0]).toContain("at ComposerProjectChip");
    expect(lines[0]).toContain("userAgent: iPhone");
  });

  it("stops logging a crash loop after 20 reports a minute", () => {
    let now = 0;
    const lines: string[] = [];
    const report = createClientErrorReporter(
      (m) => lines.push(m),
      () => now,
    );
    const one = { surface: "s", message: "m" };
    for (let i = 0; i < 25; i++) report(one);
    expect(lines).toHaveLength(20);
    expect(report(one)).toEqual({ logged: false });
    now = 60_000;
    expect(report(one)).toEqual({ logged: true });
  });
});
