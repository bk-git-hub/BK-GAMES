// Seeded randomness for BK Slalom. Every roll in a race hashes its own key:
// the seed's first 63 characters, the rider (A or B), the gate and what the
// roll decides. One rider's mistake therefore never shifts the other rider's
// rolls, and the same seed always runs the same race on the same device; the
// race that was settled is the race replayed.

// FNV-1a with a final avalanche, as an unsigned 32-bit integer.
export function hashSlalomKey(key: string): number {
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
export function rollSlalomKey(key: string): number {
  return hashSlalomKey(key) / 4_294_967_296;
}

// A uniform roll in [min, max) fixed by its key.
export function rollSlalomRange(key: string, min: number, max: number): number {
  return min + (max - min) * rollSlalomKey(key);
}

// 64 lowercase hex characters fixed by `key`: a seed for practice races and
// tests, shaped like the seeds the device draws.
export function createSlalomSeedFromKey(key: string): string {
  let seed = "";

  for (let part = 0; part < 8; part += 1) {
    seed += hashSlalomKey(`${key}#${part}`).toString(16).padStart(8, "0");
  }

  return seed;
}
