// Seeded random numbers for BK Derby's race cards and races. Only integer and
// basic floating-point arithmetic, so every JavaScript engine draws the same
// numbers from the same seed.

// A stream of numbers in [0, 1) for one seed (sfc32, seeded with FNV-1a).
export function createRacingRandom(seed: string): () => number {
  let a = hashRacingSeed(`${seed}:a`);
  let b = hashRacingSeed(`${seed}:b`);
  let c = hashRacingSeed(`${seed}:c`);
  let d = hashRacingSeed(`${seed}:d`);
  const next = () => {
    const t = (a + b) | 0;

    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    d = (d + 1) | 0;

    const result = (t + d) | 0;

    c = (c + result) | 0;

    return (result >>> 0) / 4_294_967_296;
  };

  // The first outputs still carry the seed hashes; skip them.
  for (let warmUp = 0; warmUp < 12; warmUp += 1) {
    next();
  }

  return next;
}

export function hashRacingSeed(seed: string) {
  let hash = 2_166_136_261;

  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, 16_777_619);
  }

  return hash >>> 0;
}
