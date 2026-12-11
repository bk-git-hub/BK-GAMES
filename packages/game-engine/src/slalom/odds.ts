import { slalomSides, type SlalomSide } from "./course.js";
import { createSlalomSeedFromKey } from "./random.js";
import { runSlalomRace, type SlalomRace } from "./simulation.js";

// BK Slalom sells one bet, the side that wins, at the same fixed odds on
// both: x1.97. The course draw makes every race an exact 50:50 whatever the
// race model does (see simulation), so either side returns 98.5% of the
// stakes on average and the odds never need counting again. The practice
// races below measure the race model against its balance targets
// (docs/24_BK_SLALOM_DESIGN.md, section 12); they set no price.

export const slalomOddsRules = {
  // In hundredths: x1.97, on RED and BLUE alike.
  odds: 197,
  // Points on one bet, whole numbers: at least this, at most the whole
  // wallet.
  minBet: 100,
  // The practice races the tests run: "slalom-practice|0" to "|9999".
  practiceRaces: 10_000,
} as const;

// The odds on either side, in hundredths.
export function getSlalomOdds(): number {
  return slalomOddsRules.odds;
}

// Points paid back on a winning bet, stake included, rounded down: 100 pays
// 197, 155 pays 305.
export function getSlalomPayout(stake: bigint): bigint {
  return (stake * BigInt(slalomOddsRules.odds)) / BigInt(100);
}

// The seed of practice race `index`.
export function getSlalomPracticeSeed(index: number): string {
  return createSlalomSeedFromKey(`slalom-practice|${index}`);
}

export type SlalomPracticeStats = {
  races: number;
  wins: Record<SlalomSide, number>;
  // Races won by rider A, whichever course they drew.
  aWins: number;
  // Races decided by 0.10 s or less, and by 0.30 s or less, both riders
  // across the line.
  within010: number;
  within030: number;
  photoFinishes: number;
  // Races whose leader changed at least once between the splits (gates 5,
  // 10 and 15) and the finish.
  leadChanges: number;
  // Races won by the rider behind at gate 15.
  comebacks: number;
  racesWithFall: number;
  // Races with a disqualification or a rider who did not finish.
  racesWithOut: number;
  racesWithDsq: number;
  racesWithDnf: number;
  falls: number;
  lateLines: number;
  edgeCatches: number;
  // The winner's time in every race won across the line, in race order.
  winningTimes: number[];
};

export function createSlalomPracticeStats(): SlalomPracticeStats {
  return {
    races: 0,
    wins: { RED: 0, BLUE: 0 },
    aWins: 0,
    within010: 0,
    within030: 0,
    photoFinishes: 0,
    leadChanges: 0,
    comebacks: 0,
    racesWithFall: 0,
    racesWithOut: 0,
    racesWithDsq: 0,
    racesWithDnf: 0,
    falls: 0,
    lateLines: 0,
    edgeCatches: 0,
    winningTimes: [],
  };
}

// Who was ahead at each split both riders passed, in split order; null for
// a dead heat.
function getSplitLeaders(race: SlalomRace): (SlalomSide | null)[] {
  const leaders: (SlalomSide | null)[] = [];
  const red = race.riders.RED.splits;
  const blue = race.riders.BLUE.splits;

  for (let k = 0; k < red.length; k += 1) {
    const r = red[k];
    const b = blue[k];

    if (r !== null && b !== null) {
      leaders.push(r < b ? "RED" : b < r ? "BLUE" : null);
    }
  }

  return leaders;
}

// Adds one race to the counts.
export function addSlalomRaceToStats(
  stats: SlalomPracticeStats,
  race: SlalomRace,
) {
  stats.races += 1;
  stats.wins[race.winner] += 1;
  if (race.winner === race.aSide) stats.aWins += 1;

  if (race.margin !== null) {
    if (race.margin <= 0.1) stats.within010 += 1;
    if (race.margin <= 0.3) stats.within030 += 1;
  }

  const winnerTime = race.riders[race.winner].time;

  if (winnerTime !== null) stats.winningTimes.push(winnerTime);

  const leaders = getSplitLeaders(race);
  const ahead = new Set(
    [...leaders, race.winner].filter((side) => side !== null),
  );

  if (ahead.size > 1) stats.leadChanges += 1;

  const atGate15 = leaders.length === 3 ? leaders[2] : null;

  if (atGate15 !== null && atGate15 !== race.winner) stats.comebacks += 1;

  let falls = 0;
  let dsq = false;
  let dnf = false;

  for (const side of slalomSides) {
    const rider = race.riders[side];

    falls += rider.falls;
    if (rider.status === "dsq") dsq = true;
    if (rider.status === "dnf") dnf = true;
  }

  stats.falls += falls;
  if (falls > 0) stats.racesWithFall += 1;
  if (dsq) stats.racesWithDsq += 1;
  if (dnf) stats.racesWithDnf += 1;
  if (dsq || dnf) stats.racesWithOut += 1;

  for (const event of race.events) {
    if (event.type === "late") stats.lateLines += 1;
    else if (event.type === "edge") stats.edgeCatches += 1;
    else if (event.type === "photoFinish") stats.photoFinishes += 1;
  }
}

// Runs the practice races from `from` up to `to` into `stats`.
export function runSlalomPractice(
  from: number,
  to: number,
  stats: SlalomPracticeStats = createSlalomPracticeStats(),
): SlalomPracticeStats {
  for (let index = from; index < to; index += 1) {
    addSlalomRaceToStats(stats, runSlalomRace(getSlalomPracticeSeed(index)));
  }

  return stats;
}
