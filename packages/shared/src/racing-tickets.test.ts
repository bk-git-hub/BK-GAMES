import assert from "node:assert/strict";
import { test } from "node:test";

import type { RacingBetType } from "./socket-events.js";
import {
  RACING_ODDS_DENOMINATOR,
  calculateRacingOddsNumerator,
  calculateRacingPayoutAmount,
  getRacingExpectedRank,
  getRacingOddsMultiplier,
  getRacingPlaceRank,
  isRacingTicketWinner,
  orderRacingSelections,
} from "./racing-tickets.js";

// Final ranks by horse number: 3 wins, then 1, 5, 2, 6, 4.
const rankByNumber = new Map([
  [3, 1],
  [1, 2],
  [5, 3],
  [2, 4],
  [6, 5],
  [4, 6],
]);

function wins(betType: RacingBetType, entryNumbers: number[], fieldSize = 6) {
  const ordered = orderRacingSelections(betType, entryNumbers, (n) => n);

  return isRacingTicketWinner(
    betType,
    ordered.map((entryNumber, index) => ({
      rank: rankByNumber.get(entryNumber),
      expectedRank: getRacingExpectedRank(betType, index),
    })),
    fieldSize,
  );
}

test("six-horse fixed odds at a 90% payout rate", () => {
  const expected: Record<RacingBetType, number> = {
    WIN: 5.4,
    PLACE: 2.7,
    QUINELLA: 13.5,
    EXACTA: 27,
    QUINELLA_PLACE: 4.5,
    TRIO: 18,
    TRIFECTA: 108,
  };

  for (const [betType, multiplier] of Object.entries(expected)) {
    assert.equal(
      getRacingOddsMultiplier(betType as RacingBetType, 6, 9_000),
      multiplier,
      betType,
    );
  }

  assert.equal(calculateRacingOddsNumerator("WIN", 6, 9_000), 54_000);
  assert.equal(RACING_ODDS_DENOMINATOR, 10_000);
});

test("payouts round down to whole points", () => {
  assert.equal(calculateRacingPayoutAmount(BigInt(100), 54_000), BigInt(540));
  assert.equal(calculateRacingPayoutAmount(BigInt(333), 27_000), BigInt(899));
  assert.equal(calculateRacingPayoutAmount(BigInt(100), 0), BigInt(0));
  assert.throws(() => calculateRacingPayoutAmount(BigInt(100), 54_000, 0));
  assert.throws(() => calculateRacingPayoutAmount(BigInt(100), 1.5));
});

test("place pays the top two up to seven horses, then the top three", () => {
  assert.equal(getRacingPlaceRank(6), 2);
  assert.equal(getRacingPlaceRank(7), 2);
  assert.equal(getRacingPlaceRank(8), 3);
  assert.equal(wins("PLACE", [1]), true);
  assert.equal(wins("PLACE", [5]), false);
  assert.equal(wins("PLACE", [5], 8), true);
});

test("win, quinella and quinella place", () => {
  assert.equal(wins("WIN", [3]), true);
  assert.equal(wins("WIN", [1]), false);
  assert.equal(wins("QUINELLA", [1, 3]), true);
  assert.equal(wins("QUINELLA", [3, 1]), true);
  assert.equal(wins("QUINELLA", [3, 5]), false);
  assert.equal(wins("QUINELLA_PLACE", [5, 3]), true);
  assert.equal(wins("QUINELLA_PLACE", [5, 2]), false);
});

test("exacta and trifecta need the exact order; trio does not", () => {
  assert.equal(wins("EXACTA", [3, 1]), true);
  assert.equal(wins("EXACTA", [1, 3]), false);
  assert.equal(wins("TRIFECTA", [3, 1, 5]), true);
  assert.equal(wins("TRIFECTA", [3, 5, 1]), false);
  assert.equal(wins("TRIO", [5, 3, 1]), true);
  assert.equal(wins("TRIO", [5, 3, 2]), false);
});

test("a selection without a rank never wins", () => {
  assert.equal(
    isRacingTicketWinner("PLACE", [{ rank: undefined, expectedRank: null }], 6),
    false,
  );
  assert.equal(
    isRacingTicketWinner("WIN", [{ rank: null, expectedRank: 1 }], 6),
    false,
  );
  assert.equal(
    isRacingTicketWinner("QUINELLA", [{ rank: 1, expectedRank: null }], 6),
    false,
  );
});

test("unordered tickets sort by horse number, ordered ones keep the order", () => {
  assert.deepEqual(
    orderRacingSelections("TRIO", [5, 1, 3], (n) => n),
    [1, 3, 5],
  );
  assert.deepEqual(
    orderRacingSelections("TRIFECTA", [5, 1, 3], (n) => n),
    [5, 1, 3],
  );
});
