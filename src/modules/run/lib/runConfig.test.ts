import { describe, expect, it } from "vitest";
import {
  parseRunConfig,
  type RunConfig,
  runCommandLine,
} from "@/modules/run/lib/runConfig";

describe("parseRunConfig", () => {
  it("accepts a command and optional preview", () => {
    expect(
      parseRunConfig(
        '{ "command": "pnpm dev", "previewUrl": "http://localhost:5173" }',
      ),
    ).toEqual({
      kind: "ready",
      config: {
        command: "pnpm dev",
        previewUrl: "http://localhost:5173",
        label: "Run",
      },
    });
  });

  it("treats an absent file as no contract", () => {
    expect(parseRunConfig(null)).toEqual({ kind: "none" });
    expect(parseRunConfig("   ")).toEqual({ kind: "none" });
  });

  it("reports why a contract is unusable", () => {
    expect(parseRunConfig("{")).toMatchObject({ kind: "invalid" });
    expect(parseRunConfig("[]")).toMatchObject({ kind: "invalid" });
    expect(parseRunConfig('{ "previewUrl": "http://x" }')).toMatchObject({
      kind: "invalid",
    });
    expect(
      parseRunConfig(
        '{ "command": "pnpm dev", "previewUrl": "localhost:5173" }',
      ),
    ).toMatchObject({ kind: "invalid" });
  });
});

describe("runCommandLine", () => {
  const config: RunConfig = {
    command: "pnpm dev",
    previewUrl: null,
    label: "Run",
  };

  it("changes into the project first", () => {
    expect(runCommandLine(config, "/repo/app", false)).toBe(
      "cd '/repo/app'; pnpm dev",
    );
    expect(runCommandLine(config, "C:\\repo\\app", true)).toBe(
      "cd 'C:\\repo\\app'; pnpm dev",
    );
  });

  it("escapes quotes in the path", () => {
    expect(runCommandLine(config, "/repo/it's", false)).toBe(
      "cd '/repo/it'\\''s'; pnpm dev",
    );
  });
});
