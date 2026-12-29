import { describe, expect, it } from "vitest";
import { formatPercent, parsePercent } from "@/lib/format";
import { MAX_LINE_PAISE, priceLine, sumLines } from "@/lib/pricing";

/** The same rule in exact big-integer arithmetic. */
const exactShare = (paise: number, bps: number) => Number((BigInt(paise) * BigInt(bps) + 5000n) / 10_000n);

describe("order amounts", () => {
  it("takes the discount off before tax", () => {
    expect(priceLine({ unitPricePaise: 10_000, quantity: 3, taxRateBps: 1800 }, 1000)).toEqual({
      grossPaise: 30_000,
      discountPaise: 3000,
      taxPaise: 4860,
      totalPaise: 31_860,
    });
  });

  it("rounds half a paisa up", () => {
    // 5% of 10 paise is 0.5; 5% of 9 paise is 0.45.
    expect(priceLine({ unitPricePaise: 10, quantity: 1, taxRateBps: 500 }, 0).taxPaise).toBe(1);
    expect(priceLine({ unitPricePaise: 9, quantity: 1, taxRateBps: 500 }, 0).taxPaise).toBe(0);
  });

  it("matches exact arithmetic, up to the largest line allowed", () => {
    let seed = 7;
    const next = (max: number) => (seed = (seed * 48_271) % 2_147_483_647) % max;
    const amounts = [1, 99, 33_333, MAX_LINE_PAISE - 1, MAX_LINE_PAISE, ...Array.from({ length: 2000 }, () => next(2 ** 31) * 46)];
    for (const amount of amounts) {
      const [discount, tax] = [next(5001), next(10_001)];
      const line = priceLine({ unitPricePaise: amount, quantity: 1, taxRateBps: tax }, discount);
      expect(line.discountPaise).toBe(exactShare(amount, discount));
      expect(line.taxPaise).toBe(exactShare(amount - line.discountPaise, tax));
      expect(Object.values(line).every(Number.isSafeInteger)).toBe(true);
    }
  });

  it("adds rounded lines, so the parts always make the total", () => {
    const lines = [33, 67, 101].map((price) => priceLine({ unitPricePaise: price, quantity: 1, taxRateBps: 1800 }, 333));
    const totals = sumLines(lines);
    expect(totals.totalPaise).toBe(totals.subtotalPaise - totals.discountPaise + totals.taxPaise);
    expect(totals.totalPaise).toBe(lines.reduce((sum, line) => sum + line.totalPaise, 0));
  });
});

it("reads and writes percentages", () => {
  expect(["18", "12.5", "0.25%", "0"].map(parsePercent)).toEqual([1800, 1250, 25, 0]);
  expect(["", "-1", "1.234", "x"].map(parsePercent)).toEqual(Array(4).fill(null));
  expect([1800, 1250, 25].map(formatPercent)).toEqual(["18%", "12.5%", "0.25%"]);
});
