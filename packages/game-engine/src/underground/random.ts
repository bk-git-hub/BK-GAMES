// Seeded randomness for BK Underground. A bout is replayed from its seed, so
// every roll comes from this source in a fixed order, and the rolls use only
// arithmetic that every JavaScript engine rounds the same way (no exp, log or
// trig), so a replay matches the bout that was settled.

export type UndergroundRandom = () => number;

// A small fast counter generator (sfc32) seeded from a 128-bit string hash.
export function createUndergroundRandom(seed: string): UndergroundRandom {
  let [a, b, c, d] = hashSeed(seed);

  const next = () => {
    const t = (((a + b) | 0) + d) | 0;

    d = (d + 1) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    c = (c + t) | 0;

    return (t >>> 0) / 4_294_967_296;
  };

  for (let warmUp = 0; warmUp < 12; warmUp += 1) {
    next();
  }

  return next;
}

// Roughly normal noise with the given spread, from the sum of four rolls.
export function rollUndergroundNoise(
  random: UndergroundRandom,
  spread: number,
) {
  return (random() + random() + random() + random() - 2) * 1.732_050_8 * spread;
}

// Picks one option in proportion to its weight. Weights of zero never win.
export function pickUndergroundWeighted<T>(
  random: UndergroundRandom,
  options: readonly (readonly [T, number])[],
): T {
  const total = options.reduce(
    (sum, [, weight]) => sum + Math.max(0, weight),
    0,
  );

  if (!(total > 0)) {
    throw new Error(
      "pickUndergroundWeighted needs at least one positive weight.",
    );
  }

  let roll = random() * total;

  for (const [option, weight] of options) {
    if (weight <= 0) {
      continue;
    }

    roll -= weight;

    if (roll < 0) {
      return option;
    }
  }

  // Rounding can leave a sliver past the last weight; it belongs to the last option.
  for (let index = options.length - 1; index >= 0; index -= 1) {
    const option = options[index];

    if (option && option[1] > 0) {
      return option[0];
    }
  }

  throw new Error(
    "pickUndergroundWeighted needs at least one positive weight.",
  );
}

// cyrb128: four 32-bit words from a string.
function hashSeed(seed: string): [number, number, number, number] {
  let h1 = 1_779_033_703;
  let h2 = 3_144_134_277;
  let h3 = 1_013_904_242;
  let h4 = 2_773_480_762;

  for (let index = 0; index < seed.length; index += 1) {
    const code = seed.charCodeAt(index);

    h1 = h2 ^ Math.imul(h1 ^ code, 597_399_067);
    h2 = h3 ^ Math.imul(h2 ^ code, 2_869_860_233);
    h3 = h4 ^ Math.imul(h3 ^ code, 951_274_213);
    h4 = h1 ^ Math.imul(h4 ^ code, 2_716_044_179);
  }

  h1 = Math.imul(h3 ^ (h1 >>> 18), 597_399_067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2_869_860_233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951_274_213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2_716_044_179);
  h1 ^= h2 ^ h3 ^ h4;
  h2 ^= h1;
  h3 ^= h1;
  h4 ^= h1;

  return [h1 >>> 0, h2 >>> 0, h3 >>> 0, h4 >>> 0];
}
