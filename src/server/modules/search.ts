const MAX_TERMS = 6;

/**
 * Lowercase words for the `searchKeys` field of a record.
 * "Copper Jug 1.5L" + "KT-JUG-15" gives copper, jug, 1.5l, 1, 5l, kt-jug-15, kt, 15.
 */
export function buildSearchKeys(...texts: string[]): string[] {
  const words = texts.join(" ").toLowerCase().split(/\s+/);
  const parts = words.flatMap((word) => [word, ...word.split(/[^\p{L}\p{N}]+/u)]);
  return [...new Set(parts)].filter(Boolean);
}

/**
 * Every typed word must start some word of the record. Patterns are anchored and
 * escaped, so they use the `searchKeys` index and cannot be made expensive.
 */
export function searchFilter(query: string): { $and?: { searchKeys: { $regex: string } }[] } {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean).slice(0, MAX_TERMS);
  if (terms.length === 0) return {};
  return { $and: terms.map((term) => ({ searchKeys: { $regex: `^${escapeRegex(term)}` } })) };
}

const escapeRegex = (term: string) => term.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&");
