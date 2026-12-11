import { BMX_RIDER_COUNT, bmxRoster } from "./riders.js";
import { runBmxRace, type BmxEventType, type BmxRace } from "./simulation.js";

// BK BMX sells win bets only, at fixed odds: every race runs the same eight
// riders, so each rider's chance comes from the same 400 practice races
// ("mc-3-0" to "mc-3-399"), and the odds pay 90% of a fair price, rounded down
// to a tenth, never below x1.2. The table below is those 400 races counted
// once; the tests run them again and fail if a change to the race model
// moves a single win, so the odds always match the model.

export const bmxOddsRules = {
  // The odds return 90% of the stakes on average.
  payoutPercent: 90,
  races: 400,
  // A rider who won fewer than 1 race in 100 is priced as 1 in 100.
  minChancePercent: 1,
  // In tenths: x1.2.
  minOdds: 12,
} as const;

export type BmxMonteCarloStats = {
  races: number;
  wins: number[];
  podiums: number[];
  // Crashes per rider, counted every time they go down.
  crashes: number[];
  dnfs: number[];
  // Slips, cased and overshot landings, pump misses, dropped and looped-out
  // manuals, washouts, and sent jumps, plus every crash.
  mistakes: number;
  crashTotal: number;
  racesWithCrash: number;
  racesWithPileup: number;
  // Won by someone other than the leader out of berm 2.
  upsets: number;
  // Won by the rider first into berm 1.
  holeshotWins: number;
  // Won by the rider first into berm 1 who never lost the lead.
  wireWins: number;
  leadChanges: number;
};

// The 400 practice races, counted: wins and crashes in roster order.
export const bmxOddsTable = {
  races: 400,
  wins: [44, 86, 23, 40, 83, 37, 53, 34],
  crashes: [243, 152, 221, 267, 162, 258, 152, 237],
} as const;

const mistakeTypes: ReadonlySet<BmxEventType> = new Set<BmxEventType>([
  "slip",
  "case",
  "over",
  "pumpmiss",
  "mandrop",
  "loopout",
  "washout",
  "send",
]);

export function createBmxMonteCarloStats(): BmxMonteCarloStats {
  return {
    races: 0,
    wins: new Array<number>(BMX_RIDER_COUNT).fill(0),
    podiums: new Array<number>(BMX_RIDER_COUNT).fill(0),
    crashes: new Array<number>(BMX_RIDER_COUNT).fill(0),
    dnfs: new Array<number>(BMX_RIDER_COUNT).fill(0),
    mistakes: 0,
    crashTotal: 0,
    racesWithCrash: 0,
    racesWithPileup: 0,
    upsets: 0,
    holeshotWins: 0,
    wireWins: 0,
    leadChanges: 0,
  };
}

// Adds one race to the counts.
export function addBmxRaceToStats(stats: BmxMonteCarloStats, race: BmxRace) {
  stats.races += 1;
  const winner = race.results[0];
  stats.wins[winner.id - 1] += 1;
  for (let k = 0; k < 3; k += 1) stats.podiums[race.results[k].id - 1] += 1;
  let crashes = 0;
  let pileups = 0;
  for (const event of race.ev) {
    if (mistakeTypes.has(event.type)) stats.mistakes += 1;
    if (event.type === "crash") {
      crashes += 1;
      stats.crashes[event.id - 1] += 1;
      if (event.cause === "pileup") pileups += 1;
    }
    if (event.type === "dnf") stats.dnfs[event.id - 1] += 1;
    if (event.type === "lead") stats.leadChanges += 1;
  }
  stats.mistakes += crashes;
  stats.crashTotal += crashes;
  if (crashes > 0) stats.racesWithCrash += 1;
  if (pileups > 0) stats.racesWithPileup += 1;
  if (race.midLeader && race.midLeader !== winner.id) stats.upsets += 1;
  if (race.holeshot === winner.id) {
    stats.holeshotWins += 1;
    const holeshot = race.ev.find((event) => event.type === "holeshot");
    const lostLead = race.ev.some(
      (event) =>
        event.type === "lead" &&
        holeshot !== undefined &&
        event.t > holeshot.t &&
        event.id !== winner.id,
    );
    if (!lostLead) stats.wireWins += 1;
  }
}

// Runs the practice races from `from` up to `to` (out of 400) into `stats`.
export function runBmxMonteCarlo(
  from: number,
  to: number,
  stats: BmxMonteCarloStats = createBmxMonteCarloStats(),
): BmxMonteCarloStats {
  for (let index = from; index < to; index += 1) {
    addBmxRaceToStats(stats, runBmxRace(`mc-3-${index}`));
  }
  return stats;
}

// A rider's chance to win, from the table.
export function getBmxWinChance(riderId: number): number {
  const index = riderId - 1;
  return bmxOddsTable.wins[index] / bmxOddsTable.races;
}

// A rider's crashes per race, from the table.
export function getBmxCrashRate(riderId: number): number {
  const index = riderId - 1;
  return bmxOddsTable.crashes[index] / bmxOddsTable.races;
}

// Win odds in tenths (63 is x6.3) for `wins` out of `races`: 90% of the fair
// price, rounded down to a tenth. Whole numbers only, so no rounding error
// can tip a price over a tenth.
export function getBmxOddsForRecord(wins: number, races: number): number {
  const { minChancePercent, minOdds, payoutPercent } = bmxOddsRules;
  const tenths =
    wins * 100 < races * minChancePercent
      ? Math.floor((payoutPercent * 10) / minChancePercent)
      : Math.floor((payoutPercent * races) / (wins * 10));

  return Math.max(minOdds, tenths);
}

// A rider's win odds in tenths, or null for a rider not in the roster.
export function getBmxOdds(riderId: number): number | null {
  if (!bmxRoster.some((rider) => rider.id === riderId)) return null;
  return getBmxOddsForRecord(
    bmxOddsTable.wins[riderId - 1],
    bmxOddsTable.races,
  );
}

// Points paid back on a winning bet, stake included, rounded down.
export function getBmxPayout(stake: bigint, oddsTenths: number): bigint {
  return (stake * BigInt(oddsTenths)) / BigInt(10);
}
