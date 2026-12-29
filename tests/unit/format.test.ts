import { describe, expect, it } from "vitest";
import { formatChange, formatDateTime, formatNumber, formatPaise, paiseToInput, parseRupees, readWholeNumber } from "@/lib/format";

describe("money", () => {
  it("reads rupees as exact paise", () => {
    expect(["1299.5", "1,299.50", "₹ 0.29", "1.1", "19.99", "0"].map(parseRupees)).toEqual([129950, 129950, 29, 110, 1999, 0]);
  });

  it("refuses what is not an amount", () => {
    expect(["", "abc", "-5", "1.234", "1e5", "1.2.3", "."].map(parseRupees)).toEqual(Array(7).fill(null));
  });

  it("survives a round trip through the price field", () => {
    for (const paise of [0, 1, 29, 110, 1999, 129950, 99_999_999_999]) expect(parseRupees(paiseToInput(paise))).toBe(paise);
  });
});

it("formats the Indian way, in Indian time", () => {
  expect(formatPaise(12_345_678)).toBe("₹1,23,456.78");
  expect(formatNumber(1_234_567)).toBe("12,34,567");
  expect([formatChange(12), formatChange(-1200)]).toEqual(["+12", "−1,200"]);
  expect(formatDateTime("2026-01-01T20:00:00Z")).toContain("2 Jan 2026");
});

it("reads whole numbers and nothing else", () => {
  expect(["1,200", " 7 ", "0"].map(readWholeNumber)).toEqual([1200, 7, 0]);
  expect(["", "1.5", "-3", "1e3", "x"].map(readWholeNumber)).toEqual(Array(5).fill(null));
});
