import { describe, expect, it } from "vitest";
import type { HarnessSession } from "@/lib/native";
import {
  filterSessions,
  harnessFacets,
  relativeTime,
  resumeSessionId,
  sessionSize,
} from "@/modules/agent-panel/lib/history";

function session(overrides: Partial<HarnessSession>): HarnessSession {
  return {
    id: "id",
    harness: "pi",
    title: "a session",
    cwd: "D:\\proj",
    updatedAt: 1_700_000_000_000,
    messageCount: 0,
    sizeBytes: 0,
    ...overrides,
  };
}

const sessions: HarnessSession[] = [
  session({
    id: "1",
    harness: "pi",
    title: "Fix the login bug",
    cwd: "D:\\Agni",
  }),
  session({
    id: "2",
    harness: "hermes",
    title: "Rewrite report tone",
    cwd: "D:\\reports",
  }),
  session({
    id: "3",
    harness: "claude",
    title: "Explore storage",
    cwd: "D:/agni/",
  }),
];

describe("resumeSessionId", () => {
  it("turns a Claude session file path into its ACP id", () => {
    expect(
      resumeSessionId(
        "claude",
        "C:\\Users\\me\\.claude\\projects\\D--proj\\3f2b1c.jsonl",
      ),
    ).toBe("3f2b1c");
    expect(resumeSessionId("claude", "D:/x/abc.jsonl")).toBe("abc");
  });

  it("passes other harness ids through", () => {
    expect(resumeSessionId("hermes", "hermes:7")).toBe("hermes:7");
    expect(resumeSessionId("pi", "D:\\x\\1_abc.jsonl")).toBe(
      "D:\\x\\1_abc.jsonl",
    );
  });
});

describe("filterSessions", () => {
  const all = { query: "", harness: null, cwd: null };

  it("returns everything with an empty filter", () => {
    expect(filterSessions(sessions, all)).toHaveLength(3);
  });

  it("matches titles case-insensitively", () => {
    const hits = filterSessions(sessions, { ...all, query: "LOGIN" });
    expect(hits.map((hit) => hit.id)).toEqual(["1"]);
  });

  it("filters by harness", () => {
    const hits = filterSessions(sessions, { ...all, harness: "hermes" });
    expect(hits.map((hit) => hit.id)).toEqual(["2"]);
  });

  it("matches a folder regardless of separator or trailing slash", () => {
    const hits = filterSessions(sessions, { ...all, cwd: "d:\\AGNI" });
    expect(hits.map((hit) => hit.id).sort()).toEqual(["1", "3"]);
  });

  it("excludes sessions with no folder when a folder is requested", () => {
    const hits = filterSessions(
      [...sessions, session({ id: "4", cwd: null })],
      { ...all, cwd: "D:\\Agni" },
    );
    expect(hits.map((hit) => hit.id)).not.toContain("4");
  });

  it("combines query and harness", () => {
    expect(
      filterSessions(sessions, { ...all, query: "report", harness: "pi" }),
    ).toEqual([]);
  });
});

describe("harnessFacets", () => {
  it("counts by harness, most frequent first", () => {
    const facets = harnessFacets([
      ...sessions,
      session({ id: "5", harness: "pi" }),
    ]);
    expect(facets[0]).toEqual({ harness: "pi", count: 2 });
    expect(facets.map((facet) => facet.harness).sort()).toEqual([
      "claude",
      "hermes",
      "pi",
    ]);
  });

  it("returns nothing for an empty list", () => {
    expect(harnessFacets([])).toEqual([]);
  });
});

describe("relativeTime", () => {
  const now = 1_700_000_000_000;

  it("formats minutes, hours and days", () => {
    expect(relativeTime(now - 10_000, now)).toBe("now");
    expect(relativeTime(now - 14 * 60_000, now)).toBe("14m");
    expect(relativeTime(now - 3 * 3_600_000, now)).toBe("3h");
    expect(relativeTime(now - 2 * 86_400_000, now)).toBe("2d");
  });

  it("falls back to a date beyond a month", () => {
    expect(relativeTime(now - 60 * 86_400_000, now)).toMatch(/\d/);
  });

  it("returns empty for unknown times", () => {
    expect(relativeTime(0, now)).toBe("");
    expect(relativeTime(Number.NaN, now)).toBe("");
  });
});

describe("sessionSize", () => {
  it("scales the unit", () => {
    expect(sessionSize(0)).toBe("");
    expect(sessionSize(512)).toBe("512 B");
    expect(sessionSize(2048)).toBe("2 KB");
    expect(sessionSize(26_321 * 1024)).toBe("25.7 MB");
  });
});
