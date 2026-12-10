import type { PluginRpcHandlers } from "@get-bb/plugin-sdk";
import { machineExecutionRpc } from "../contract";
import type { makeMachineExecution } from "./services/machine-execution";

export { machineExecutionRpc };
export { makeMachineExecution } from "./services/machine-execution";

export function machineExecutionHandlers(
  service: Pick<ReturnType<typeof makeMachineExecution>, "launchRead">,
): PluginRpcHandlers<typeof machineExecutionRpc> {
  return { execution_launch_read: service.launchRead };
}
