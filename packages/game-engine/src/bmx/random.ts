// Seeded randomness for BK BMX. Every roll in a race comes from the race's
// seed: most decisions hash their own key, so a rider's crash at one jump
// never shifts the rolls of another, and each rider keeps one running stream
// for the small wobbles in their pedalling. The same seed always runs the same
// race on the same device; the race that was settled is the race replayed.

export type BmxRandom = () => number;

// FNV-1a with a final avalanche, as an unsigned 32-bit integer.
export function hashBmxKey(key: string): number {
  let hash = 0x811c9dc5;

  for (let index = 0; index < key.length; index += 1) {
    hash ^= key.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }

  hash ^= hash >>> 16;
  hash = Math.imul(hash, 0x85ebca6b);
  hash ^= hash >>> 13;
  hash = Math.imul(hash, 0xc2b2ae35);
  hash ^= hash >>> 16;

  return hash >>> 0;
}

// A uniform roll in [0, 1) fixed by its key.
export function rollBmxKey(key: string): number {
  return hashBmxKey(key) / 4_294_967_296;
}

// A standard normal roll fixed by its key (Box-Muller).
export function rollBmxGauss(key: string): number {
  const u1 = Math.max(1e-9, rollBmxKey(`${key}:a`));
  const u2 = rollBmxKey(`${key}:b`);

  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

// A running stream of uniform rolls (mulberry32).
export function createBmxStream(seed: number): BmxRandom {
  let state = seed | 0;

  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;

    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}
