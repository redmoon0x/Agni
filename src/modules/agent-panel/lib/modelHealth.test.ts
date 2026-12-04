import { describe, expect, it } from "vitest";
import { isModelPaused, nextModelHealth } from "./modelHealth";

const NOW = 1_800_000_000_000;
const MINUTE = 60_000;

describe("model health", () => {
  it("does not pause on the first failure", () => {
    const entry = nextModelHealth(undefined, false, NOW);
    expect(entry).toEqual({
      failures: 1,
      pausedUntil: 0,
      lastFailureAt: NOW,
    });
    expect(isModelPaused(entry ?? undefined, NOW)).toBe(false);
  });

  it("pauses for ten minutes on the second failure and doubles after", () => {
    const second = nextModelHealth(
      { failures: 1, pausedUntil: 0, lastFailureAt: NOW - MINUTE },
      false,
      NOW,
    );
    expect(second?.pausedUntil).toBe(NOW + 10 * MINUTE);
    const third = nextModelHealth(second ?? undefined, false, NOW);
    expect(third?.pausedUntil).toBe(NOW + 20 * MINUTE);
    expect(isModelPaused(third ?? undefined, NOW)).toBe(true);
  });

  it("caps the pause at two hours and clears on success", () => {
    let entry = { failures: 1, pausedUntil: 0, lastFailureAt: NOW };
    for (let index = 0; index < 12; index += 1) {
      entry = nextModelHealth(entry, false, NOW) ?? entry;
    }
    expect(entry.pausedUntil - NOW).toBe(2 * 60 * MINUTE);
    expect(nextModelHealth(entry, true, NOW)).toBeNull();
  });
});
