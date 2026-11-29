import { describe, expect, it } from "vitest";
import {
  isWorktreeCwd,
  worktreeBranch,
  worktreeRepoRoot,
} from "./worktree";

describe("worktree path parsing", () => {
  it("extracts the branch slug", () => {
    expect(worktreeBranch("/work/app-worktrees/feat-login")).toBe("feat-login");
    expect(worktreeBranch("C:\\work\\app-worktrees\\feat-login\\")).toBe(
      "feat-login",
    );
  });

  it("returns null for a plain checkout", () => {
    expect(worktreeBranch("/work/app")).toBeNull();
    expect(worktreeBranch(null)).toBeNull();
  });

  it("does not match unrelated segments", () => {
    expect(worktreeBranch("/work/app-worktrees")).toBeNull();
    expect(isWorktreeCwd("/work/app-worktrees/feat")).toBe(true);
  });

  it("derives the main checkout from a worktree path", () => {
    expect(worktreeRepoRoot("/work/app-worktrees/feat")).toBe("/work/app");
    expect(worktreeRepoRoot("/work/app")).toBeNull();
  });
});
