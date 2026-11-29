import { describe, expect, it } from "vitest";
import {
  formatElapsed,
  formatElapsedMs,
} from "@/modules/agent-panel/lib/elapsed";

describe("formatElapsed", () => {
  const start = 1_000_000;

  it("returns null without a start", () => {
    expect(formatElapsed(null)).toBeNull();
  });

  it("formats seconds, minutes and hours", () => {
    expect(formatElapsed(start, start + 12_000)).toBe("12s");
    expect(formatElapsed(start, start + 59_999)).toBe("59s");
    expect(formatElapsed(start, start + 60_000)).toBe("1m");
    expect(formatElapsed(start, start + 3 * 60_000 + 20_000)).toBe("3m");
    expect(formatElapsed(start, start + 2 * 3_600_000)).toBe("2h");
  });

  it("never goes negative", () => {
    expect(formatElapsed(start, start - 5_000)).toBe("0s");
  });
});

describe("formatElapsedMs", () => {
  it("carries seconds into minutes for a turn card", () => {
    expect(formatElapsedMs(12_000)).toBe("12s");
    expect(formatElapsedMs(60_000)).toBe("1m");
    expect(formatElapsedMs(134_000)).toBe("2m 14s");
    expect(formatElapsedMs(3_600_000)).toBe("1h");
    expect(formatElapsedMs(3_840_000)).toBe("1h 04m");
  });

  it("never goes negative", () => {
    expect(formatElapsedMs(-5_000)).toBe("0s");
  });
});
