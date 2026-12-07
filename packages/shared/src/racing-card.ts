import { createRacingRandom, hashRacingSeed } from "./racing-random.js";
import {
  RACING_STABLE,
  type RacingRunningStyle,
  type RacingStableHorse,
} from "./racing-stable.js";
import {
  RACING_ODDS_DENOMINATOR,
  getRacingPlaceRank,
  orderRacingSelections,
} from "./racing-tickets.js";
import type { RacingBetType } from "./socket-events.js";

// A BK Derby race card: six horses from the stable, a distance, the pace
// their running styles make, and what players never see: each horse's
// condition on the day and its current form. The card gives every horse a
// strength, and the race result is drawn from those strengths (a
// Plackett-Luce draw: the winner with probability proportional to its
// strength, then the runner-up from the rest, and so on).
//
// The odds do not come from these strengths. They come from what the crowd
// can see, the horses' records (racing-form.ts), so they are sometimes wrong,
// and a player who reads a horse better than the crowd finds the value.
//
// A card depends only on its race number. Race numbers from 1 are the
// device's races; 0 and below are the pre-season that gives every horse its
// first record.

export const RACING_CARD_FIELD_SIZE = 6;
export const RACING_CARD_DISTANCES_M = [
  1_000, 1_200, 1_400, 1_600, 1_800, 2_000,
] as const;

// Odds are paid in tenths: 3.47 is paid as 3.4. A ticket never pays less
// than its stake back or more than 999.9 times it.
const minOddsTenths = 10;
const maxOddsTenths = 9_999;

// The stable runs in blocks of six races, which deal out 36 of the 40 horses
// six to a race; the first race of a block leaves out the horses of the
// block before's last race. No horse runs two races in a row, so the next
// card never depends on how the race before it ends.
const racesPerBlock = Math.floor(RACING_STABLE.length / RACING_CARD_FIELD_SIZE);
const lastRaceOfBlockStart = (racesPerBlock - 1) * RACING_CARD_FIELD_SIZE;

// A horse's form drifts between slumps and hot streaks: every
// formSpanRaces races it heads for a new level, up to formSwingPoints rating
// points either side of its usual self.
const formSpanRaces = 30;
const formSwingPoints = 4;

export type RacingCardPace = "SLOW" | "EVEN" | "FAST";

export type RacingCardCondition = -2 | -1 | 0 | 1 | 2;

export type RacingCardEntry = RacingStableHorse & {
  // Gate and saddle-cloth number, from 1.
  number: number;
  // Hidden: the horse's day, and its form, in rating points.
  condition: RacingCardCondition;
  formTrend: number;
  // Hidden: the chance to win, the horse's share of the field's strength.
  winProbability: number;
};

// The chances a set of odds is made from, by horse number.
export type RacingCardChances = {
  entries: ReadonlyArray<{ number: number; winProbability: number }>;
};

export type RacingCard = {
  raceNo: number;
  distanceM: number;
  pace: RacingCardPace;
  // In number order.
  entries: RacingCardEntry[];
};

// Odds numerators over RACING_ODDS_DENOMINATOR, by bet type and selection key
// (see getRacingCardSelectionKey).
export type RacingCardOddsBoard = Record<RacingBetType, Map<string, number>>;

// Rating points a running style gains or loses from the pace. With no front
// runner the pace is slow and the stalkers control it; one front runner gets
// an easy lead; two or more burn each other out for the closers.
const paceRatingBonus: Record<
  RacingCardPace,
  Record<RacingRunningStyle, number>
> = {
  SLOW: { FRONT: 0, STALKER: 2, MIDPACK: -1, CLOSER: -2 },
  EVEN: { FRONT: 3, STALKER: 1, MIDPACK: 0, CLOSER: -1 },
  FAST: { FRONT: -1, STALKER: -2, MIDPACK: 1, CLOSER: 2 },
};
const conditionRatingPoints = 2.5;
// Strength is (rating / ratingScale) ^ 8: ten rating points around 75 make a
// horse about 2.9 times as likely to win.
const ratingScale = 50;

export function buildRacingCard(raceNo: number): RacingCard {
  if (!Number.isSafeInteger(raceNo)) {
    throw new RangeError(`Invalid race number ${raceNo}.`);
  }

  const random = createRacingRandom(`bk-derby-card:${raceNo}`);
  const horses = getCardHorseIndexes(raceNo).map(
    (index) => RACING_STABLE[index] as RacingStableHorse,
  );
  const distanceM = RACING_CARD_DISTANCES_M[
    Math.floor(random() * RACING_CARD_DISTANCES_M.length)
  ] as number;
  const pace = getRacingCardPace(horses);
  const conditions = horses.map((horse) => drawCondition(horse, random));
  const formTrends = horses.map((horse) =>
    getRacingFormTrend(horse.horseId, raceNo),
  );
  const strengths = horses.map((horse, index) =>
    getStrength(
      getRacingCardRating(
        horse,
        distanceM,
        pace,
        conditions[index] as RacingCardCondition,
        formTrends[index] as number,
      ),
    ),
  );
  const totalStrength = strengths.reduce((total, value) => total + value, 0);

  return {
    raceNo,
    distanceM,
    pace,
    entries: horses.map((horse, index) => ({
      ...horse,
      number: index + 1,
      condition: conditions[index] as RacingCardCondition,
      formTrend: formTrends[index] as number,
      winProbability: (strengths[index] as number) / totalStrength,
    })),
  };
}

// The horse's form at a race, in rating points: a smooth drift from one
// level to the next, with each horse on its own schedule. Only the race
// number moves it, so it is the same on every device and needs no storage.
export function getRacingFormTrend(horseId: string, raceNo: number) {
  const offset =
    hashRacingSeed(`bk-derby-form-offset:${horseId}`) % formSpanRaces;
  const position = (raceNo + offset) / formSpanRaces;
  const span = Math.floor(position);
  const progress = position - span;
  const eased = progress * progress * (3 - 2 * progress);
  const from = getFormLevel(horseId, span);
  const to = getFormLevel(horseId, span + 1);

  return from + (to - from) * eased;
}

export function getRacingCardPace(
  horses: readonly Pick<RacingStableHorse, "style">[],
): RacingCardPace {
  const frontRunners = horses.filter((horse) => horse.style === "FRONT").length;

  if (frontRunners === 0) {
    return "SLOW";
  }

  return frontRunners === 1 ? "EVEN" : "FAST";
}

// Speed counts most at 1000 m and stamina at 2000 m; burst a little less as
// the distance grows.
export function getRacingCardRating(
  horse: Pick<RacingStableHorse, "speed" | "stamina" | "burst" | "style">,
  distanceM: number,
  pace: RacingCardPace,
  condition: RacingCardCondition,
  formTrend = 0,
) {
  const long = Math.min(1, Math.max(0, (distanceM - 1_000) / 1_000));

  return (
    (0.5 - 0.25 * long) * horse.speed +
    (0.15 + 0.35 * long) * horse.stamina +
    (0.35 - 0.1 * long) * horse.burst +
    paceRatingBonus[pace][horse.style] +
    condition * conditionRatingPoints +
    formTrend
  );
}

// Unordered tickets are keyed by their numbers in ascending order, ordered
// tickets in finishing order.
export function getRacingCardSelectionKey(
  betType: RacingBetType,
  entryNumbers: readonly number[],
) {
  return orderRacingSelections(betType, entryNumbers, (number) => number).join(
    "-",
  );
}

// The chance of every ticket on the card, by bet type and selection key.
export function getRacingCardProbabilities(
  card: RacingCardChances,
): Record<RacingBetType, Map<string, number>> {
  const numbers = card.entries.map((entry) => entry.number);
  const strengths = card.entries.map((entry) => entry.winProbability);
  const placeRank = getRacingPlaceRank(numbers.length);
  const probabilities: Record<RacingBetType, Map<string, number>> = {
    WIN: new Map(),
    PLACE: new Map(),
    QUINELLA: new Map(),
    EXACTA: new Map(),
    QUINELLA_PLACE: new Map(),
    TRIO: new Map(),
    TRIFECTA: new Map(),
  };
  const add = (betType: RacingBetType, selection: number[], value: number) => {
    const key = getRacingCardSelectionKey(betType, selection);
    const map = probabilities[betType];

    map.set(key, (map.get(key) ?? 0) + value);
  };
  const totalStrength = strengths.reduce((total, value) => total + value, 0);

  // Every ordered top three, with its Plackett-Luce probability.
  for (let first = 0; first < numbers.length; first += 1) {
    const firstShare = (strengths[first] as number) / totalStrength;
    const afterFirst = totalStrength - (strengths[first] as number);

    for (let second = 0; second < numbers.length; second += 1) {
      if (second === first) {
        continue;
      }

      const secondShare = (strengths[second] as number) / afterFirst;
      const afterSecond = afterFirst - (strengths[second] as number);

      for (let third = 0; third < numbers.length; third += 1) {
        if (third === first || third === second) {
          continue;
        }

        const probability =
          firstShare *
          secondShare *
          ((strengths[third] as number) / afterSecond);
        const a = numbers[first] as number;
        const b = numbers[second] as number;
        const c = numbers[third] as number;

        add("WIN", [a], probability);
        add("PLACE", [a], probability);
        add("PLACE", [b], probability);

        if (placeRank >= 3) {
          add("PLACE", [c], probability);
        }

        add("EXACTA", [a, b], probability);
        add("QUINELLA", [a, b], probability);
        add("QUINELLA_PLACE", [a, b], probability);
        add("QUINELLA_PLACE", [a, c], probability);
        add("QUINELLA_PLACE", [b, c], probability);
        add("TRIO", [a, b, c], probability);
        add("TRIFECTA", [a, b, c], probability);
      }
    }
  }

  return probabilities;
}

export function buildRacingCardOddsBoard(
  card: RacingCardChances,
  payoutRateBps: number,
): RacingCardOddsBoard {
  const probabilities = getRacingCardProbabilities(card);
  const board = {} as RacingCardOddsBoard;

  for (const betType of Object.keys(probabilities) as RacingBetType[]) {
    board[betType] = new Map(
      [...probabilities[betType]].map(([key, probability]) => [
        key,
        getRacingOddsNumeratorForProbability(probability, payoutRateBps),
      ]),
    );
  }

  return board;
}

// The odds a ticket is sold and settled at, or null for a selection the card
// has no odds for.
export function getRacingCardOddsNumerator(
  board: RacingCardOddsBoard,
  betType: RacingBetType,
  entryNumbers: readonly number[],
) {
  return (
    board[betType].get(getRacingCardSelectionKey(betType, entryNumbers)) ?? null
  );
}

// The payout rate over the chance, rounded down to a tenth.
export function getRacingOddsNumeratorForProbability(
  probability: number,
  payoutRateBps: number,
) {
  const tenths =
    probability > 0
      ? Math.floor(payoutRateBps / 1_000 / probability + 1e-9)
      : maxOddsTenths;

  return (
    Math.min(maxOddsTenths, Math.max(minOddsTenths, tenths)) *
    (RACING_ODDS_DENOMINATOR / 10)
  );
}

// The day's form, from -2 to +2: a steady horse seldom has a bad or a great
// day.
function drawCondition(
  horse: Pick<RacingStableHorse, "consistency">,
  random: () => number,
): RacingCardCondition {
  const spread = 1.5 - horse.consistency / 100;
  const swing = (random() + random() - 1) * spread * 2.5;

  return Math.min(
    2,
    Math.max(-2, Math.floor(swing + 0.5)),
  ) as RacingCardCondition;
}

// The six horses of a race, as indexes into the stable, in gate order.
function getCardHorseIndexes(raceNo: number) {
  const block = Math.floor((raceNo - 1) / racesPerBlock);
  const slot = raceNo - 1 - block * racesPerBlock;
  const order = getBlockOrder(block);
  const previousRace = new Set(
    getBlockOrder(block - 1).slice(
      lastRaceOfBlockStart,
      lastRaceOfBlockStart + RACING_CARD_FIELD_SIZE,
    ),
  );
  // Horses that ran the block before's last race leave this block's first
  // race for a horse sitting the block out or one from a middle race. The
  // block's own last race never changes, so the next block can read it.
  const swapPositions = [
    ...range(racesPerBlock * RACING_CARD_FIELD_SIZE, order.length),
    ...range(RACING_CARD_FIELD_SIZE, lastRaceOfBlockStart),
  ];

  for (let position = 0; position < RACING_CARD_FIELD_SIZE; position += 1) {
    if (!previousRace.has(order[position] as number)) {
      continue;
    }

    const swap = swapPositions.find(
      (candidate) => !previousRace.has(order[candidate] as number),
    ) as number;

    [order[position], order[swap]] = [
      order[swap] as number,
      order[position] as number,
    ];
  }

  return order.slice(
    slot * RACING_CARD_FIELD_SIZE,
    (slot + 1) * RACING_CARD_FIELD_SIZE,
  );
}

// The block's shuffled stable.
function getBlockOrder(block: number) {
  const random = createRacingRandom(`bk-derby-block:${block}`);
  const order = range(0, RACING_STABLE.length);

  for (let index = order.length - 1; index > 0; index -= 1) {
    const pick = Math.floor(random() * (index + 1));

    [order[index], order[pick]] = [
      order[pick] as number,
      order[index] as number,
    ];
  }

  return order;
}

function getFormLevel(horseId: string, span: number) {
  const random = createRacingRandom(`bk-derby-form:${horseId}:${span}`);

  return (random() * 2 - 1) * formSwingPoints;
}

function range(from: number, to: number) {
  return Array.from(
    { length: Math.max(0, to - from) },
    (_, index) => from + index,
  );
}

function getStrength(rating: number) {
  const base = Math.max(1, rating) / ratingScale;
  const squared = base * base;
  const fourth = squared * squared;

  return fourth * fourth;
}
