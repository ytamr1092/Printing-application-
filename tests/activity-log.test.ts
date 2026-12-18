import { describe, expect, it } from "vitest";
import { MAX_ACTIVITY_ITEMS, pushActivity } from "@/shared/activity-log";

describe("pushActivity", () => {
  it("puts the newest first without mutating the input", () => {
    const before = ["a", "b"];
    expect(pushActivity(before, "c")).toEqual(["c", "a", "b"]);
    expect(before).toEqual(["a", "b"]);
  });
  it("keeps at most the last four entries", () => {
    const out = pushActivity(["1", "2", "3", "4"], "5");
    expect(out).toHaveLength(MAX_ACTIVITY_ITEMS);
    expect(out).toEqual(["5", "1", "2", "3"]);
  });
});
