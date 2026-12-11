import { showPluginError } from "../../../shared/ui/notify";
import { machineKey, resolveMachineStyle } from "../../../../preferences";
import { usePrefs } from "../../../../prefs-store";

export function useMachineItems() {
  const { prefs, items, saveItem, savePrefs } = usePrefs();
  const isHidden = (hostId: string) =>
    items[machineKey(hostId)]?.hidden === true;
  return {
    prefs,
    items,
    isHidden,
    look: (hostId: string) => resolveMachineStyle({ prefs, items, hostId }),
    toggleHidden: (hostId: string) => {
      const key = machineKey(hostId);
      void saveItem(key, {
        ...items[key],
        hidden: isHidden(hostId) ? undefined : true,
      }).catch((e) => showPluginError(e));
    },
    saveOrder: (machineOrder: string[]) =>
      savePrefs({ ...prefs, view: { ...prefs.view, machineOrder } }),
  };
}
