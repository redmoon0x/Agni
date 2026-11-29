import { describe, expect, it } from "vitest";
import type {
  AcpPermissionSubject,
  AcpToolCall,
} from "@/modules/acp-agent/types";
import {
  isOneTimeAllow,
  isReadOnlyPermission,
  isRejectKind,
  oneTimeAllow,
  permissionScope,
  rejectOption,
} from "./permission";

describe("permission kinds", () => {
  it("classifies one-time approvals", () => {
    expect(permissionScope("allow_once")).toBe("once");
    expect(permissionScope("allow")).toBe("once");
    expect(isOneTimeAllow("allow_once")).toBe(true);
  });

  it("classifies lasting approvals", () => {
    for (const kind of [
      "allow_always",
      "allowAlways",
      "lasting",
      "persist_session",
      "always_allow",
    ]) {
      expect(permissionScope(kind)).toBe("lasting");
      expect(isOneTimeAllow(kind)).toBe(false);
    }
  });

  it("never treats a reject as an allow", () => {
    expect(isRejectKind("reject_once")).toBe(true);
    expect(isRejectKind("reject_always")).toBe(true);
    expect(isOneTimeAllow("reject_once")).toBe(false);
  });

  it("is conservative about unknown kinds", () => {
    expect(permissionScope("mystery")).toBe("unknown");
    expect(isOneTimeAllow("mystery")).toBe(false);
  });

  it("selects only a one-time option for automatic approval", () => {
    expect(
      oneTimeAllow([
        { optionId: "always", kind: "allow_always" },
        { optionId: "once", kind: "allow_once" },
      ])?.optionId,
    ).toBe("once");
    expect(
      oneTimeAllow([{ optionId: "always", kind: "allow_always" }]),
    ).toBeNull();
  });

  it("classifies only read/search/think/fetch as plan-safe", () => {
    const subject = (kind: string): AcpPermissionSubject => ({
      type: "tool_call",
      toolCall: { kind } as AcpToolCall,
    });
    expect(isReadOnlyPermission(subject("read"))).toBe(true);
    expect(isReadOnlyPermission(subject("search"))).toBe(true);
    expect(isReadOnlyPermission(subject("fetch"))).toBe(true);
    expect(isReadOnlyPermission(subject("edit"))).toBe(false);
    expect(isReadOnlyPermission(subject("execute"))).toBe(false);
    expect(isReadOnlyPermission(null)).toBe(false);
  });

  it("chooses a reject option for plan mode", () => {
    expect(
      rejectOption([
        { optionId: "a", name: "Allow", kind: "allow_once" },
        { optionId: "r", name: "Reject", kind: "reject_once" },
      ])?.optionId,
    ).toBe("r");
    expect(
      rejectOption([{ optionId: "a", name: "Allow", kind: "allow_once" }]),
    ).toBeNull();
  });
});
