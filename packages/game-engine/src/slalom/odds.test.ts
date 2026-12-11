import { describe, expect, it } from "vitest";
import {
  addSlalomRaceToStats,
  createSlalomPracticeStats,
  getSlalomOdds,
  getSlalomPayout,
  getSlalomPracticeSeed,
  runSlalomPractice,
  slalomOddsRules,
} from "./odds";
import { getSlalomSignalLength, planSlalomPlayback } from "./playback";
import { isSlalomSeed, runSlalomRace } from "./simulation";

describe("BK Slalom odds", () => {
  it("pays x1.97 on either side", () => {
    expect(getSlalomOdds()).toBe(197);
    expect(slalomOddsRules).toMatchObject({ odds: 197, minBet: 100 });
    expect(slalomOddsRules).not.toHaveProperty("maxBet");
  });

  it("pays the stake times 1.97, rounded down", () => {
    expect(getSlalomPayout(BigInt(100))).toBe(BigInt(197));
    expect(getSlalomPayout(BigInt(500))).toBe(BigInt(985));
    expect(getSlalomPayout(BigInt(1000))).toBe(BigInt(1970));
    expect(getSlalomPayout(BigInt(155))).toBe(BigInt(305));
    expect(getSlalomPayout(BigInt(0))).toBe(BigInt(0));
  });

  it("draws practice seeds shaped like the device's", () => {
    expect(isSlalomSeed(getSlalomPracticeSeed(0))).toBe(true);
    expect(getSlalomPracticeSeed(1)).not.toBe(getSlalomPracticeSeed(2));
    expect(getSlalomPracticeSeed(9)).toBe(getSlalomPracticeSeed(9));
  });

  it("counts a race once", () => {
    const stats = createSlalomPracticeStats();
    const race = runSlalomRace(getSlalomPracticeSeed(7));

    addSlalomRaceToStats(stats, race);
    expect(stats.races).toBe(1);
    expect(stats.wins).toEqual({ RED: race.winner === "RED" ? 1 : 0, BLUE: race.winner === "BLUE" ? 1 : 0 });
    expect(stats.racesWithDsq).toBe(1);
    expect(stats.racesWithOut).toBe(1);
    expect(stats.within030).toBe(0);
    expect(stats.winningTimes).toEqual([race.riders[race.winner].time]);
    expect(runSlalomPractice(7, 8)).toEqual(stats);
  });

  // The balance targets of docs/24_BK_SLALOM_DESIGN.md, section 12, over the
  // same 10,000 practice races every time. RED's even chance is the course
  // draw's; the rest is the race model, which these ranges hold in place.
  it("runs 10,000 practice races to the balance targets", () => {
    const stats = runSlalomPractice(0, slalomOddsRules.practiceRaces);
    const share = (count: number) => count / stats.races;
    const times = [...stats.winningTimes].sort((a, b) => a - b);
    const at = (p: number) => times[Math.floor(p * (times.length - 1))];

    expect(stats.races).toBe(10_000);
    expect(stats.wins.RED + stats.wins.BLUE).toBe(stats.races);

    // 50:50, so every way of betting returns about 98.5%.
    expect(share(stats.wins.RED)).toBeGreaterThanOrEqual(0.485);
    expect(share(stats.wins.RED)).toBeLessThanOrEqual(0.515);
    expect(share(stats.aWins)).toBeGreaterThanOrEqual(0.485);
    expect(share(stats.aWins)).toBeLessThanOrEqual(0.515);
    for (const wins of [stats.wins.RED, stats.wins.BLUE]) {
      expect(share(wins) * 1.97).toBeGreaterThan(0.955);
      expect(share(wins) * 1.97).toBeLessThan(1.015);
    }

    // Close finishes, photo finishes, lead changes and comebacks: about one
    // race in three goes to the photo, the lead changes in four in five, and
    // the leader at gate 15 loses more than two in five.
    expect(share(stats.within010)).toBeGreaterThanOrEqual(0.51);
    expect(share(stats.within010)).toBeLessThanOrEqual(0.58);
    expect(share(stats.within030)).toBeGreaterThanOrEqual(0.84);
    expect(share(stats.within030)).toBeLessThanOrEqual(0.9);
    expect(share(stats.photoFinishes)).toBeGreaterThanOrEqual(0.27);
    expect(share(stats.photoFinishes)).toBeLessThanOrEqual(0.34);
    expect(share(stats.leadChanges)).toBeGreaterThan(0.77);
    expect(share(stats.leadChanges)).toBeLessThan(0.86);
    expect(share(stats.comebacks)).toBeGreaterThan(0.39);
    expect(share(stats.comebacks)).toBeLessThan(0.47);

    // Mistakes: a fall in about one race in fifteen, a rider out in about
    // one in fifty.
    expect(share(stats.racesWithFall)).toBeGreaterThanOrEqual(0.05);
    expect(share(stats.racesWithFall)).toBeLessThanOrEqual(0.085);
    expect(share(stats.racesWithOut)).toBeGreaterThan(0.012);
    expect(share(stats.racesWithOut)).toBeLessThan(0.028);
    expect(stats.racesWithDsq).toBeGreaterThan(0);
    expect(stats.racesWithDnf).toBeGreaterThan(0);

    // Winning times: 20 to 21.5 s, the median about 20.5 s (about 74 km/h).
    expect(at(0.01)).toBeGreaterThanOrEqual(19.8);
    expect(at(0.99)).toBeLessThanOrEqual(21.8);
    expect(at(0.5)).toBeGreaterThan(20.3);
    expect(at(0.5)).toBeLessThan(20.7);
  }, 60_000);

  // From the start signal to the result on screen: the model's 20.5 s
  // median makes it about 23.5 s, and the photo-finish review, about 6 s on
  // about one race in three, about 25.6.
  it("takes about 25.6 s from the start signal to the result", () => {
    let total = 0;
    const races = 1000;

    for (let index = 0; index < races; index += 1) {
      const race = runSlalomRace(getSlalomPracticeSeed(index));
      const pick = index % 2 === 0 ? "RED" : "BLUE";

      total += getSlalomSignalLength() + planSlalomPlayback(race, pick).decidedWall;
    }

    expect(total / races).toBeGreaterThan(24.6);
    expect(total / races).toBeLessThan(26.6);
  }, 30_000);
});
