export function makeExportQueue(options: {
  run: (id: string) => Promise<void>;
  settled: (id: string) => void;
  failed: (id: string, error: unknown) => void;
  delayMs?: number;
  cooldownMs?: number;
}) {
  const pending = new Map<string, number>();
  const urgentIds = new Set<string>();
  const recent = new Map<string, number>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let armedDue: number | undefined;
  let active: Promise<void> | undefined;
  let stopped = false;
  const delay = options.delayMs ?? 2_000;
  const cooldown = options.cooldownMs ?? 30_000;

  function arm() {
    if (stopped || active || !pending.size) return;
    if (timer) {
      clearTimeout(timer);
      timer = undefined;
      armedDue = undefined;
    }
    let due = Infinity;
    for (const at of pending.values()) {
      if (at < due) due = at;
    }
    armedDue = due;
    timer = setTimeout(
      () => {
        timer = undefined;
        armedDue = undefined;
        const now = Date.now();
        let id: string | undefined;
        for (const [key, at] of pending) {
          if (at <= now) {
            id = key;
            break;
          }
        }
        if (id === undefined) return arm();
        pending.delete(id);
        urgentIds.delete(id);
        active = Promise.resolve()
          .then(() => options.run(id))
          .then(() => {
            if (!pending.has(id)) options.settled(id);
          })
          .catch((error) => {
            options.failed(id, error);
            pending.set(id, Date.now() + Math.max(cooldown, 60_000));
          })
          .finally(() => {
            const next = Date.now() + cooldown;
            recent.set(id, next);
            for (const [key, at] of recent)
              if (at < Date.now()) recent.delete(key);
            if (pending.has(id) && !urgentIds.has(id))
              pending.set(id, Math.max(pending.get(id)!, next));
            active = undefined;
            arm();
          });
      },
      Math.max(0, due - Date.now()),
    );
    timer.unref?.();
  }

  function armIfEarlier(at: number) {
    if (!timer || armedDue === undefined || at < armedDue) arm();
  }

  return {
    enqueue(id: string, opts?: { urgent?: boolean }) {
      if (stopped) return;
      if (opts?.urgent) {
        const now = Date.now();
        urgentIds.add(id);
        const existing = pending.get(id);
        if (existing === undefined || existing > now) {
          pending.set(id, now);
          armIfEarlier(now);
        }
        return;
      }
      if (pending.has(id)) return;
      const at = Math.max(Date.now() + delay, recent.get(id) ?? 0);
      pending.set(id, at);
      armIfEarlier(at);
    },
    async stop() {
      stopped = true;
      if (timer) {
        clearTimeout(timer);
        timer = undefined;
        armedDue = undefined;
      }
      await active;
    },
  };
}
