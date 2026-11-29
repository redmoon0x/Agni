import { describe, expect, it } from "vitest";
import {
  countMatches,
  findMatches,
  splitOnMatch,
  stepMatch,
} from "@/modules/agent-ui/lib/find";

const docs = [
  { id: "a", text: "the needle is here" },
  { id: "b", text: "no match" },
  { id: "c", text: "needle and NEEDLE" },
];

describe("findMatches", () => {
  it("finds every match in document order", () => {
    const hits = findMatches(docs, "needle");
    expect(hits.map((hit) => hit.id)).toEqual(["a", "c", "c"]);
    expect(hits[0].index).toBe(4);
  });

  it("is case insensitive", () => {
    const hits = findMatches(docs, "NEEDLE");
    expect(hits).toHaveLength(3);
  });

  it("returns nothing for an empty or whitespace query", () => {
    expect(findMatches(docs, "")).toEqual([]);
    expect(findMatches(docs, "   ")).toEqual([]);
  });

  it("does not skip overlapping matches", () => {
    const hits = findMatches([{ id: "x", text: "aaa" }], "aa");
    expect(hits).toHaveLength(2);
  });

  it("reports match length for highlighting", () => {
    const hits = findMatches([{ id: "x", text: "needle" }], "needle");
    expect(hits[0]).toEqual({ id: "x", index: 0, length: 6 });
  });
});

describe("countMatches", () => {
  it("counts per document", () => {
    const counts = countMatches(findMatches(docs, "needle"));
    expect(counts.get("c")).toBe(2);
    expect(counts.get("b")).toBeUndefined();
  });
});

describe("stepMatch", () => {
  it("wraps at both ends", () => {
    expect(stepMatch(0, 3, 1)).toBe(1);
    expect(stepMatch(2, 3, 1)).toBe(0);
    expect(stepMatch(0, 3, -1)).toBe(2);
  });

  it("starts at the first or last hit when unset", () => {
    expect(stepMatch(-1, 3, 1)).toBe(0);
    expect(stepMatch(-1, 3, -1)).toBe(2);
  });

  it("stays at -1 with nothing to step through", () => {
    expect(stepMatch(0, 0, 1)).toBe(-1);
  });
});

describe("splitOnMatch", () => {
  it("splits around the matched range", () => {
    expect(splitOnMatch("the needle is here", 4, 6)).toEqual({
      before: "the ",
      match: "needle",
      after: " is here",
    });
  });

  it("clamps out-of-range offsets instead of throwing", () => {
    expect(splitOnMatch("abc", 99, 4)).toEqual({
      before: "abc",
      match: "",
      after: "",
    });
    expect(splitOnMatch("abc", -5, 2)).toEqual({
      before: "",
      match: "ab",
      after: "c",
    });
  });
});
