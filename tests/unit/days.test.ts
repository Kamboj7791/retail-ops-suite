import { describe, expect, it } from "vitest";
import { lastDays, startOfDay } from "@/server/modules/days";

describe("days in India", () => {
  it("change at midnight in India, not at midnight UTC", () => {
    // 18:29 and 18:30 UTC are 23:59 and 00:00 in India.
    expect(startOfDay(new Date("2026-12-31T18:29:59Z")).toISOString()).toBe("2026-12-30T18:30:00.000Z");
    expect(startOfDay(new Date("2026-12-31T18:30:00Z")).toISOString()).toBe("2026-12-31T18:30:00.000Z");
    expect(lastDays(new Date("2026-12-31T18:30:00Z"), 3)).toEqual(["2026-12-30", "2026-12-31", "2027-01-01"]);
  });
});
