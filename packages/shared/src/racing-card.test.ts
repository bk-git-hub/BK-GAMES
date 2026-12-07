import assert from "node:assert/strict";
import { test } from "node:test";

import {
  RACING_CARD_DISTANCES_M,
  RACING_CARD_FIELD_SIZE,
  buildRacingCard,
  buildRacingCardOddsBoard,
  getRacingCardOddsNumerator,
  getRacingCardPace,
  getRacingCardProbabilities,
  getRacingCardSelectionKey,
  getRacingFormTrend,
  getRacingOddsNumeratorForProbability,
} from "./racing-card.js";
import {
  RACING_RUNNING_STYLES,
  RACING_STABLE,
  getRacingStableHorse,
  type RacingRunningStyle,
} from "./racing-stable.js";
import { RACING_ODDS_DENOMINATOR } from "./racing-tickets.js";

const payoutRateBps = 9_000;

test("the stable has forty distinct horses, the original six first", () => {
  assert.equal(RACING_STABLE.length, 40);
  assert.equal(new Set(RACING_STABLE.map((horse) => horse.horseId)).size, 40);
  assert.equal(new Set(RACING_STABLE.map((horse) => horse.name)).size, 40);
  assert.deepEqual(
    RACING_STABLE.slice(0, 6).map((horse) => [horse.horseId, horse.name]),
    [
      ["stable-1", "Crimson Circuit"],
      ["stable-2", "Azure Relay"],
      ["stable-3", "Golden Vector"],
      ["stable-4", "Emerald Drift"],
      ["stable-5", "Ivory Signal"],
      ["stable-6", "Violet Comet"],
    ],
  );

  for (const horse of RACING_STABLE) {
    for (const stat of [
      horse.speed,
      horse.stamina,
      horse.burst,
      horse.consistency,
    ]) {
      assert.ok(Number.isInteger(stat) && stat >= 1 && stat <= 100, horse.name);
    }

    assert.match(horse.silkColor, /^#[0-9a-f]{6}$/);
    assert.equal(getRacingStableHorse(horse.horseId), horse);
  }

  for (const style of RACING_RUNNING_STYLES) {
    assert.equal(
      RACING_STABLE.filter((horse) => horse.style === style).length,
      10,
      style,
    );
  }
});

test("a race number always makes the same card of six stable horses", () => {
  for (let raceNo = 1; raceNo <= 200; raceNo += 1) {
    const card = buildRacingCard(raceNo);

    assert.deepEqual(buildRacingCard(raceNo), card);
    assert.equal(card.raceNo, raceNo);
    assert.equal(card.entries.length, RACING_CARD_FIELD_SIZE);
    assert.deepEqual(
      card.entries.map((entry) => entry.number),
      [1, 2, 3, 4, 5, 6],
    );
    assert.equal(new Set(card.entries.map((entry) => entry.horseId)).size, 6);
    assert.ok(
      (RACING_CARD_DISTANCES_M as readonly number[]).includes(card.distanceM),
    );
    assert.equal(card.pace, getRacingCardPace(card.entries));

    for (const entry of card.entries) {
      const horse = getRacingStableHorse(entry.horseId);

      assert.ok(horse);
      assert.equal(entry.name, horse.name);
      assert.equal(entry.speed, horse.speed);
      assert.ok(entry.condition >= -2 && entry.condition <= 2);
      assert.ok(entry.winProbability > 0 && entry.winProbability < 1);
    }

    assertClose(sum(card.entries.map((entry) => entry.winProbability)), 1);
  }

  // Zero and below are the pre-season.
  assert.equal(buildRacingCard(0).raceNo, 0);
  assert.equal(buildRacingCard(-59).entries.length, RACING_CARD_FIELD_SIZE);
  assert.throws(() => buildRacingCard(1.5), RangeError);
  assert.throws(() => buildRacingCard(Number.NaN), RangeError);
});

test("no horse runs two races in a row, and a block runs 36 horses once", () => {
  for (let raceNo = -60; raceNo <= 400; raceNo += 1) {
    const ran = new Set(
      buildRacingCard(raceNo).entries.map((entry) => entry.horseId),
    );

    assert.ok(
      buildRacingCard(raceNo + 1).entries.every(
        (entry) => !ran.has(entry.horseId),
      ),
      `race ${raceNo}`,
    );
  }

  for (let first = -59; first <= 400; first += 6) {
    const horses = Array.from({ length: 6 }, (_, index) =>
      buildRacingCard(first + index).entries.map((entry) => entry.horseId),
    ).flat();

    assert.equal(new Set(horses).size, 36, `block from race ${first}`);
  }
});

test("a horse's form drifts slowly within four rating points", () => {
  for (const horse of RACING_STABLE) {
    let previous = getRacingFormTrend(horse.horseId, -60);
    let lowest = previous;
    let highest = previous;

    for (let raceNo = -59; raceNo <= 600; raceNo += 1) {
      const trend = getRacingFormTrend(horse.horseId, raceNo);

      assert.ok(Math.abs(trend) <= 4, `${horse.name} ${trend}`);
      assert.ok(Math.abs(trend - previous) < 0.5, `${horse.name} ${raceNo}`);
      lowest = Math.min(lowest, trend);
      highest = Math.max(highest, trend);
      previous = trend;
    }

    // Every horse has its ups and downs.
    assert.ok(highest - lowest > 1, horse.name);
  }
});

test("every ticket on a card has a chance, and each bet type adds up", () => {
  const probabilities = getRacingCardProbabilities(buildRacingCard(7));
  // Six runners: place pays the first two, quinella place any two of three.
  const expected = {
    WIN: { count: 6, total: 1 },
    PLACE: { count: 6, total: 2 },
    QUINELLA: { count: 15, total: 1 },
    EXACTA: { count: 30, total: 1 },
    QUINELLA_PLACE: { count: 15, total: 3 },
    TRIO: { count: 20, total: 1 },
    TRIFECTA: { count: 120, total: 1 },
  } as const;

  for (const [betType, { count, total }] of Object.entries(expected)) {
    const values = [
      ...probabilities[betType as keyof typeof expected].values(),
    ];

    assert.equal(values.length, count, betType);
    assertClose(sum(values), total, betType);
    assert.ok(
      values.every((value) => value > 0),
      betType,
    );
  }

  assert.equal(getRacingCardSelectionKey("QUINELLA", [5, 2]), "2-5");
  assert.equal(getRacingCardSelectionKey("EXACTA", [5, 2]), "5-2");
  assert.equal(getRacingCardSelectionKey("TRIO", [6, 1, 3]), "1-3-6");
});

test("odds pay the payout rate of the chance, rounded down to a tenth", () => {
  for (let raceNo = 1; raceNo <= 60; raceNo += 1) {
    const card = buildRacingCard(raceNo);
    const probabilities = getRacingCardProbabilities(card);
    const board = buildRacingCardOddsBoard(card, payoutRateBps);

    for (const [betType, chances] of Object.entries(probabilities)) {
      for (const [key, probability] of chances) {
        const numerator = board[betType as keyof typeof board].get(key);

        assert.ok(numerator !== undefined, `${betType} ${key}`);
        assert.equal(numerator % 1_000, 0);

        const odds = numerator / RACING_ODDS_DENOMINATOR;
        const fairOdds = payoutRateBps / 10_000 / probability;

        if (odds > 1 && odds < 999.9) {
          assert.ok(odds <= fairOdds + 1e-9, `${betType} ${key}`);
          assert.ok(odds > fairOdds - 0.1, `${betType} ${key}`);
        }
      }
    }

    // A stronger horse never pays more to win.
    const byStrength = [...card.entries].sort(
      (left, right) => right.winProbability - left.winProbability,
    );
    const winOdds = byStrength.map(
      (entry) => getRacingCardOddsNumerator(board, "WIN", [entry.number]) ?? 0,
    );

    assert.deepEqual(
      winOdds,
      [...winOdds].sort((left, right) => left - right),
    );
  }

  assert.equal(
    getRacingCardOddsNumerator(
      buildRacingCardOddsBoard(buildRacingCard(1), payoutRateBps),
      "WIN",
      [7],
    ),
    null,
  );
  assert.equal(
    getRacingOddsNumeratorForProbability(0.95, payoutRateBps),
    10_000,
  );
  assert.equal(
    getRacingOddsNumeratorForProbability(0.25, payoutRateBps),
    36_000,
  );
  assert.equal(
    getRacingOddsNumeratorForProbability(0.000_01, payoutRateBps),
    9_999_000,
  );
});

test("no running style is favored over many cards", () => {
  const share = new Map<RacingRunningStyle, { wins: number; starts: number }>();
  const paces = { SLOW: 0, EVEN: 0, FAST: 0 };

  for (let raceNo = 1; raceNo <= 3_000; raceNo += 1) {
    const card = buildRacingCard(raceNo);

    paces[card.pace] += 1;

    for (const entry of card.entries) {
      const record = share.get(entry.style) ?? { wins: 0, starts: 0 };

      record.wins += entry.winProbability;
      record.starts += 1;
      share.set(entry.style, record);
    }
  }

  for (const [style, record] of share) {
    const winRate = record.wins / record.starts;

    assert.ok(winRate > 0.14 && winRate < 0.2, `${style} ${winRate}`);
  }

  assert.ok(Object.values(paces).every((count) => count > 300));
});

function sum(values: number[]) {
  return values.reduce((total, value) => total + value, 0);
}

function assertClose(actual: number, expected: number, message?: string) {
  assert.ok(Math.abs(actual - expected) < 1e-9, message ?? `${actual}`);
}
