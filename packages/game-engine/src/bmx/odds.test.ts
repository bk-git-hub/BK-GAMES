import { describe, expect, it } from "vitest";
import {
  bmxOddsRules,
  bmxOddsTable,
  getBmxCrashRate,
  getBmxOdds,
  getBmxOddsForRecord,
  getBmxPayout,
  getBmxWinChance,
  runBmxMonteCarlo,
} from "./odds";
import { bmxRoster } from "./riders";

describe("BK BMX odds", () => {
  // The fixed odds come from these 400 practice races: if a change to the
  // race model moves a single win or crash, this fails until the table is
  // counted again.
  it("matches a fresh count of the 400 practice races", () => {
    const stats = runBmxMonteCarlo(0, bmxOddsRules.races);

    expect(stats.races).toBe(bmxOddsTable.races);
    expect(stats.wins).toEqual([...bmxOddsTable.wins]);
    expect(stats.crashes).toEqual([...bmxOddsTable.crashes]);

    // The racing feels like the prototype's 혼전 level: about 18.7 mistakes
    // and 4.2 crashes a race, the rider first into berm 1 wins about 30%,
    // and about 1 race in 5 is won wire to wire.
    expect(stats.mistakes / stats.races).toBeGreaterThan(17.5);
    expect(stats.mistakes / stats.races).toBeLessThan(20);
    expect(stats.crashTotal / stats.races).toBeGreaterThan(3.8);
    expect(stats.crashTotal / stats.races).toBeLessThan(4.6);
    expect(stats.holeshotWins / stats.races).toBeGreaterThan(0.25);
    expect(stats.holeshotWins / stats.races).toBeLessThan(0.35);
    expect(stats.wireWins / stats.races).toBeGreaterThan(0.15);
    expect(stats.wireWins / stats.races).toBeLessThan(0.25);
  }, 30_000);

  it("adds up to every practice race", () => {
    expect(bmxOddsTable.wins.reduce((sum, wins) => sum + wins, 0)).toBe(bmxOddsTable.races);
    expect(bmxRoster.map((rider) => getBmxWinChance(rider.id)).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    expect(getBmxCrashRate(6)).toBe(264 / 400);
  });

  it("pays 90% of the fair price, rounded down to a tenth, from x1.2", () => {
    expect(bmxRoster.map((rider) => getBmxOdds(rider.id))).toEqual([80, 41, 116, 78, 55, 116, 62, 97]);

    for (const rider of bmxRoster) {
      const odds = getBmxOdds(rider.id)!;
      const back = (odds / 10) * getBmxWinChance(rider.id);

      expect(back).toBeLessThanOrEqual(0.9 + 1e-12);
      expect(back).toBeGreaterThan(0.85);
    }
  });

  it("prices exactly, with no rounding error", () => {
    // 90% of 400/45 is exactly x8.0, not x7.9.
    expect(getBmxOddsForRecord(45, 400)).toBe(80);
    expect(getBmxOddsForRecord(87, 400)).toBe(41);
    expect(getBmxOddsForRecord(400, 400)).toBe(bmxOddsRules.minOdds);
    expect(getBmxOddsForRecord(0, 400)).toBe(900);
    expect(getBmxOddsForRecord(3, 400)).toBe(900);
    expect(getBmxOddsForRecord(4, 400)).toBe(900);
    expect(getBmxOddsForRecord(5, 400)).toBe(720);
  });

  it("has no odds for a rider not in the roster", () => {
    expect(getBmxOdds(0)).toBeNull();
    expect(getBmxOdds(9)).toBeNull();
    expect(getBmxOdds(1.5)).toBeNull();
  });

  it("pays the stake times the odds, rounded down", () => {
    expect(getBmxPayout(BigInt(100), 41)).toBe(BigInt(410));
    expect(getBmxPayout(BigInt(1000), 116)).toBe(BigInt(11600));
    expect(getBmxPayout(BigInt(155), 41)).toBe(BigInt(635));
  });
});
