import { defineRpcContract } from "@get-bb/plugin-sdk";
import { z } from "zod";

/**
 * A crash in one of the plugin's UI surfaces, sent from the browser so it
 * lands in the plugin log (`bb plugin logs project-folders`). Without it a
 * crash on a phone leaves nothing to read: BB only prints it to the browser
 * console, which a phone does not show.
 */
export const clientErrorRpc = defineRpcContract({
  client_error_report: {
    input: z.object({
      surface: z.string().max(100),
      message: z.string().max(2_000),
      stack: z.string().max(8_000).optional(),
      componentStack: z.string().max(8_000).optional(),
      userAgent: z.string().max(500).optional(),
      url: z.string().max(500).optional(),
    }),
    output: z.object({ logged: z.boolean() }),
  },
});
