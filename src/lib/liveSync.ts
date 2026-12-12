/* =========================================================
   LIVE SYNC — shared realtime hook for the live widgets
   (Logbook feed, Tillnite shelf).
   - push first: a `watch` subscription (Firestore listener,
     Supabase Realtime socket) pings us the moment the source
     changes, and we re-read right away
   - polling stays on as a safety net (missed pushes, deletes,
     realtime switched off on the backend)
   - only runs while `active` (e.g. its section is on screen),
     pauses in background tabs, re-checks when you come back
     or when the connection returns
   - a loader may answer UNCHANGED to skip a re-render
========================================================= */
import { useEffect, useRef, useState } from "react";

export const UNCHANGED = Symbol("unchanged");

export type LiveStatus = "idle" | "syncing" | "live" | "offline";
export type LiveState<T> = { status: LiveStatus; data: T | null; syncedAt: number | null };
export type LiveLoader<T> = (signal: AbortSignal, prev: T | null) => Promise<T | typeof UNCHANGED>;
/** Subscribes to change pings from the source; returns an unsubscribe function. */
export type LiveWatcher = (onChange: () => void) => () => void;

export function useLiveSync<T>(active: boolean, load: LiveLoader<T>, intervalMs: number, watch?: LiveWatcher): LiveState<T> {
  const [state, setState] = useState<LiveState<T>>({ status: "idle", data: null, syncedAt: null });
  const data = useRef<T | null>(null);
  const loader = useRef(load);
  loader.current = load;
  const watcher = useRef(watch);
  watcher.current = watch;

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    let busy = false;
    let again = false;
    const ctrl = new AbortController();

    const tick = async () => {
      if (cancelled || document.visibilityState === "hidden") return;
      // a push that lands mid-fetch must not be lost: run once more after
      if (busy) {
        again = true;
        return;
      }
      busy = true;
      try {
        if (data.current === null) setState((s) => ({ ...s, status: "syncing" }));
        const next = await loader.current(ctrl.signal, data.current);
        if (cancelled) return;
        if (next !== UNCHANGED) data.current = next as T;
        setState({ status: "live", data: data.current, syncedAt: Date.now() });
      } catch {
        if (!cancelled) setState((s) => ({ ...s, status: "offline" }));
      } finally {
        busy = false;
        if (again && !cancelled) {
          again = false;
          tick();
        }
      }
    };

    tick();
    const timer = setInterval(tick, intervalMs);
    const unwatch = watcher.current?.(tick);
    const onVisible = () => document.visibilityState === "visible" && tick();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", tick);

    return () => {
      cancelled = true;
      ctrl.abort();
      clearInterval(timer);
      unwatch?.();
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", tick);
    };
  }, [active, intervalMs]);

  return state;
}
