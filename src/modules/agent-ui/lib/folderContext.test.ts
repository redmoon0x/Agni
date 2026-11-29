import { describe, expect, it } from "vitest";
import {
  folderContextBlock,
  folderContextTree,
  hasAttachedContext,
  splitAttachedContext,
} from "@/modules/agent-ui/lib/folderContext";

const entries = [
  { path: "src", dir: true },
  { path: "src/App.tsx", dir: false },
  { path: "src/lib", dir: true },
  { path: "src/lib/util.ts", dir: false },
  { path: "README.md", dir: false },
];

describe("folderContextTree", () => {
  it("nests entries with directories first", () => {
    expect(folderContextTree(entries)).toBe(
      ["src/", "  lib/", "    util.ts", "  App.tsx", "README.md"].join("\n"),
    );
  });

  it("marks only the leaf kind, so a truncated parent still renders as a folder", () => {
    expect(folderContextTree([{ path: "a/b/c.ts", dir: false }])).toBe(
      ["a/", "  b/", "    c.ts"].join("\n"),
    );
  });

  it("stops at the line budget", () => {
    const many = Array.from({ length: 10 }, (_, index) => ({
      path: `file-${index}.ts`,
      dir: false,
    }));
    expect(folderContextTree(many, 3).split("\n")).toHaveLength(3);
  });
});

describe("folderContextBlock", () => {
  it("round-trips through splitAttachedContext", () => {
    const block = folderContextBlock("/repo/app", entries);
    const message = `Review the layout\n\n${block}`;
    const split = splitAttachedContext(message);
    expect(split.text).toBe("Review the layout");
    expect(split.blocks).toHaveLength(1);
    expect(split.blocks[0].path).toBe("/repo/app");
    expect(split.blocks[0].body).toContain("src/");
    expect(hasAttachedContext(message)).toBe(true);
  });

  it("leaves a plain message untouched", () => {
    expect(splitAttachedContext("just words")).toEqual({
      text: "just words",
      blocks: [],
    });
  });
});
