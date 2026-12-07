import { describe, expect, it } from "vitest";
import {
  assertUndergroundFighter,
  getUndergroundFighter,
  undergroundRoster,
  type UndergroundFighter,
} from "./fighters";

describe("BK Underground roster", () => {
  it("has 40 fighters with unique ids and names", () => {
    expect(undergroundRoster).toHaveLength(40);
    expect(new Set(undergroundRoster.map((fighter) => fighter.id)).size).toBe(40);
    expect(new Set(undergroundRoster.map((fighter) => fighter.ringName)).size).toBe(40);
    expect(new Set(undergroundRoster.map((fighter) => fighter.realName)).size).toBe(40);
  });

  it("keeps every fighter within the stat, trait, build, and country rules", () => {
    for (const fighter of undergroundRoster) {
      expect(() => assertUndergroundFighter(fighter)).not.toThrow();
      expect(fighter.background.length).toBeGreaterThan(0);
      expect(new Set(fighter.traits).size).toBe(fighter.traits.length);
    }
  });

  it("includes fighters whose look hides the opposite of their numbers", () => {
    const slowButLooksFast = undergroundRoster.filter(
      (fighter) => (fighter.build === "skinny" || fighter.build === "lean") && fighter.stats.speed <= 2,
    );
    const fragileButLooksTough = undergroundRoster.filter(
      (fighter) =>
        (fighter.build === "giant" || fighter.build === "muscular") && fighter.stats.toughness <= 2,
    );

    expect(slowButLooksFast.length).toBeGreaterThan(0);
    expect(fragileButLooksTough.length).toBeGreaterThan(0);

    for (const fighter of [...slowButLooksFast, ...fragileButLooksTough]) {
      expect(fighter.twist).not.toBeNull();
    }
  });

  it("finds fighters by id and refuses unknown ids", () => {
    expect(getUndergroundFighter("onepunch").traits).toContain("LUCKY_PUNCH");
    expect(() => getUndergroundFighter("nobody")).toThrow("Unknown underground fighter");
  });

  it("rejects fighters that break the rules", () => {
    const base = getUndergroundFighter("sorry");

    expect(() =>
      assertUndergroundFighter({ ...base, stats: { ...base.stats, power: 11 } }),
    ).toThrow("stats run from 1 to 10");
    expect(() =>
      assertUndergroundFighter({ ...base, stats: { ...base.stats, speed: 2.5 } }),
    ).toThrow("stats run from 1 to 10");
    expect(() =>
      assertUndergroundFighter({
        ...base,
        traits: ["TELEPORT"] as unknown as UndergroundFighter["traits"],
      }),
    ).toThrow("unknown trait");
    expect(() => assertUndergroundFighter({ ...base, country: "Korea" })).toThrow(
      "ISO 3166-1 alpha-2",
    );
  });
});
