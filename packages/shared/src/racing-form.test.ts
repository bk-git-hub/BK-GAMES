import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";

import {
  buildRacingCard,
  getRacingCardOddsNumerator,
  getRacingOddsNumeratorForProbability,
} from "./racing-card.js";
import { drawRacingCardRaceResult } from "./racing-card-simulation.js";
import {
  RACING_PRESEASON_RACE_COUNT,
  RACING_RECORD_RECENT_COUNT,
  addRacingRaceToRecords,
  buildRacingMarketOddsBoard,
  createRacingHorseRecord,
  getRacingAverageRank,
  getRacingBandAverageRank,
  getRacingCrowdRank,
  getRacingDistanceBand,
  getRacingMarketChances,
  getRacingPreseasonRecords,
  parseRacingStableRecords,
  type RacingHorseRecord,
} from "./racing-form.js";
import { RACING_STABLE } from "./racing-stable.js";

test("the pre-season gives every horse a record, the same on every device", () => {
  const records = getRacingPreseasonRecords();
  const all = RACING_STABLE.map((horse) => records[horse.horseId]);

  assert.ok(all.every((record) => record && record.starts > 0));
  assert.equal(
    all.reduce((total, record) => total + (record?.starts ?? 0), 0),
    RACING_PRESEASON_RACE_COUNT * 6,
  );
  assert.equal(
    all.reduce((total, record) => total + (record?.wins ?? 0), 0),
    RACING_PRESEASON_RACE_COUNT,
  );
  assert.ok(
    all.every(
      (record) =>
        record?.recent.length === RACING_RECORD_RECENT_COUNT &&
        record.recent.every((run) => run.raceNo <= 0),
    ),
  );

  // Each call is a copy, so changing one never changes the next.
  const first = RACING_STABLE[0]?.horseId ?? "";

  (records[first] as RacingHorseRecord).starts = 999;
  assert.notEqual(getRacingPreseasonRecords()[first]?.starts, 999);
  assert.deepEqual(getRacingPreseasonRecords(), getRacingPreseasonRecords());
});

test("a race adds a start, a rank and a recent run to each of its horses", () => {
  const before = {
    "stable-1": createRacingHorseRecord(),
    "stable-2": createRacingHorseRecord(),
  };
  let records = addRacingRaceToRecords(before, {
    raceNo: 1,
    distanceM: 1_400,
    results: [
      { horseId: "stable-1", rank: 1 },
      { horseId: "stable-2", rank: 4 },
    ],
  });

  assert.deepEqual(before["stable-1"], createRacingHorseRecord());
  assert.deepEqual(records["stable-1"], {
    starts: 1,
    wins: 1,
    rankTotal: 1,
    bands: [
      { starts: 0, rankTotal: 0 },
      { starts: 1, rankTotal: 1 },
      { starts: 0, rankTotal: 0 },
    ],
    recent: [{ raceNo: 1, rank: 1, distanceM: 1_400 }],
  });

  for (let raceNo = 2; raceNo <= 8; raceNo += 1) {
    records = addRacingRaceToRecords(records, {
      raceNo,
      distanceM: 2_000,
      results: [{ horseId: "stable-2", rank: raceNo % 6 || 6 }],
    });
  }

  const record = records["stable-2"] as RacingHorseRecord;

  assert.equal(record.starts, 8);
  assert.equal(record.wins, 1);
  assert.deepEqual(
    record.recent.map((run) => run.raceNo),
    [8, 7, 6, 5, 4],
  );
  assert.equal(getRacingAverageRank(record), record.rankTotal / 8);
  assert.equal(getRacingBandAverageRank(record, 1), 4);
  assert.equal(getRacingBandAverageRank(record, 0), null);
  assert.equal(getRacingAverageRank(createRacingHorseRecord()), null);
});

test("distances fall in three bands", () => {
  assert.deepEqual(
    [1_000, 1_200, 1_400, 1_600, 1_800, 2_000].map(getRacingDistanceBand),
    [0, 0, 1, 1, 2, 2],
  );
});

test("the crowd backs a horse by its record, recent runs and distance", () => {
  const unknown = getRacingCrowdRank(undefined);
  const winner = recordOf([1, 1, 2, 1, 1, 2, 1, 1], 1_200);
  const loser = recordOf([6, 5, 6, 6, 5, 6, 5, 6], 1_200);
  // Oldest run first.
  const comingBack = recordOf([6, 6, 6, 6, 6, 1, 2, 1], 1_200);
  const fadingAway = recordOf([1, 2, 1, 6, 6, 6, 6, 6], 1_200);

  assert.equal(unknown, 3.5);
  assert.ok(getRacingCrowdRank(winner) < unknown);
  assert.ok(getRacingCrowdRank(loser) > unknown);
  // Recent runs count for more than old ones.
  assert.ok(getRacingCrowdRank(comingBack) < getRacingCrowdRank(fadingAway));
  // A horse that wins short races is backed less over a long one.
  assert.ok(getRacingCrowdRank(winner, 0) < getRacingCrowdRank(winner, 2));

  const chances = getRacingMarketChances(
    ["winner", "loser", "unknown"],
    { winner, loser },
    1_200,
  );

  assertClose(
    chances.reduce((total, chance) => total + chance, 0),
    1,
  );
  assert.ok((chances[0] ?? 0) > (chances[2] ?? 0));
  assert.ok((chances[2] ?? 0) > (chances[1] ?? 0));
});

test("the card's odds come from the crowd's chances", () => {
  const records = getRacingPreseasonRecords();
  const card = buildRacingCard(1);
  const { chances, oddsBoard } = buildRacingMarketOddsBoard(
    card,
    records,
    9_000,
  );

  assert.deepEqual(
    chances,
    getRacingMarketChances(
      card.entries.map((entry) => entry.horseId),
      records,
      card.distanceM,
    ),
  );

  for (const [index, entry] of card.entries.entries()) {
    assert.equal(
      getRacingCardOddsNumerator(oddsBoard, "WIN", [entry.number]),
      getRacingOddsNumeratorForProbability(chances[index] ?? 0, 9_000),
    );
  }
});

test("the crowd's chances are right on average", () => {
  let records = getRacingPreseasonRecords();
  let predicted = 0;
  let won = 0;
  let races = 0;

  for (let raceNo = 1; raceNo <= 1_500; raceNo += 1) {
    const card = buildRacingCard(raceNo);
    const { chances } = buildRacingMarketOddsBoard(card, records, 9_000);
    const final = drawRacingCardRaceResult({
      seed: createHash("sha256").update(`crowd-${raceNo}`).digest("hex"),
      distanceM: card.distanceM,
      entries: card.entries.map((entry) => ({
        raceEntryId: entry.horseId,
        number: entry.number,
        strength: entry.winProbability,
      })),
    });
    const winner = final.find((entry) => entry.finalRank === 1);
    const favorite = chances.indexOf(Math.max(...chances));

    predicted += chances[favorite] ?? 0;
    won += card.entries[favorite]?.horseId === winner?.raceEntryId ? 1 : 0;
    races += 1;
    records = addRacingRaceToRecords(records, {
      raceNo,
      distanceM: card.distanceM,
      results: final.map((entry) => ({
        horseId: entry.raceEntryId,
        rank: entry.finalRank,
      })),
    });
  }

  // The favorite wins about as often as the crowd thinks.
  assert.ok(Math.abs(won / races - predicted / races) < 0.04);
});

test("stored records read back only whole", () => {
  const records = getRacingPreseasonRecords();
  const stored = JSON.parse(JSON.stringify(records)) as Record<
    string,
    RacingHorseRecord
  >;
  const first = RACING_STABLE[0]?.horseId ?? "";
  const record = stored[first] as RacingHorseRecord;

  assert.deepEqual(parseRacingStableRecords(stored), records);
  assert.equal(parseRacingStableRecords(null), null);
  assert.equal(parseRacingStableRecords([]), null);

  const { [first]: _missing, ...withoutOne } = stored;

  assert.equal(parseRacingStableRecords(withoutOne), null);

  for (const damaged of [
    { ...record, wins: record.starts + 1 },
    { ...record, rankTotal: record.starts - 1 },
    { ...record, starts: -1 },
    { ...record, bands: record.bands.slice(0, 2) },
    {
      ...record,
      bands: [{ starts: 0, rankTotal: 0 }, ...record.bands.slice(1)],
    },
    { ...record, recent: [{ raceNo: 0, rank: 7, distanceM: 1_200 }] },
  ]) {
    assert.equal(
      parseRacingStableRecords({ ...stored, [first]: damaged }),
      null,
    );
  }
});

function recordOf(ranks: number[], distanceM: number) {
  let records = { horse: createRacingHorseRecord() };

  // Oldest first.
  ranks.forEach((rank, index) => {
    records = addRacingRaceToRecords(records, {
      raceNo: index + 1,
      distanceM,
      results: [{ horseId: "horse", rank }],
    }) as typeof records;
  });

  return records.horse;
}

function assertClose(actual: number, expected: number) {
  assert.ok(Math.abs(actual - expected) < 1e-9, `${actual}`);
}
