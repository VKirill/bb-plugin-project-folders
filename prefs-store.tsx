import {
  useCallback,
  useEffect,
  useRef,
  useSyncExternalStore,
} from "react";
import { experimental_useRpcQuery, useRpc } from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "./server";
import {
  defaultPrefs,
  isEmptyItem,
  parseItemStyles,
  parsePrefs,
  type ItemStyle,
  type ItemStyles,
  type Prefs,
} from "./preferences";
import { parseSettings } from "./chat-list";
import { treeReadRpc } from "./src/modules/tree-data/contract";
import { pfDebug } from "./src/shared/ui/debug-log";

type OptimisticState = {
  base: unknown;
  prefs: Prefs;
  items: ItemStyles;
} | null;

let optimistic: OptimisticState = null;
const listeners = new Set<() => void>();
const setOptimistic = (next: OptimisticState) => {
  optimistic = next;
  for (const listener of listeners) listener();
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** Chat list settings used to live in this browser only (before 0.4.0). */
const legacyKey = "project-folders:chat-list";

/** Strip undefined keys recursively so BB RPC strict JSON validation never rejects cleared optional fields. */
const stripUndefined = <T,>(value: T): T =>
  JSON.parse(JSON.stringify(value)) as T;

export function usePrefs() {
  const rpc = useRpc<typeof rpcContract>();
  const query = experimental_useRpcQuery({
    contract: treeReadRpc,
    method: "prefs_get",
    input: null,
  });
  const pending = useSyncExternalStore(
    subscribe,
    () => optimistic,
    () => optimistic,
  );
  const migratedFor = useRef<unknown>(null);

  useEffect(() => {
    if (query.error) {
      pfDebug("prefs", "query error", { error: String(query.error) });
    }
  }, [query.error]);

  useEffect(() => {
    const raw = query.data;
    if (!raw || raw.stored || migratedFor.current === raw) return;
    migratedFor.current = raw;
    let legacy: string | null = null;
    try {
      legacy = localStorage.getItem(legacyKey);
    } catch {}
    if (!legacy) return;
    const basePrefs = parsePrefs(raw.prefs);
    const old = parseSettings(legacy);
    const merged = {
      ...basePrefs,
      chatList: { ...basePrefs.chatList, ...old },
    };
    const items = parseItemStyles(raw.items);
    setOptimistic({ base: raw, prefs: merged, items });
    void rpc.call("prefs_save", { prefs: stripUndefined(merged) }).catch(() => undefined);
  }, [query.data, rpc]);

  const activeOptimistic =
    pending && pending.base === query.data ? pending : null;
  const prefs = activeOptimistic
    ? activeOptimistic.prefs
    : query.data
      ? parsePrefs(query.data.prefs)
      : defaultPrefs;
  const items = activeOptimistic
    ? activeOptimistic.items
    : query.data
      ? parseItemStyles(query.data.items)
      : {};
  const loaded = query.data !== undefined || query.error !== null;

  const currentRef = useRef({ base: query.data, prefs, items });
  currentRef.current = { base: query.data, prefs, items };

  const savePrefs = useCallback(
    async (next: Prefs, nextItems?: ItemStyles) => {
      const prev = optimistic;
      const cur = currentRef.current;
      const cleanPrefs = stripUndefined(next);
      const cleanItems = nextItems ? stripUndefined(nextItems) : undefined;
      setOptimistic({
        base: cur.base,
        prefs: cleanPrefs,
        items: cleanItems ?? cur.items,
      });
      try {
        await rpc.call(
          "prefs_save",
          cleanItems
            ? { prefs: cleanPrefs, items: cleanItems }
            : { prefs: cleanPrefs },
        );
      } catch (e) {
        setOptimistic(prev);
        throw e;
      }
    },
    [rpc],
  );

  const saveItem = useCallback(
    async (key: string, style: ItemStyle | null) => {
      const prev = optimistic;
      const cur = currentRef.current;
      const clean = style ? stripUndefined(style) : null;
      const value = clean && !isEmptyItem(clean) ? clean : null;
      const nextItems = { ...cur.items };
      if (value) nextItems[key] = value;
      else delete nextItems[key];
      setOptimistic({ base: cur.base, prefs: cur.prefs, items: nextItems });
      try {
        await rpc.call("item_style_save", {
          key,
          style: value,
        });
      } catch (e) {
        setOptimistic(prev);
        throw e;
      }
    },
    [rpc],
  );

  return { prefs, items, loaded, savePrefs, saveItem };
}
