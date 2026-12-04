import { describe, expect, it } from "vitest";
import {
  cwdInProject,
  threadIdForRoot,
} from "@/modules/agent-panel/lib/projectScope";

const tabs = [
  { id: 1, cwd: "D:/Agni" },
  { id: 2, cwd: "D:/agents/research/records" },
  { id: 3, cwd: "D:\\Agni\\src" },
];

describe("cwdInProject", () => {
  it("accepts the root, a folder inside it, and a worktree of that checkout", () => {
    expect(cwdInProject("D:/Agni", "d:/agni/")).toBe(true);
    expect(cwdInProject("D:\\Agni\\src", "D:/Agni")).toBe(true);
    expect(cwdInProject("D:/Agni-worktrees/feat-login", "D:/Agni")).toBe(true);
    expect(cwdInProject("D:/Agni/src-worktrees/feat", "D:/Agni/src")).toBe(
      true,
    );
  });

  it("rejects siblings, relative cwds and a missing root", () => {
    expect(cwdInProject("D:/Agni-worktrees/x", "D:/Other")).toBe(false);
    expect(cwdInProject("D:/Agni-old", "D:/Agni")).toBe(false);
    expect(cwdInProject("relative/dir", "D:/Agni")).toBe(false);
    expect(cwdInProject(null, "D:/Agni")).toBe(false);
    expect(cwdInProject("D:/Agni", null)).toBe(false);
  });
});

describe("threadIdForRoot", () => {
  it("picks the newest thread working in the project", () => {
    expect(threadIdForRoot(tabs, "d:/agni/")).toBe(3);
    expect(threadIdForRoot(tabs, "D:/agents/research/records")).toBe(2);
    expect(
      threadIdForRoot(
        [...tabs, { id: 4, cwd: "D:/Agni-worktrees/x" }],
        "D:/Agni",
      ),
    ).toBe(4);
  });

  it("answers null for a project with no thread or no root", () => {
    expect(threadIdForRoot(tabs, "D:/karaxai-backend-django")).toBeNull();
    expect(
      threadIdForRoot([{ id: 5, cwd: "relative/dir" }], "D:/Agni"),
    ).toBeNull();
    expect(threadIdForRoot([{ id: 6, cwd: null }], "D:/Agni")).toBeNull();
    expect(threadIdForRoot(tabs, null)).toBeNull();
  });
});
