// Emberhollow's dice: a tiny seeded random generator, so a seed always grows the same
// hollow, the same weather and the same nights. Nothing here touches Math.random.

/** mulberry32: a small, fast seeded generator. Returns a function giving 0 <= n < 1. */
export function makeRng(seed) {
  let state = seed >>> 0;
  return function nextRandom() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A float in [min, max) from the generator. */
export function randomRange(rng, min, max) {
  return min + rng() * (max - min);
}

/** An integer in [min, max], both ends included. */
export function randomInt(rng, min, max) {
  return min + Math.floor(rng() * (max - min + 1));
}

/** One element of an array, chosen by the generator. */
export function randomPick(rng, items) {
  return items[Math.floor(rng() * items.length)];
}

/**
 * A stable hash of a tile coordinate and a seed, giving 0 <= n < 1: the same tile always
 * hashes the same, which is how grass tufts and dirt patches stay put between frames.
 */
export function tileHash(x, y, seed) {
  let h = (seed >>> 0) ^ Math.imul(x + 0x9e3779b9, 0x85ebca6b) ^ Math.imul(y + 0xc2b2ae35, 0x27d4eb2f);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h ^= h >>> 12;
  return (h >>> 0) / 4294967296;
}
