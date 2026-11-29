/** Compact busy-time label: 12s, 3m, 2h. Null when the tab is not working. */
export function formatElapsed(
  startedAt: number | null,
  now = Date.now(),
): string | null {
  if (startedAt === null) return null;
  const seconds = Math.max(0, Math.floor((now - startedAt) / 1000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  return `${Math.floor(minutes / 60)}h`;
}

/**
 * Precise duration for a turn card, where the exact time is part of the record:
 * `12s`, `2m 14s`, `1h 04m`. `formatElapsed` stays compact because tab badges
 * need it short.
 */
export function formatElapsedMs(durationMs: number): string {
  const seconds = Math.max(0, Math.floor(durationMs / 1000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) {
    const rest = seconds % 60;
    return rest === 0 ? `${minutes}m` : `${minutes}m ${rest}s`;
  }
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0
    ? `${hours}h`
    : `${hours}h ${String(rest).padStart(2, "0")}m`;
}
