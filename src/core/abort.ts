/** An `AbortController`, or on native hosts, which have none, a stand-in with the parts loaders use. */
export function abortController(): AbortController {
  if (typeof AbortController !== "undefined") return new AbortController();
  const listeners = new Set<() => void>();
  const signal = {
    aborted: false,
    reason: undefined as unknown,
    onabort: null as (() => void) | null,
    addEventListener(type: string, cb: () => void): void {
      if (type === "abort") listeners.add(cb);
    },
    removeEventListener(type: string, cb: () => void): void {
      if (type === "abort") listeners.delete(cb);
    },
    throwIfAborted(): void {
      if (signal.aborted) throw signal.reason;
    },
  };
  const abort = (reason: unknown = Object.assign(new Error("This operation was aborted"), { name: "AbortError" })): void => {
    if (signal.aborted) return;
    signal.aborted = true;
    signal.reason = reason;
    signal.onabort?.();
    for (const cb of [...listeners]) cb();
    listeners.clear();
  };
  return { signal, abort } as unknown as AbortController;
}
