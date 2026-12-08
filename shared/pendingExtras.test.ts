import { describe, expect, it, vi } from "vitest";
import { PendingExtras } from "./pendingExtras";

describe("PendingExtras", () => {
  it("is a no-op that succeeds when nothing is held", async () => {
    await expect(new PendingExtras().flushAll()).resolves.toBe(true);
  });

  it("adds every held item", async () => {
    const pending = new PendingExtras();
    const retail = vi.fn().mockResolvedValue(true);
    const addOn = vi.fn().mockResolvedValue(true);
    pending.set("retail:1", retail);
    pending.set("addon:1", addOn);
    await expect(pending.flushAll()).resolves.toBe(true);
    expect(retail).toHaveBeenCalledOnce();
    expect(addOn).toHaveBeenCalledOnce();
  });

  it("reports failure when one could not be added, and still tries the rest", async () => {
    const pending = new PendingExtras();
    const ok = vi.fn().mockResolvedValue(true);
    pending.set("retail:1", vi.fn().mockResolvedValue(false));
    pending.set("addon:1", ok);
    await expect(pending.flushAll()).resolves.toBe(false);
    expect(ok).toHaveBeenCalledOnce();
  });

  it("treats a thrown error as a failure rather than breaking the save", async () => {
    const pending = new PendingExtras();
    pending.set("retail:1", () => Promise.reject(new Error("network")));
    await expect(pending.flushAll()).resolves.toBe(false);
  });

  it("forgets an item once it is removed", async () => {
    const pending = new PendingExtras();
    const flush = vi.fn().mockResolvedValue(true);
    pending.set("retail:1", flush);
    pending.delete("retail:1");
    expect(pending.size).toBe(0);
    await pending.flushAll();
    expect(flush).not.toHaveBeenCalled();
  });
});
