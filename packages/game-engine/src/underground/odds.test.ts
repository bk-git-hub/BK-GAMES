import { describe, expect, it } from "vitest";
import {
  assertUndergroundOdds,
  formatUndergroundOdds,
  getUndergroundOdds,
  getUndergroundPayout,
  getUndergroundSlipOdds,
  getUndergroundWinChance,
  isUndergroundOdds,
  rateUndergroundBout,
  undergroundOddsRange,
  undergroundPricingScale,
  undergroundRatingScale,
  undergroundStartRating,
} from "./odds";

describe("BK Underground odds", () => {
  it("pays x2.00 either way between two fresh fighters", () => {
    expect(
      getUndergroundOdds(undergroundStartRating, undergroundStartRating),
    ).toEqual({
      red: 200,
      blue: 200,
    });
  });

  it("prices the better record shorter, with no house margin", () => {
    const odds = getUndergroundOdds(1_620, 1_480);
    const chance = getUndergroundWinChance(
      1_620,
      1_480,
      undergroundPricingScale,
    );

    expect(odds.red).toBeLessThan(200);
    expect(odds.blue).toBeGreaterThan(200);
    expect(odds.red).toBe(Math.round(100 / chance));
    expect(odds.blue).toBe(Math.round(100 / (1 - chance)));
    // Fair prices: the implied chances add up to about one.
    expect(100 / odds.red + 100 / odds.blue).toBeCloseTo(1, 2);
  });

  it("reads a rating gap more gently for the odds than for the ratings", () => {
    // Records overstate how far apart two fighters really are, so the odds
    // read the gap on a wider scale: x1.50 / x3.02 rather than x1.45 / x3.24.
    expect(undergroundPricingScale).toBeGreaterThan(undergroundRatingScale);
    expect(getUndergroundOdds(1_620, 1_480)).toEqual({ red: 150, blue: 302 });
    expect(getUndergroundWinChance(1_620, 1_480)).toBeGreaterThan(
      getUndergroundWinChance(1_620, 1_480, undergroundPricingScale),
    );
  });

  it("keeps lopsided odds inside the range", () => {
    expect(getUndergroundOdds(2_400, 1_000)).toEqual({
      red: undergroundOddsRange.min,
      blue: undergroundOddsRange.max,
    });
    expect(getUndergroundOdds(1_000, 2_400)).toEqual({
      red: undergroundOddsRange.max,
      blue: undergroundOddsRange.min,
    });
  });

  it("moves ratings by what the result was worth", () => {
    expect(rateUndergroundBout(1_500, 1_500)).toEqual({
      winner: 1_520,
      loser: 1_480,
    });

    const upset = rateUndergroundBout(1_400, 1_600);
    const expected = rateUndergroundBout(1_600, 1_400);

    expect(upset.winner - 1_400).toBeGreaterThan(expected.winner - 1_600);
    expect(upset.winner + upset.loser).toBeCloseTo(3_000, 6);
  });

  it("pays the stake times the odds, rounded down", () => {
    expect(getUndergroundPayout(BigInt(5_000), 337)).toBe(BigInt(16_850));
    expect(getUndergroundPayout(BigInt(101), 142)).toBe(BigInt(143));
    expect(getUndergroundPayout(BigInt(100), 200)).toBe(BigInt(200));
    expect(() => getUndergroundPayout(BigInt(100), 1.5)).toThrow(
      "whole hundredths",
    );
  });

  it("pays a combined slip at the product of its odds, rounded down once", () => {
    expect(getUndergroundPayout(BigInt(1_000), [200, 337])).toBe(BigInt(6_740));
    // 1000 x 1.33 x 1.33 = 1768.9
    expect(getUndergroundPayout(BigInt(1_000), [133, 133])).toBe(BigInt(1_768));
    expect(getUndergroundPayout(BigInt(5_000), [337])).toBe(
      getUndergroundPayout(BigInt(5_000), 337),
    );
    expect(
      getUndergroundPayout(BigInt(6_000), [1_500, 1_500, 1_500, 1_500, 1_500]),
    ).toBe(BigInt(4_556_250_000));
    expect(() => getUndergroundPayout(BigInt(100), [])).toThrow("at least one");
    expect(() => getUndergroundPayout(BigInt(100), [200, 99])).toThrow(
      "whole hundredths",
    );
  });

  it("shows a slip's combined odds in hundredths", () => {
    expect(getUndergroundSlipOdds([200])).toBe(200);
    expect(getUndergroundSlipOdds([200, 337])).toBe(674);
    expect(getUndergroundSlipOdds([133, 133])).toBe(176);
    expect(getUndergroundSlipOdds([200, 200, 200, 200, 200])).toBe(3_200);
    expect(() => getUndergroundSlipOdds([])).toThrow("at least one");
  });

  it("knows valid odds and prints them", () => {
    expect(isUndergroundOdds(110)).toBe(true);
    expect(isUndergroundOdds(1_500)).toBe(true);
    expect(isUndergroundOdds(109)).toBe(false);
    expect(isUndergroundOdds(1_501)).toBe(false);
    expect(isUndergroundOdds("200")).toBe(false);
    expect(() => assertUndergroundOdds(2.5)).toThrow();
    expect(formatUndergroundOdds(142)).toBe("x1.42");
    expect(formatUndergroundOdds(200)).toBe("x2.00");
  });
});
