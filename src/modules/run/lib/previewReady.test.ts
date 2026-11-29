import { describe, expect, it, vi } from "vitest";
import { waitForPreview } from "./previewReady";

describe("waitForPreview", () => {
  it("returns as soon as the probe answers", async () => {
    const probe = vi.fn(async () => true);
    expect(await waitForPreview("http://localhost:5173", probe, 3, 0)).toBe(
      true,
    );
    expect(probe).toHaveBeenCalledTimes(1);
  });

  it("gives up after the bounded attempts", async () => {
    const probe = vi.fn(async () => false);
    expect(await waitForPreview("http://localhost:5173", probe, 3, 0)).toBe(
      false,
    );
    expect(probe).toHaveBeenCalledTimes(3);
  });
});
