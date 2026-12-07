// BK Underground odds come only from public results. Every fighter starts on
// the same rating, so a first bout pays x2.00 either way; each result then
// moves both ratings (Elo), and the odds are the fair price of the ratings'
// win chance, with no house margin. The hidden stats never touch the odds:
// spotting a fighter the ratings have wrong is the player's edge.

export const undergroundStartRating = 1_500;
export const undergroundRatingK = 40;
// Ratings move on Elo's usual scale, where a 400-point gap is ten to one.
export const undergroundRatingScale = 400;
// Odds read the same gap on a wider scale. Records are noisy and a lucky
// punch can win any bout, so a rating gap overstates the real one: priced on
// the rating scale, backing every underdog returned about 106% of the stakes
// over 100,000 simulated league bouts, and every favourite about 98%. On this
// scale both return about 100%.
export const undergroundPricingScale = 460;

// Odds are kept in hundredths, so 142 means x1.42 and payouts stay integers.
export const undergroundOddsRange = { min: 110, max: 1_500 } as const;

export type UndergroundOdds = { red: number; blue: number };

// The chance the first rating beats the second, read on the given scale.
export function getUndergroundWinChance(
  rating: number,
  opponentRating: number,
  scale: number = undergroundRatingScale,
) {
  return 1 / (1 + 10 ** ((opponentRating - rating) / scale));
}

export function getUndergroundOdds(
  redRating: number,
  blueRating: number,
): UndergroundOdds {
  const redChance = getUndergroundWinChance(
    redRating,
    blueRating,
    undergroundPricingScale,
  );

  return {
    red: toOdds(redChance),
    blue: toOdds(1 - redChance),
  };
}

// Both ratings after a bout. The winner takes what the loser gives up.
export function rateUndergroundBout(
  winnerRating: number,
  loserRating: number,
): { winner: number; loser: number } {
  const shift =
    undergroundRatingK *
    (1 - getUndergroundWinChance(winnerRating, loserRating));

  return {
    winner: roundRating(winnerRating + shift),
    loser: roundRating(loserRating - shift),
  };
}

// Points paid back on a winning slip, stake included. A slip of several picks
// pays only when every pick wins, at the product of their odds; either way the
// payout is rounded down to whole points once, at the end.
export function getUndergroundPayout(
  amount: bigint,
  odds: number | readonly number[],
): bigint {
  const legs = typeof odds === "number" ? [odds] : odds;

  if (legs.length === 0) {
    throw new Error("A slip needs at least one pick.");
  }

  let payout = amount;
  let scale = BigInt(1);

  for (const leg of legs) {
    assertUndergroundOdds(leg);
    payout *= BigInt(leg);
    scale *= BigInt(100);
  }

  return payout / scale;
}

// A slip's combined odds in hundredths, rounded down for display: 200 and 337
// make 674 (x6.74). The payout itself uses the exact product.
export function getUndergroundSlipOdds(odds: readonly number[]): number {
  if (odds.length === 0) {
    throw new Error("A slip needs at least one pick.");
  }

  return Number(getUndergroundPayout(BigInt(100), odds));
}

export function isUndergroundOdds(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= undergroundOddsRange.min &&
    value <= undergroundOddsRange.max
  );
}

export function assertUndergroundOdds(value: unknown): asserts value is number {
  if (!isUndergroundOdds(value)) {
    throw new Error(
      `Underground odds are whole hundredths from ${undergroundOddsRange.min} to ${undergroundOddsRange.max}.`,
    );
  }
}

// x1.42 for 142.
export function formatUndergroundOdds(odds: number) {
  return `x${(odds / 100).toFixed(2)}`;
}

function toOdds(chance: number) {
  return Math.min(
    undergroundOddsRange.max,
    Math.max(undergroundOddsRange.min, Math.round(100 / chance)),
  );
}

// Two decimals keep the stored ratings short and exact through JSON.
function roundRating(rating: number) {
  return Math.round(rating * 100) / 100;
}
