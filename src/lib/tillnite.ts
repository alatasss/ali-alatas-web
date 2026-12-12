/* =========================================================
   TILLNITE STUDIO — live link to the library's shelf
   ---------------------------------------------------------
   Tillnite (https://tillnite-studio.web.app) keeps its catalog
   in Firestore. The `books` collection is publicly readable,
   so this site reads the very same shelf over Firestore's
   REST API: no SDK, no API key, no copy of the data.

   Realtime, cheap on Firestore reads:
   - push: a Firestore listener on the single most recently
     updated book. Tillnite bumps `updatedAt` whenever a loan
     is approved, a book is returned, added or edited, so the
     listener fires the instant the shelf changes (1 read).
     The SDK is loaded lazily, only once the section shows up.
   - on every push/poll we check a tiny fingerprint ("how many
     books?" + newest `updatedAt`, ~2 reads) and only re-pull
     the shelf when it changed, with a field mask (~10 KB).
   - a slow poll stays on as a safety net (e.g. deletions).
========================================================= */
import { UNCHANGED, useLiveSync, type LiveLoader, type LiveWatcher } from "./liveSync";

export const TILLNITE_URL = "https://tillnite-studio.web.app";

const DB = "https://firestore.googleapis.com/v1/projects/tillnite-studio/databases/(default)/documents";

/** Loan period used by Tillnite when a request is approved. */
export const LOAN_DAYS = 15;

export type MoodKey = "midnight-theory" | "16-after-office" | "every-wake-up" | "transit-transit";

/** Tillnite's four reading moods, in its own order and wording. */
export const MOODS: { key: MoodKey; label: string; short: string }[] = [
  { key: "midnight-theory", label: "Midnight Theory", short: "Philosophy & deep thought" },
  { key: "16-after-office", label: "After Office", short: "Light reads & skills" },
  { key: "every-wake-up", label: "Every Wake Up", short: "Spiritual & habits" },
  { key: "transit-transit", label: "Transit", short: "Travel & science" },
];

export const moodUrl = (key: MoodKey) => `${TILLNITE_URL}/catalog?cat=${key}`;
export const bookUrl = (id: string) => `${TILLNITE_URL}/catalog/${id}`;

export type ShelfBook = {
  id: string;
  title: string;
  author: string;
  copies: number;
  onLoan: number;
  mood: string;
  createdAt: number;
};

/** Same rule Tillnite uses for its "Available" badge. */
export const isReady = (b: ShelfBook) => (b.copies || 1) - b.onLoan > 0;

export type ShelfStats = {
  total: number;
  ready: number;
  out: number;
  moods: Record<MoodKey, { count: number; free: number }>;
  fresh: ShelfBook[];
};

export function shelfStats(books: ShelfBook[], freshCount = 3): ShelfStats {
  const moods = Object.fromEntries(MOODS.map((m) => [m.key, { count: 0, free: 0 }])) as ShelfStats["moods"];
  let ready = 0;
  let out = 0;
  for (const b of books) {
    const ok = isReady(b);
    if (ok) ready++;
    out += b.onLoan;
    const m = moods[b.mood as MoodKey];
    if (m) {
      m.count++;
      if (ok) m.free++;
    }
  }
  const fresh = [...books].sort((a, b) => b.createdAt - a.createdAt).slice(0, freshCount);
  return { total: books.length, ready, out, moods, fresh };
}

/* ---------- Firestore REST plumbing ---------- */
type FsValue = { stringValue?: string; integerValue?: string; doubleValue?: number; timestampValue?: string };
type FsDoc = { name: string; fields?: Record<string, FsValue> };

const str = (v?: FsValue) => v?.stringValue ?? "";
const num = (v?: FsValue) => Number(v?.integerValue ?? v?.doubleValue ?? v?.stringValue ?? 0) || 0;
const time = (v?: FsValue) => (v?.timestampValue ? Date.parse(v.timestampValue) || 0 : 0);

function toBook(d: FsDoc): ShelfBook {
  const f = d.fields ?? {};
  return {
    id: d.name.slice(d.name.lastIndexOf("/") + 1),
    title: str(f.title),
    author: str(f.author),
    copies: num(f.copies),
    onLoan: num(f.onLoan),
    mood: str(f.categoryKey),
    createdAt: time(f.createdAt),
  };
}

const FIELDS = ["title", "author", "copies", "onLoan", "categoryKey", "createdAt"];

async function getJson<T>(url: string, signal: AbortSignal, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method: body ? "POST" : "GET",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
    signal,
  });
  if (!res.ok) throw new Error(`Tillnite shelf: HTTP ${res.status}`);
  return res.json() as Promise<T>;
}

export async function fetchShelf(signal: AbortSignal): Promise<ShelfBook[]> {
  const books: ShelfBook[] = [];
  let pageToken = "";
  do {
    const q = new URLSearchParams({ pageSize: "300" });
    FIELDS.forEach((f) => q.append("mask.fieldPaths", f));
    if (pageToken) q.set("pageToken", pageToken);
    const page = await getJson<{ documents?: FsDoc[]; nextPageToken?: string }>(`${DB}/books?${q}`, signal);
    (page.documents ?? []).forEach((d) => books.push(toBook(d)));
    pageToken = page.nextPageToken ?? "";
  } while (pageToken);
  return books;
}

/** ~2 reads: book count + newest updatedAt. Changes whenever the shelf does. */
export async function fetchShelfFingerprint(signal: AbortSignal): Promise<string> {
  const [latest, count] = await Promise.all([
    getJson<{ document?: FsDoc }[]>(`${DB}:runQuery`, signal, {
      structuredQuery: {
        from: [{ collectionId: "books" }],
        select: { fields: [{ fieldPath: "updatedAt" }] },
        orderBy: [{ field: { fieldPath: "updatedAt" }, direction: "DESCENDING" }],
        limit: 1,
      },
    }),
    getJson<{ result?: { aggregateFields?: { n?: FsValue } } }[]>(`${DB}:runAggregationQuery`, signal, {
      structuredAggregationQuery: {
        structuredQuery: { from: [{ collectionId: "books" }] },
        aggregations: [{ alias: "n", count: {} }],
      },
    }),
  ]);
  const stamp = latest[0]?.document?.fields?.updatedAt?.timestampValue ?? "";
  const n = count[0]?.result?.aggregateFields?.n?.integerValue ?? "";
  return `${n}|${stamp}`;
}

/* ---------- live hook ---------- */
export type ShelfData = { fingerprint: string; books: ShelfBook[] };

const loadShelf: LiveLoader<ShelfData> = async (signal, prev) => {
  const fingerprint = await fetchShelfFingerprint(signal);
  if (prev && prev.fingerprint === fingerprint) return UNCHANGED;
  return { fingerprint, books: await fetchShelf(signal) };
};

/** Firestore push: fires whenever the most recently updated book changes. */
const watchShelf: LiveWatcher = (onChange) => {
  let stopped = false;
  let unsubscribe: (() => void) | undefined;
  (async () => {
    const [{ getApps, initializeApp }, fs] = await Promise.all([import("firebase/app"), import("firebase/firestore")]);
    if (stopped) return;
    // public, read-only access: the projectId is all the listener needs
    const app = getApps().find((a) => a.name === "tillnite") ?? initializeApp({ projectId: "tillnite-studio" }, "tillnite");
    const newest = fs.query(fs.collection(fs.getFirestore(app), "books"), fs.orderBy("updatedAt", "desc"), fs.limit(1));
    let first = true;
    unsubscribe = fs.onSnapshot(
      newest,
      () => {
        if (first) first = false; // initial state: the first load already has it
        else onChange();
      },
      () => {} // listener refused: the poll keeps the shelf fresh
    );
  })().catch(() => {});
  return () => {
    stopped = true;
    unsubscribe?.();
  };
};

/** Keeps the Tillnite shelf in sync while `active` (see liveSync.ts). */
export const useTillniteShelf = (active: boolean) => useLiveSync(active, loadShelf, 30_000, watchShelf);
