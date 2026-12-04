import { describe, expect, it } from "vitest";
import type { AgentProfile } from "./profile";
import {
  holdFromLimit,
  isHeld,
  isLimitError,
  parseResetAt,
  pickPoolProfile,
} from "./accountLimit";

const profile = (
  id: string,
  agent = "claude",
  enabled = true,
): AgentProfile => ({
  id,
  agent,
  label: id,
  enabled,
  environment: [],
  configDir: null,
  dataDir: null,
  hermesProfile: null,
  customProgram: null,
  customArgs: [],
  lastVerifiedAt: null,
  accountLabel: null,
  accountCheckedAt: null,
  managedPaths: false,
});

describe("isLimitError", () => {
  it("recognizes limit and quota failures", () => {
    expect(isLimitError("429 Too Many Requests")).toBe(true);
    expect(isLimitError("Usage limit reached. Try again in 2 hours.")).toBe(
      true,
    );
    expect(isLimitError("Quota exceeded for this account")).toBe(true);
    expect(isLimitError("out of credits")).toBe(true);
  });

  it("ignores ordinary failures", () => {
    expect(isLimitError("network error")).toBe(false);
    expect(isLimitError("permission denied")).toBe(false);
    expect(isLimitError(null)).toBe(false);
  });
});

describe("parseResetAt", () => {
  const now = Date.parse("2026-01-01T10:00:00Z");

  it("reads a duration", () => {
    expect(parseResetAt("try again in 2 hours 30 minutes", now)).toBe(
      now + 2.5 * 60 * 60 * 1000,
    );
    expect(parseResetAt("retry in 20m", now)).toBe(now + 20 * 60 * 1000);
  });

  it("reads a local time and rolls to tomorrow when it has passed", () => {
    const evening = Date.parse("2026-01-01T20:00:00");
    const until = parseResetAt("resets at 3:00 PM", evening);
    expect(new Date(until).getHours()).toBe(15);
    expect(until).toBeGreaterThan(evening);
  });

  it("reads an ISO timestamp", () => {
    expect(parseResetAt("resets 2026-01-02T03:04:05Z", now)).toBe(
      Date.parse("2026-01-02T03:04:05Z"),
    );
  });

  it("falls back to one hour", () => {
    expect(parseResetAt("usage limit reached", now)).toBe(now + 60 * 60 * 1000);
  });
});

describe("holds and pooled selection", () => {
  it("keeps the reason bounded and the hold current", () => {
    const now = Date.now();
    const hold = holdFromLimit(`usage limit ${"x".repeat(500)}`, now);
    expect(hold.until).toBeGreaterThan(now);
    expect(hold.reason.length).toBeLessThanOrEqual(300);
  });

  it("skips held and disabled accounts and prefers the default", () => {
    const now = Date.now();
    const profiles = [
      profile("a"),
      profile("b"),
      profile("c", "claude", false),
    ];
    const holds = { a: { until: now + 60_000, reason: "limit" } };
    expect(pickPoolProfile(profiles, "claude", holds, now, "b")?.id).toBe("b");
    expect(pickPoolProfile(profiles, "claude", holds, now, "a")?.id).toBe("b");
    expect(isHeld(holds.a, now)).toBe(true);
    expect(isHeld(holds.a, now + 120_000)).toBe(false);
  });

  it("prefers the account with more headroom", () => {
    const now = Date.now();
    const profiles = [profile("a"), profile("b")];
    expect(
      pickPoolProfile(profiles, "claude", {}, now, "a", {
        a: { status: "ready", windows: [{ usedPercent: 90 }] },
        b: { status: "ready", windows: [{ usedPercent: 20 }] },
      })?.id,
    ).toBe("b");
    expect(
      pickPoolProfile(profiles, "claude", {}, now, "a", {
        a: { status: "ready", windows: [{ usedPercent: 10 }] },
        b: { status: "ready", windows: [{ usedPercent: 12 }] },
      })?.id,
    ).toBe("a");
    expect(
      pickPoolProfile(profiles, "claude", {}, now, "a", {
        a: { status: "ready", windows: [{ usedPercent: 100 }] },
        b: { status: "ready", windows: [{ usedPercent: 100 }] },
      }),
    ).toBeNull();
  });
});
