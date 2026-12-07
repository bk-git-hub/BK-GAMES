// BK Underground odds come only from public results. Every fighter starts on
// the same rating, so a first bout pays x2.00 either way; each result then
// moves both ratings (Elo), and the odds are the fair price of the ratings'
// win chance, with no house margin. The hidden stats never touch the odds:
// spotting a fighter the ratings have wrong is the player's edge.

export const undergroundStartRating = 1_500;
export const undergroundRatingK = 40;

// Odds are kept in hundredths, so 142 means x1.42 and payouts stay integers.
export const undergroundOddsRange = { min: 110, max: 1_500 } as const;

export type UndergroundOdds = { red: number; blue: number };

// The chance the first rating beats the second.
export function getUndergroundWinChance(
  rating: number,
  opponentRating: number,
) {
  return 1 / (1 + 10 ** ((opponentRating - rating) / 400));
}

export function getUndergroundOdds(
  redRating: number,
  blueRating: number,
): UndergroundOdds {
  const redChance = getUndergroundWinChance(redRating, blueRating);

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

// Points paid back on a winning bet, stake included: floor(amount x odds).
export function getUndergroundPayout(amount: bigint, odds: number): bigint {
  assertUndergroundOdds(odds);

  return (amount * BigInt(odds)) / BigInt(100);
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
