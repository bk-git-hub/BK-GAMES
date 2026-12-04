import { RACING_BET_SELECTION_COUNTS } from "./racing-solo.js";
import type { RacingBetType } from "./socket-events.js";

// Fixed-odds racing tickets: which tickets win and what they pay. The database
// settles server races with these rules and the browser settles on-device
// races with the same ones.

export const RACING_ODDS_DENOMINATOR = 10_000;

const unorderedBetTypes: ReadonlySet<RacingBetType> = new Set<RacingBetType>([
  "QUINELLA",
  "QUINELLA_PLACE",
  "TRIO",
]);

export type RacingTicketSelectionResult = {
  // The horse's final rank; missing when it has none.
  rank: number | null | undefined;
  // The rank this selection must finish in (see getRacingExpectedRank).
  expectedRank: number | null;
};

export function getRacingSelectionCount(betType: RacingBetType) {
  return RACING_BET_SELECTION_COUNTS[betType];
}

// Unordered tickets win the same in any order, so they settle sorted by horse
// number; ordered tickets keep the player's order.
export function isRacingBetTypeUnordered(betType: RacingBetType) {
  return unorderedBetTypes.has(betType);
}

export function orderRacingSelections<T>(
  betType: RacingBetType,
  selections: readonly T[],
  getEntryNumber: (selection: T) => number,
): T[] {
  return isRacingBetTypeUnordered(betType)
    ? selections
        .slice()
        .sort((left, right) => getEntryNumber(left) - getEntryNumber(right))
    : selections.slice();
}

// A win ticket's horse must finish first; exacta and trifecta selections must
// finish in their slot. Other tickets only need a top finish.
export function getRacingExpectedRank(betType: RacingBetType, index: number) {
  if (betType === "WIN") {
    return 1;
  }

  if (betType === "EXACTA" || betType === "TRIFECTA") {
    return index + 1;
  }

  return null;
}

// A place ticket pays for the top two with seven horses or fewer, otherwise
// for the top three.
export function getRacingPlaceRank(fieldSize: number) {
  return fieldSize <= 7 ? 2 : 3;
}

// Selections in settlement order.
export function isRacingTicketWinner(
  betType: RacingBetType,
  selections: readonly RacingTicketSelectionResult[],
  fieldSize: number,
) {
  if (betType === "WIN") {
    return selections[0]?.rank === 1;
  }

  if (betType === "PLACE") {
    return areAllWithinRank(selections, getRacingPlaceRank(fieldSize), 1);
  }

  if (betType === "QUINELLA") {
    return areAllWithinRank(selections, 2, 2);
  }

  if (betType === "QUINELLA_PLACE") {
    return areAllWithinRank(selections, 3, 2);
  }

  if (betType === "TRIO") {
    return areAllWithinRank(selections, 3, 3);
  }

  return (
    selections.length === getRacingSelectionCount(betType) &&
    selections.every((selection) => selection.expectedRank === selection.rank)
  );
}

// Fixed odds: the number of possible outcomes for the bet type, times the
// payout rate, over RACING_ODDS_DENOMINATOR.
export function calculateRacingOddsNumerator(
  betType: RacingBetType,
  fieldSize: number,
  payoutRateBps: number,
) {
  return Math.floor(getRacingCombinationCount(betType, fieldSize) * payoutRateBps);
}

export function calculateRacingPayoutAmount(
  amount: bigint,
  oddsNumerator: number,
  oddsDenominator: number = RACING_ODDS_DENOMINATOR,
) {
  if (!Number.isSafeInteger(oddsNumerator) || oddsNumerator < 0) {
    throw new RangeError(`Invalid racing odds numerator ${oddsNumerator}.`);
  }

  if (!Number.isSafeInteger(oddsDenominator) || oddsDenominator <= 0) {
    throw new RangeError(`Invalid racing odds denominator ${oddsDenominator}.`);
  }

  return (amount * BigInt(oddsNumerator)) / BigInt(oddsDenominator);
}

// What a winning ticket returns per point staked, stake included.
export function getRacingOddsMultiplier(
  betType: RacingBetType,
  fieldSize: number,
  payoutRateBps: number,
) {
  return (
    calculateRacingOddsNumerator(betType, fieldSize, payoutRateBps) /
    RACING_ODDS_DENOMINATOR
  );
}

export function getRacingCombinationCount(
  betType: RacingBetType,
  fieldSize: number,
) {
  if (betType === "WIN") {
    return fieldSize;
  }

  if (betType === "PLACE") {
    return fieldSize / getRacingPlaceRank(fieldSize);
  }

  if (betType === "QUINELLA") {
    return combination(fieldSize, 2);
  }

  if (betType === "QUINELLA_PLACE") {
    return combination(fieldSize, 2) / combination(3, 2);
  }

  if (betType === "TRIO") {
    return combination(fieldSize, 3);
  }

  if (betType === "TRIFECTA") {
    return permutation(fieldSize, 3);
  }

  return fieldSize * (fieldSize - 1);
}

function areAllWithinRank(
  selections: readonly RacingTicketSelectionResult[],
  maxRank: number,
  expectedSelectionCount: number,
) {
  return (
    selections.length === expectedSelectionCount &&
    selections.every(
      (selection) =>
        (selection.rank ?? Number.POSITIVE_INFINITY) <= maxRank,
    )
  );
}

function combination(total: number, selected: number) {
  if (selected < 0 || selected > total) {
    return 0;
  }

  return permutation(total, selected) / factorial(selected);
}

function permutation(total: number, selected: number) {
  if (selected < 0 || selected > total) {
    return 0;
  }

  let result = 1;

  for (let offset = 0; offset < selected; offset += 1) {
    result *= total - offset;
  }

  return result;
}

function factorial(value: number) {
  let result = 1;

  for (let number = 2; number <= value; number += 1) {
    result *= number;
  }

  return result;
}
