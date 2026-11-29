import { describe, expect, it } from "vitest";
import { isStaleApproval } from "./approvalLifetime";

const current = { generation: 4, promptId: 12 };

describe("approval lifetime", () => {
  it("keeps an answer for the live run", () => {
    expect(
      isStaleApproval({ runGeneration: 4, promptId: 12 }, current),
    ).toBe(false);
  });

  it("drops an answer from an earlier generation or prompt", () => {
    expect(
      isStaleApproval({ runGeneration: 3, promptId: 12 }, current),
    ).toBe(true);
    expect(
      isStaleApproval({ runGeneration: 4, promptId: 11 }, current),
    ).toBe(true);
  });

  it("keeps legacy unstamped entries answerable", () => {
    expect(isStaleApproval({}, current)).toBe(false);
  });
});
