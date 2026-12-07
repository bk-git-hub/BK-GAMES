import {
  RACING_CARD_FIELD_SIZE,
  buildRacingCard,
  buildRacingCardOddsBoard,
  type RacingCard,
  type RacingCardOddsBoard,
} from "./racing-card.js";
import { drawRacingCardRaceResult } from "./racing-card-simulation.js";
import { RACING_STABLE } from "./racing-stable.js";

// What the crowd knows about BK Derby's horses: their records. The crowd
// never sees a horse's stats, its day or its form, only how it has finished:
// its last few runs and its career, by distance too. The odds are the
// crowd's view, so they are right on average and wrong now and then, and
// reading a horse better than the crowd is the game.
//
// Every device starts from the same pre-season, sixty races run before race
// 1, so every horse has a record from the first race. A device's own races
// add to it.

export const RACING_RECORD_RECENT_COUNT = 5;
export const RACING_PRESEASON_RACE_COUNT = 60;

// Short (1000-1200 m), middle (1400-1600 m) and long (1800-2000 m) races.
export type RacingDistanceBand = 0 | 1 | 2;

export type RacingRecentRun = {
  // Zero and below for the pre-season.
  raceNo: number;
  rank: number;
  distanceM: number;
};

export type RacingBandRecord = {
  starts: number;
  rankTotal: number;
};

export type RacingHorseRecord = {
  starts: number;
  wins: number;
  // Every finishing rank added up, for the average.
  rankTotal: number;
  // By distance band.
  bands: [RacingBandRecord, RacingBandRecord, RacingBandRecord];
  // Newest first, at most RACING_RECORD_RECENT_COUNT.
  recent: RacingRecentRun[];
};

// By stable horse id.
export type RacingStableRecords = Record<string, RacingHorseRecord>;

export type RacingRaceResultForRecords = {
  raceNo: number;
  distanceM: number;
  results: ReadonlyArray<{ horseId: string; rank: number }>;
};

// The crowd's estimate of where a horse finishes: its recent runs and its
// career average, half and half, pulled toward the middle of the field while
// it has few starts, then moved part of the way toward its average at the
// race's distance. Each rank place is worth a factor of e^crowdRankWeight in
// its chances.
const neutralRank = (RACING_CARD_FIELD_SIZE + 1) / 2;
const crowdPriorStarts = 8;
const crowdRecentShare = 0.5;
const crowdRecentWeights = [1, 0.8, 0.6, 0.45, 0.3] as const;
const crowdBandPriorStarts = 4;
const crowdBandShare = 0.5;
const crowdRankWeight = 0.7;

let preseasonRecords: RacingStableRecords | null = null;

export function getRacingDistanceBand(distanceM: number): RacingDistanceBand {
  if (distanceM <= 1_200) {
    return 0;
  }

  return distanceM <= 1_600 ? 1 : 2;
}

export function createRacingHorseRecord(): RacingHorseRecord {
  return {
    starts: 0,
    wins: 0,
    rankTotal: 0,
    bands: [
      { starts: 0, rankTotal: 0 },
      { starts: 0, rankTotal: 0 },
      { starts: 0, rankTotal: 0 },
    ],
    recent: [],
  };
}

// The records after a race; the records given are left as they are.
export function addRacingRaceToRecords(
  records: RacingStableRecords,
  race: RacingRaceResultForRecords,
): RacingStableRecords {
  const band = getRacingDistanceBand(race.distanceM);
  const next: RacingStableRecords = { ...records };

  for (const { horseId, rank } of race.results) {
    const record = records[horseId] ?? createRacingHorseRecord();

    next[horseId] = {
      starts: record.starts + 1,
      wins: record.wins + (rank === 1 ? 1 : 0),
      rankTotal: record.rankTotal + rank,
      bands: record.bands.map((bandRecord, index) =>
        index === band
          ? {
              starts: bandRecord.starts + 1,
              rankTotal: bandRecord.rankTotal + rank,
            }
          : { ...bandRecord },
      ) as RacingHorseRecord["bands"],
      recent: [
        { raceNo: race.raceNo, rank, distanceM: race.distanceM },
        ...record.recent.map((run) => ({ ...run })),
      ].slice(0, RACING_RECORD_RECENT_COUNT),
    };
  }

  return next;
}

// The records every device starts from: the pre-season, race
// 1 - RACING_PRESEASON_RACE_COUNT to race 0, run once from fixed seeds.
export function getRacingPreseasonRecords(): RacingStableRecords {
  if (!preseasonRecords) {
    let records: RacingStableRecords = Object.fromEntries(
      RACING_STABLE.map((horse) => [horse.horseId, createRacingHorseRecord()]),
    );

    for (
      let raceNo = 1 - RACING_PRESEASON_RACE_COUNT;
      raceNo <= 0;
      raceNo += 1
    ) {
      const card = buildRacingCard(raceNo);
      const final = drawRacingCardRaceResult({
        seed: `bk-derby-preseason:${raceNo}`,
        distanceM: card.distanceM,
        entries: card.entries.map((entry) => ({
          raceEntryId: entry.horseId,
          number: entry.number,
          strength: entry.winProbability,
        })),
      });

      records = addRacingRaceToRecords(records, {
        raceNo,
        distanceM: card.distanceM,
        results: final.map((entry) => ({
          horseId: entry.raceEntryId,
          rank: entry.finalRank,
        })),
      });
    }

    preseasonRecords = records;
  }

  return cloneRacingStableRecords(preseasonRecords);
}

export function cloneRacingStableRecords(
  records: RacingStableRecords,
): RacingStableRecords {
  return Object.fromEntries(
    Object.entries(records).map(([horseId, record]) => [
      horseId,
      cloneRecord(record),
    ]),
  );
}

export function getRacingAverageRank(record: RacingHorseRecord) {
  return record.starts > 0 ? record.rankTotal / record.starts : null;
}

export function getRacingBandAverageRank(
  record: RacingHorseRecord,
  band: RacingDistanceBand,
) {
  const bandRecord = record.bands[band];

  return bandRecord.starts > 0
    ? bandRecord.rankTotal / bandRecord.starts
    : null;
}

// Where the crowd expects the horse to finish in a six-horse field, at a
// distance band or over any distance.
export function getRacingCrowdRank(
  record: RacingHorseRecord | undefined,
  band?: RacingDistanceBand,
) {
  if (!record || record.starts === 0) {
    return neutralRank;
  }

  const career = record.rankTotal / record.starts;
  let recentTotal = 0;
  let recentWeight = 0;

  record.recent.forEach((run, index) => {
    const weight = crowdRecentWeights[index] ?? 0;

    recentTotal += run.rank * weight;
    recentWeight += weight;
  });

  const recent = recentWeight > 0 ? recentTotal / recentWeight : career;
  const blended = crowdRecentShare * recent + (1 - crowdRecentShare) * career;
  const overall =
    (blended * record.starts + neutralRank * crowdPriorStarts) /
    (record.starts + crowdPriorStarts);

  if (band === undefined) {
    return overall;
  }

  const bandRecord = record.bands[band];
  const bandRank =
    (bandRecord.rankTotal + overall * crowdBandPriorStarts) /
    (bandRecord.starts + crowdBandPriorStarts);

  return overall + crowdBandShare * (bandRank - overall);
}

// The crowd's chance for each horse to win a race at a distance, in the
// order given.
export function getRacingMarketChances(
  horseIds: readonly string[],
  records: RacingStableRecords,
  distanceM: number,
) {
  const band = getRacingDistanceBand(distanceM);
  const scores = horseIds.map((horseId) =>
    Math.exp(
      -crowdRankWeight *
        (getRacingCrowdRank(records[horseId], band) - neutralRank),
    ),
  );
  const total = scores.reduce((sum, score) => sum + score, 0);

  return scores.map((score) => score / total);
}

// The card's odds: every ticket, priced from the crowd's chances.
export function buildRacingMarketOddsBoard(
  card: Pick<RacingCard, "entries" | "distanceM">,
  records: RacingStableRecords,
  payoutRateBps: number,
): { chances: number[]; oddsBoard: RacingCardOddsBoard } {
  const chances = getRacingMarketChances(
    card.entries.map((entry) => entry.horseId),
    records,
    card.distanceM,
  );

  return {
    chances,
    oddsBoard: buildRacingCardOddsBoard(
      {
        entries: card.entries.map((entry, index) => ({
          number: entry.number,
          winProbability: chances[index] as number,
        })),
      },
      payoutRateBps,
    ),
  };
}

// Reads stored records back: every stable horse with a whole record, or
// null.
export function parseRacingStableRecords(
  value: unknown,
): RacingStableRecords | null {
  if (!isRecord(value)) {
    return null;
  }

  const records: RacingStableRecords = {};

  for (const horse of RACING_STABLE) {
    const record = value[horse.horseId];

    if (!isHorseRecord(record)) {
      return null;
    }

    records[horse.horseId] = cloneRecord(record);
  }

  return records;
}

export function isRacingHorseRecord(
  value: unknown,
): value is RacingHorseRecord {
  return isHorseRecord(value);
}

function isHorseRecord(value: unknown): value is RacingHorseRecord {
  if (
    !isRecord(value) ||
    !isCount(value.starts) ||
    !isCount(value.wins) ||
    !isCount(value.rankTotal) ||
    value.wins > value.starts ||
    value.rankTotal < value.starts ||
    value.rankTotal > value.starts * RACING_CARD_FIELD_SIZE ||
    !Array.isArray(value.bands) ||
    value.bands.length !== 3 ||
    !Array.isArray(value.recent) ||
    value.recent.length > RACING_RECORD_RECENT_COUNT ||
    value.recent.length > value.starts
  ) {
    return false;
  }

  let bandStarts = 0;

  for (const band of value.bands as unknown[]) {
    if (
      !isRecord(band) ||
      !isCount(band.starts) ||
      !isCount(band.rankTotal) ||
      band.rankTotal < band.starts ||
      band.rankTotal > band.starts * RACING_CARD_FIELD_SIZE
    ) {
      return false;
    }

    bandStarts += band.starts;
  }

  return (
    bandStarts === value.starts &&
    (value.recent as unknown[]).every(
      (run) =>
        isRecord(run) &&
        typeof run.raceNo === "number" &&
        Number.isSafeInteger(run.raceNo) &&
        typeof run.rank === "number" &&
        Number.isInteger(run.rank) &&
        run.rank >= 1 &&
        run.rank <= RACING_CARD_FIELD_SIZE &&
        typeof run.distanceM === "number" &&
        Number.isFinite(run.distanceM) &&
        run.distanceM > 0,
    )
  );
}

function cloneRecord(record: RacingHorseRecord): RacingHorseRecord {
  return {
    starts: record.starts,
    wins: record.wins,
    rankTotal: record.rankTotal,
    bands: record.bands.map((band) => ({
      starts: band.starts,
      rankTotal: band.rankTotal,
    })) as RacingHorseRecord["bands"],
    recent: record.recent.map((run) => ({
      raceNo: run.raceNo,
      rank: run.rank,
      distanceM: run.distanceM,
    })),
  };
}

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
