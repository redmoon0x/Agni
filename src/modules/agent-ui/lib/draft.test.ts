import { beforeEach, describe, expect, it } from "vitest";
import {
  clearDraft,
  DRAFT_MAX_CHARS,
  draftStorageUsage,
  readDraft,
  writeDraft,
} from "@/modules/agent-ui/lib/draft";

/** Minimal localStorage so this runs in the node environment. */
function installStorage(): void {
  const map = new Map<string, string>();
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      localStorage: {
        get length() {
          return map.size;
        },
        key: (index: number) => [...map.keys()][index] ?? null,
        getItem: (key: string) => map.get(key) ?? null,
        setItem: (key: string, value: string) => void map.set(key, value),
        removeItem: (key: string) => void map.delete(key),
        clear: () => map.clear(),
      },
    },
  });
}

describe("drafts", () => {
  beforeEach(() => {
    installStorage();
    clearDraft("s1");
    clearDraft("s2");
  });

  it("round-trips unsent text", () => {
    writeDraft("s1", "half a thought");
    expect(readDraft("s1")).toBe("half a thought");
    expect(readDraft("other")).toBe("");
  });

  it("keeps drafts separate per session", () => {
    writeDraft("s1", "one");
    writeDraft("s2", "two");
    expect(readDraft("s1")).toBe("one");
    expect(readDraft("s2")).toBe("two");
  });

  it("removes the entry when the draft is emptied", () => {
    writeDraft("s1", "something");
    writeDraft("s1", "   ");
    expect(readDraft("s1")).toBe("");
    expect(draftStorageUsage().drafts).toBe(0);
  });

  it("caps a runaway draft instead of failing to save", () => {
    writeDraft("s1", "x".repeat(DRAFT_MAX_CHARS + 5_000));
    expect(readDraft("s1").length).toBe(DRAFT_MAX_CHARS);
  });

  it("reports usage across every draft", () => {
    writeDraft("s1", "abc");
    writeDraft("s2", "de");
    expect(draftStorageUsage()).toEqual({ drafts: 2, chars: 5 });
  });

  it("survives storage being unavailable", () => {
    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: {
        get localStorage() {
          throw new Error("denied");
        },
      },
    });
    expect(() => writeDraft("s1", "x")).not.toThrow();
    expect(readDraft("s1")).toBe("");
    expect(draftStorageUsage()).toEqual({ drafts: 0, chars: 0 });
  });
});
