/** Current failure state for one harness model; no history is kept. */
export type ModelHealthEntry = {
  /** Consecutive failures since the last success. */
  failures: number;
  /** Epoch ms when the model may be used again; 0 when not paused. */
  pausedUntil: number;
  lastFailureAt: number;
};

export const MODEL_FAILURE_THRESHOLD = 2;

const HARNESS_FAILURE =
  /(rate.?limit|overloaded|authentication|unauthorized|forbidden|api error|connection|timed? ?out|process exited|could not start|model (?:not found|unavailable)|quota|usage limit|5\d\d)/i;

/** Only model/harness failures pause a model; ordinary task failures do not. */
export function isHarnessFailure(text: string | null | undefined): boolean {
  return Boolean(text && HARNESS_FAILURE.test(text));
}
const BASE_PAUSE_MS = 10 * 60 * 1000;
const MAX_PAUSE_MS = 2 * 60 * 60 * 1000;
const FAILURE_WINDOW_MS = 30 * 60 * 1000;

export function isModelPaused(
  entry: ModelHealthEntry | undefined,
  now = Date.now(),
): boolean {
  return Boolean(entry && entry.pausedUntil > now);
}

/**
 * Two consecutive failures pause a model for ten minutes; each further failure
 * doubles that, capped at two hours. Success clears the entry.
 */
export function nextModelHealth(
  entry: ModelHealthEntry | undefined,
  ok: boolean,
  now = Date.now(),
): ModelHealthEntry | null {
  if (ok) return null;
  const prior =
    entry && now - entry.lastFailureAt <= FAILURE_WINDOW_MS
      ? entry.failures
      : 0;
  const failures = prior + 1;
  const pausedUntil =
    failures >= MODEL_FAILURE_THRESHOLD
      ? now +
        Math.min(
          MAX_PAUSE_MS,
          BASE_PAUSE_MS * 2 ** (failures - MODEL_FAILURE_THRESHOLD),
        )
      : 0;
  return { failures, pausedUntil, lastFailureAt: now };
}
