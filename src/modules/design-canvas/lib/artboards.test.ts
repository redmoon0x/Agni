import { describe, expect, it } from "vitest";
import {
  type ArtboardComment,
  appendComment,
  artboardPath,
  artboardTitle,
  designDir,
  isArtboardPath,
  parseComments,
  starterArtboard,
} from "@/modules/design-canvas/lib/artboards";

describe("design artboards", () => {
  it("keeps artboard paths inside the design folder", () => {
    expect(designDir("D:/repo/")).toBe("D:/repo/.agni/design");
    expect(artboardPath("D:/repo", "home")).toBe(
      "D:/repo/.agni/design/home.html",
    );
    expect(artboardPath("D:/repo", "../evil.html")).toBeNull();
    expect(artboardPath("D:/repo", ".hidden")).toBeNull();
    expect(artboardPath("D:/repo", "")).toBeNull();
  });

  it("recognizes artboards by path on either separator", () => {
    expect(isArtboardPath("D:/repo/.agni/design/home.html")).toBe(true);
    expect(isArtboardPath("D:\\repo\\.agni\\design\\home.html")).toBe(true);
    expect(isArtboardPath("D:/repo/src/App.tsx")).toBe(false);
    expect(isArtboardPath(null)).toBe(false);
  });

  it("titles and starter files stay plain HTML", () => {
    expect(artboardTitle("/repo/.agni/design/login.html")).toBe("login");
    const starter = starterArtboard("<x>");
    expect(starter).toContain("<title>&lt;x&gt;</title>");
    expect(starter.startsWith("<!doctype html>")).toBe(true);
  });

  it("parses a comments file defensively", () => {
    expect(
      parseComments({
        comments: [
          {
            name: "home.html",
            note: "darker",
            selector: "body > h1",
            rect: { x: 4 },
          },
          { name: 7, note: "dropped" },
          { note: "no name" },
        ],
      }),
    ).toEqual([
      {
        name: "home.html",
        selector: "body > h1",
        label: "",
        note: "darker",
        rect: { x: 4, y: 0, width: 0, height: 0 },
        at: 0,
      },
    ]);
    expect(parseComments(null)).toEqual([]);
    expect(parseComments({ comments: "nope" })).toEqual([]);
  });

  it("bounds the comment log", () => {
    const comment: ArtboardComment = {
      name: "home.html",
      selector: "main > .card",
      label: "card",
      note: "raise the contrast",
      rect: { x: 0, y: 0, width: 10, height: 10 },
      at: 1,
    };
    const kept = appendComment([comment, comment, comment], comment, 2);
    expect(kept).toHaveLength(2);
  });
});
