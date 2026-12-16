import type { Prefs } from "./preferences";
import { usePrefs } from "./prefs-store";

type ChatList = Prefs["chatList"];

/** Chat list settings, shared by every device through the plugin server. */
export function useChatSettings() {
  const { prefs, savePrefs } = usePrefs();
  return [
    prefs.chatList,
    (patch: Partial<ChatList>) =>
      void savePrefs({
        ...prefs,
        chatList: { ...prefs.chatList, ...patch },
      }).catch(() => undefined),
  ] as const;
}
