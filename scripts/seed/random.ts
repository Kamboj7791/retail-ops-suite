/** Small seeded generator (mulberry32), so demo data is the same on every machine. */
export function createRandom(seed: number) {
  let state = seed;
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  };
  const integer = (min: number, max: number) => min + Math.floor(next() * (max - min + 1));
  return {
    /** Both ends included. */
    integer,
    chance: (probability: number) => next() < probability,
    pick: <T>(list: T[]): T => list[integer(0, list.length - 1)]!,
  };
}

export type Random = ReturnType<typeof createRandom>;
