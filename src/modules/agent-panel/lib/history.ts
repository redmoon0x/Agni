import type { HarnessSession } from "@/lib/native";

export type HistoryFilter = {
  query: string;
  harness: string | null;
  /** Restrict to one workspace folder; null shows every project. */
  cwd: string | null;
};

function normalizePath(value: string): string {
  return value
    .replace(/[\\/]+/g, "/")
    .replace(/\/+$/, "")
    .toLowerCase();
}

/**
 * Filter recorded sessions. Matching is on title and folder, case-insensitive,
 * because the title is already the first user prompt and is what people
 * remember; full-text search over message bodies belongs in a separate stream
 * and is not done here.
 */
export function filterSessions(
  sessions: readonly HarnessSession[],
  filter: HistoryFilter,
): HarnessSession[] {
  const needle = filter.query.trim().toLowerCase();
  const cwd = filter.cwd === null ? null : normalizePath(filter.cwd);
  return sessions.filter((session) => {
    if (filter.harness !== null && session.harness !== filter.harness) {
      return false;
    }
    if (cwd !== null) {
      if (session.cwd === null || normalizePath(session.cwd) !== cwd) {
        return false;
      }
    }
    if (needle.length === 0) return true;
    return (
      session.title.toLowerCase().includes(needle) ||
      (session.cwd ?? "").toLowerCase().includes(needle)
    );
  });
}

/**
 * The id an ACP harness needs to reopen one of its recorded sessions.
 *
 * Claude's store names each session file `<uuid>.jsonl`, while its ACP session
 * id is the stem. Handing the path to `session/load` looks for
 * `<path>.jsonl` and fails, so the stem is the only usable id. Other harnesses
 * record their own id, or have no ACP session loading, so they pass through.
 */
export function resumeSessionId(harness: string, id: string): string {
  if (harness !== "claude") return id;
  const name = id.replace(/\\/g, "/").split("/").pop() ?? id;
  return name.endsWith(".jsonl") ? name.slice(0, -".jsonl".length) : name;
}

/** Harnesses present in the list, most frequent first, for the filter chips. */
export function harnessFacets(
  sessions: readonly HarnessSession[],
): { harness: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const session of sessions) {
    counts.set(session.harness, (counts.get(session.harness) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([harness, count]) => ({ harness, count }))
    .sort((a, b) => b.count - a.count || a.harness.localeCompare(b.harness));
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Compact relative time: `now`, `14m`, `3h`, `2d`, `May 4`. */
export function relativeTime(at: number, now = Date.now()): string {
  if (!Number.isFinite(at) || at <= 0) return "";
  const delta = now - at;
  if (delta < MINUTE) return "now";
  if (delta < HOUR) return `${Math.floor(delta / MINUTE)}m`;
  if (delta < DAY) return `${Math.floor(delta / HOUR)}h`;
  if (delta < 30 * DAY) return `${Math.floor(delta / DAY)}d`;
  const date = new Date(at);
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

/** Human byte size for a session file, or empty when the harness has no file. */
export function sessionSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
