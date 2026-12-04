import type { AgentProfile } from "./profile";

/** A held account remembers only the current limit: when it clears and why. */
export type AccountHold = {
  until: number;
  reason: string;
};

const LIMIT_PATTERN =
  /(rate.?limit|usage.?limit|quota|out of (?:usage|credits)|exceeded.*limit|limit reached|too many requests|429|credits? (?:are )?(?:used up|exhausted))/i;

const MAX_REASON = 300;
const MIN_HOLD_MS = 60_000;
const MAX_HOLD_MS = 8 * 24 * 60 * 60 * 1000;
const DEFAULT_HOLD_MS = 60 * 60 * 1000;

export function isLimitError(text: string | null | undefined): boolean {
  return Boolean(text && LIMIT_PATTERN.test(text));
}

export function isHeld(
  hold: AccountHold | undefined,
  now = Date.now(),
): boolean {
  return Boolean(hold && hold.until > now);
}

function clampUntil(until: number, now: number): number {
  if (!Number.isFinite(until)) return now + DEFAULT_HOLD_MS;
  return Math.min(now + MAX_HOLD_MS, Math.max(now + MIN_HOLD_MS, until));
}

const DURATION_UNIT_MS: Record<string, number> = {
  d: 86_400_000,
  day: 86_400_000,
  days: 86_400_000,
  h: 3_600_000,
  hr: 3_600_000,
  hrs: 3_600_000,
  hour: 3_600_000,
  hours: 3_600_000,
  m: 60_000,
  min: 60_000,
  mins: 60_000,
  minute: 60_000,
  minutes: 60_000,
};

function durationFromText(text: string): number | null {
  const match = text.match(
    /(?:in|after)\s+((?:\d+\s*(?:days?|d|hours?|hrs?|hr|h|minutes?|mins?|min|m)\s*)+)/i,
  );
  if (!match?.[1]) return null;
  let total = 0;
  for (const part of match[1].matchAll(
    /(\d+)\s*(days?|d|hours?|hrs?|hr|h|minutes?|mins?|min|m)/gi,
  )) {
    total += Number(part[1]) * (DURATION_UNIT_MS[part[2].toLowerCase()] ?? 0);
  }
  return total > 0 ? total : null;
}

function timeFromText(text: string, now: number): number | null {
  const match = text.match(
    /(?:resets?(?:\s+at)?|until|try again at|at)\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i,
  );
  if (!match) return null;
  let hour = Number(match[1]);
  const minute = Number(match[2] ?? "0");
  const meridiem = match[3]?.toLowerCase();
  if (meridiem === "pm" && hour < 12) hour += 12;
  if (meridiem === "am" && hour === 12) hour = 0;
  if (hour > 23 || minute > 59) return null;
  const date = new Date(now);
  date.setSeconds(0, 0);
  date.setHours(hour, minute, 0, 0);
  let until = date.getTime();
  if (until <= now) until += 86_400_000;
  return until;
}

function isoFromText(text: string): number | null {
  const match = text.match(
    /(\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2})?(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?)/,
  );
  if (!match) return null;
  const parsed = Date.parse(match[1].replace(" ", "T"));
  return Number.isFinite(parsed) ? parsed : null;
}

/** Best-effort reset time from a harness error; one hour when it says nothing. */
export function parseResetAt(text: string, now = Date.now()): number {
  const duration = durationFromText(text);
  if (duration !== null) return clampUntil(now + duration, now);
  const iso = isoFromText(text);
  if (iso !== null) return clampUntil(iso, now);
  const time = timeFromText(text, now);
  if (time !== null) return clampUntil(time, now);
  return clampUntil(now + DEFAULT_HOLD_MS, now);
}

export function holdFromLimit(text: string, now = Date.now()): AccountHold {
  return {
    until: parseResetAt(text, now),
    reason: text.replace(/\s+/g, " ").trim().slice(0, MAX_REASON),
  };
}

export type UsageSnapshot = {
  status?: string;
  windows?: { usedPercent: number }[];
};

function usageScore(
  profile: AgentProfile,
  usage: Record<string, UsageSnapshot>,
): number {
  const snapshot = usage[profile.id];
  if (snapshot?.status !== "ready") return 50;
  const windows = snapshot.windows;
  if (!windows || windows.length === 0) return 50;
  return Math.max(...windows.map((window) => window.usedPercent));
}

/**
 * The enabled account with the most headroom: held and full accounts are
 * skipped, and the default setup wins an otherwise close choice.
 */
export function pickPoolProfile(
  profiles: readonly AgentProfile[],
  agent: string,
  holds: Record<string, AccountHold>,
  now = Date.now(),
  defaultId?: string | null,
  usage: Record<string, UsageSnapshot> = {},
): AgentProfile | null {
  const candidates = profiles.filter(
    (profile) =>
      profile.enabled &&
      profile.agent === agent &&
      !isHeld(holds[profile.id], now) &&
      usageScore(profile, usage) < 100,
  );
  if (candidates.length === 0) return null;
  const ranked = candidates
    .map((profile) => ({ profile, score: usageScore(profile, usage) }))
    .sort((a, b) => a.score - b.score);
  const best = ranked[0];
  if (!best) return null;
  const preferred = defaultId
    ? ranked.find(
        (entry) =>
          entry.profile.id === defaultId && entry.score <= best.score + 5,
      )
    : undefined;
  return (preferred ?? best).profile;
}
