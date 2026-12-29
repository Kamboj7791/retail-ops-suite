/**
 * Order arithmetic, used by the server to save an order and by the editor to show an
 * estimate, so the two cannot round differently. Amounts are whole paise. Percentages are
 * basis points: 1800 is 18%.
 */

export const DEFAULT_TAX_BPS = 1800;
export const MAX_TAX_BPS = 10_000;
export const MAX_DISCOUNT_BPS = 5000;
export const MAX_ITEMS = 50;
export const MAX_QUANTITY = 100_000;
/** 100 crore rupees. Keeps every intermediate result far inside exact integers. */
export const MAX_LINE_PAISE = 100_000_000_000;

export type LineInput = { unitPricePaise: number; quantity: number; taxRateBps: number };
export type LineAmounts = { grossPaise: number; discountPaise: number; taxPaise: number; totalPaise: number };
export type OrderTotals = { subtotalPaise: number; discountPaise: number; taxPaise: number; totalPaise: number };

/** A percentage of an amount, to the nearest paisa; exactly half goes up. */
const share = (paise: number, bps: number) => Math.floor((paise * bps + 5000) / 10_000);

/** The discount comes off before tax, as on an Indian invoice. */
export function priceLine({ unitPricePaise, quantity, taxRateBps }: LineInput, discountBps: number): LineAmounts {
  const grossPaise = unitPricePaise * quantity;
  const discountPaise = share(grossPaise, discountBps);
  const taxPaise = share(grossPaise - discountPaise, taxRateBps);
  return { grossPaise, discountPaise, taxPaise, totalPaise: grossPaise - discountPaise + taxPaise };
}

/** Adds up rounded lines, so the lines shown always sum to the totals shown. */
export function sumLines(lines: LineAmounts[]): OrderTotals {
  const sum = (field: keyof LineAmounts) => lines.reduce((total, line) => total + line[field], 0);
  return {
    subtotalPaise: sum("grossPaise"),
    discountPaise: sum("discountPaise"),
    taxPaise: sum("taxPaise"),
    totalPaise: sum("totalPaise"),
  };
}
