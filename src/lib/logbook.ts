/* =========================================================
   LOGBOOK — live link to the newest published posts
   ---------------------------------------------------------
   The Logbook (https://logbooks.vercel.app) stores its posts
   in Supabase. Published posts are readable with the project's
   public anon key (the same key logbooks.vercel.app ships to
   every visitor; row-level security keeps drafts hidden), so
   this site reads the newest entries straight from the source.

   Realtime:
   - push: a Supabase Realtime socket listens for changes on
     `posts` and re-reads the feed the moment one lands.
     Realtime is switched on for the `posts` table in the
     Logbook's Supabase project (publication supabase_realtime).
     If it is ever switched off, the server declines and the
     socket closes quietly.
   - a slow poll (~1.5 KB) stays on as a safety net.
========================================================= */
import { UNCHANGED, useLiveSync, type LiveLoader, type LiveWatcher } from "./liveSync";

export const LOGBOOK_URL = "https://logbooks.vercel.app";

const PROJECT = "wzvsnledzfkinwzjdfuv.supabase.co";
const API = `https://${PROJECT}/rest/v1`;
const REALTIME = `wss://${PROJECT}/realtime/v1/websocket`;
const ANON_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Ind6dnNubGVkemZraW53empkZnV2Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE5NDEwOTUsImV4cCI6MjA5NzUxNzA5NX0.MtQOtaprrAoyj5S3FPOhtNX5CJM0TSKILqJ9O9UIeHA";

export const postUrl = (slug: string) => `${LOGBOOK_URL}/post/${slug}`;

export type LogEntry = {
  slug: string;
  title: string;
  publishedAt: number;
  category: { name: string; slug: string } | null;
};

export type LogbookData = { total: number; entries: LogEntry[] };

type Row = {
  slug: string;
  title: string;
  published_at: string | null;
  category: { name: string; slug: string } | null;
};

export async function fetchLogbook(signal: AbortSignal, limit = 5): Promise<LogbookData> {
  const q = new URLSearchParams({
    select: "slug,title,published_at,category:categories(name,slug)",
    status: "eq.published",
    order: "published_at.desc",
    limit: String(limit),
  });
  const res = await fetch(`${API}/posts?${q}`, {
    headers: { apikey: ANON_KEY, Prefer: "count=exact" },
    cache: "no-store",
    signal,
  });
  if (!res.ok) throw new Error(`Logbook feed: HTTP ${res.status}`);
  const rows = (await res.json()) as Row[];
  // Content-Range: 0-4/25  ->  25 published posts in total
  const total = Number(res.headers.get("content-range")?.split("/")[1]) || rows.length;
  return {
    total,
    entries: rows.map((r) => ({
      slug: r.slug,
      title: r.title,
      publishedAt: r.published_at ? Date.parse(r.published_at) || 0 : 0,
      category: r.category,
    })),
  };
}

const signature = (d: LogbookData) => `${d.total}|${d.entries.map((e) => `${e.slug}@${e.publishedAt}:${e.title}`).join("|")}`;

/** The payload is tiny (5 rows), so each tick simply re-reads it. */
const loadLogbook: LiveLoader<LogbookData> = async (signal, prev) => {
  const next = await fetchLogbook(signal);
  return prev && signature(prev) === signature(next) ? UNCHANGED : next;
};

/** Supabase Realtime push (Phoenix channel protocol over a plain WebSocket). */
const watchPosts: LiveWatcher = (onChange) => {
  let ws: WebSocket | null = null;
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  let attempts = 0;
  let ref = 0;
  const send = (msg: object) => ws?.readyState === WebSocket.OPEN && ws.send(JSON.stringify({ ...msg, ref: String(++ref) }));

  const connect = () => {
    if (stopped) return;
    ws = new WebSocket(`${REALTIME}?apikey=${ANON_KEY}&vsn=1.0.0`);
    ws.onopen = () => {
      attempts = 0;
      send({
        topic: "realtime:logbook-posts",
        event: "phx_join",
        join_ref: "1",
        payload: {
          config: { broadcast: { self: false }, presence: { key: "" }, private: false, postgres_changes: [{ event: "*", schema: "public", table: "posts" }] },
          access_token: ANON_KEY,
        },
      });
      heartbeat = setInterval(() => send({ topic: "phoenix", event: "heartbeat", payload: {} }), 25_000);
    };
    ws.onmessage = (e) => {
      let msg: { event?: string; payload?: { status?: string } };
      try {
        msg = JSON.parse(String(e.data));
      } catch {
        return;
      }
      if (msg.event === "postgres_changes") onChange();
      // Realtime not enabled for `posts`: stop here, the poll has it covered
      else if (msg.event === "system" && msg.payload?.status === "error") {
        stopped = true;
        ws?.close();
      }
    };
    ws.onclose = () => {
      clearInterval(heartbeat);
      if (!stopped) retry = setTimeout(connect, Math.min(30_000, 1_000 * 2 ** attempts++));
    };
  };

  connect();
  return () => {
    stopped = true;
    clearTimeout(retry);
    clearInterval(heartbeat);
    ws?.close();
  };
};

export const useLogbookFeed = (active: boolean) => useLiveSync(active, loadLogbook, 30_000, watchPosts);
