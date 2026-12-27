import { useEffect, useMemo, useRef, useState } from "react";
import type { SidebarPlace } from "../../tree-data/contract";
import type { useTreeWithThreads } from "../../tree-data";

type Places = Record<string, SidebarPlace>;
type Write = {
  threadIds: string[];
  target: SidebarPlace | null;
  committed?: boolean;
};

export function useSidebarFiling(
  { rpc, data, refresh }: ReturnType<typeof useTreeWithThreads>,
  onError: (error: unknown) => void,
) {
  const saved = data.sidebarPlaces;
  const [writes, setWrites] = useState<Write[]>([]);
  const queue = useRef<Promise<void> | null>(null);

  useEffect(() => {
    const confirmed = (w: Write) =>
      w.committed &&
      w.threadIds.every(
        (id) =>
          saved[id]?.kind === w.target?.kind && saved[id]?.id === w.target?.id,
      );
    if (writes.some(confirmed))
      setWrites((old) => old.filter((w) => !confirmed(w)));
  }, [saved, writes]);

  const targets = useMemo(() => {
    if (!writes.length) return saved;
    const result = { ...saved };
    for (const write of writes) {
      for (const id of write.threadIds) {
        if (write.target) result[id] = write.target;
        else delete result[id];
      }
    }
    return result;
  }, [saved, writes]);

  const file = (
    threadIds: string[],
    target: SidebarPlace | null,
    after?: () => Promise<void>,
  ) => {
    const write = { threadIds, target };
    if (threadIds.length) {
      setWrites((old) => [...old, write]);
    }
    const run = async () => {
      try {
        if (threadIds.length) {
          await rpc.call("sidebar_place", write);
          const replaced = new Set(threadIds);
          setWrites((old) =>
            old.flatMap((w) => {
              if (w === write) return [{ ...w, committed: true }];
              if (!w.committed) return [w];
              const remaining = w.threadIds.filter((id) => !replaced.has(id));
              return remaining.length ? [{ ...w, threadIds: remaining }] : [];
            }),
          );
        }
        await after?.();
      } catch (error) {
        setWrites((old) => old.filter((w) => w !== write));
        onError(error);
      } finally {
        refresh();
      }
    };
    const next = queue.current ? queue.current.then(run) : run();
    queue.current = next;
    void next.finally(() => {
      if (queue.current === next) queue.current = null;
    });
  };

  return { targets, file };
}
