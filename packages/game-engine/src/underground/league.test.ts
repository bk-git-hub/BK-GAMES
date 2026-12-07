import { describe, expect, it } from "vitest";
import { undergroundRoster } from "./fighters";
import {
  applyUndergroundBout,
  createUndergroundStandings,
  drawUndergroundMatchups,
  getUndergroundMatchupOdds,
  rankUndergroundStandings,
  undergroundRecentBoutLimit,
  type UndergroundStanding,
} from "./league";
import { createUndergroundRandom, pickUndergroundWeighted } from "./random";

function standing(
  fighterId: string,
  overrides: Partial<UndergroundStanding> = {},
): UndergroundStanding {
  return {
    fighterId,
    rating: 1_500,
    wins: 0,
    losses: 0,
    koWins: 0,
    koLosses: 0,
    streak: 0,
    recent: [],
    ...overrides,
  };
}

describe("BK Underground league", () => {
  it("starts every fighter level", () => {
    const standings = createUndergroundStandings();

    expect(standings).toHaveLength(undergroundRoster.length);
    expect(standings.map((entry) => entry.fighterId)).toEqual(
      undergroundRoster.map((fighter) => fighter.id),
    );
    expect(
      standings.every(
        (entry) =>
          entry.rating === 1_500 &&
          entry.wins === 0 &&
          entry.losses === 0 &&
          entry.streak === 0,
      ),
    ).toBe(true);
  });

  it("books bouts with nobody twice, the same way for the same seed", () => {
    const standings = createUndergroundStandings();
    const first = drawUndergroundMatchups(
      standings,
      createUndergroundRandom("night-1"),
      4,
    );
    const again = drawUndergroundMatchups(
      standings,
      createUndergroundRandom("night-1"),
      4,
    );
    const fighters = first.flatMap((matchup) => [matchup.red, matchup.blue]);

    expect(first).toEqual(again);
    expect(first).toHaveLength(4);
    expect(new Set(fighters).size).toBe(8);
    expect(
      fighters.every((id) => standings.some((entry) => entry.fighterId === id)),
    ).toBe(true);
    expect(() =>
      drawUndergroundMatchups(
        standings.slice(0, 7),
        createUndergroundRandom("x"),
        4,
      ),
    ).toThrow("Cannot book");
  });

  it("books the fighters who have fought least first", () => {
    const busy = { wins: 3, losses: 2 };
    const standings = ["a", "b", "c", "d", "e", "f"].map((id) =>
      standing(id, id === "c" || id === "f" ? {} : busy),
    );

    for (let index = 0; index < 50; index += 1) {
      const [matchup] = drawUndergroundMatchups(
        standings,
        createUndergroundRandom(`fresh-${index}`),
        1,
      );
      const ids = [matchup!.red, matchup!.blue];

      expect(ids.includes("c") || ids.includes("f")).toBe(true);
    }
  });

  it("keeps a fighter away from their last few opponents", () => {
    const recent = ["b", "c", "d"].map((opponentId, index) => ({
      fightNo: index + 1,
      opponentId,
      result: "W" as const,
      method: "DECISION" as const,
      round: 3,
      odds: 200,
    }));
    const standings = [
      standing("a", { wins: 3, recent }),
      ...["b", "c", "d", "e"].map((id) => standing(id, { wins: 4 })),
    ];

    for (let index = 0; index < 50; index += 1) {
      const [matchup] = drawUndergroundMatchups(
        standings,
        createUndergroundRandom(`cooldown-${index}`),
        1,
      );

      expect([matchup!.red, matchup!.blue].sort()).toEqual(["a", "e"]);
    }
  });

  it("records a bout: results, streaks, ratings and the odds each side carried", () => {
    const before = [
      standing("taxi", { wins: 2, streak: 2, rating: 1_540 }),
      standing("sprinter", { losses: 1, streak: -1, rating: 1_480 }),
      standing("sorry"),
    ];
    const odds = getUndergroundMatchupOdds(before, {
      red: "taxi",
      blue: "sprinter",
    });
    const after = applyUndergroundBout(before, {
      fightNo: 7,
      red: "taxi",
      blue: "sprinter",
      odds,
      result: { winner: "BLUE", method: "KO", round: 2 },
    });
    const [taxi, sprinter, sorry] = after as [
      UndergroundStanding,
      UndergroundStanding,
      UndergroundStanding,
    ];

    expect(taxi).toMatchObject({
      wins: 2,
      losses: 1,
      koLosses: 1,
      koWins: 0,
      streak: -1,
    });
    expect(sprinter).toMatchObject({
      wins: 1,
      losses: 1,
      koWins: 1,
      koLosses: 0,
      streak: 1,
    });
    expect(taxi.rating).toBeLessThan(1_540);
    expect(sprinter.rating).toBeGreaterThan(1_480);
    expect(taxi.rating + sprinter.rating).toBeCloseTo(1_540 + 1_480, 6);
    expect(sprinter.recent).toEqual([
      {
        fightNo: 7,
        opponentId: "taxi",
        result: "W",
        method: "KO",
        round: 2,
        odds: odds.blue,
      },
    ]);
    expect(taxi.recent[0]).toMatchObject({
      opponentId: "sprinter",
      result: "L",
      odds: odds.red,
    });
    expect(sorry).toBe(before[2]);
  });

  it("counts a decision as neither a knockout win nor loss and caps the history", () => {
    let standings = [standing("a"), standing("b")];

    for (
      let fightNo = 1;
      fightNo <= undergroundRecentBoutLimit + 3;
      fightNo += 1
    ) {
      standings = applyUndergroundBout(standings, {
        fightNo,
        red: "a",
        blue: "b",
        odds: getUndergroundMatchupOdds(standings, { red: "a", blue: "b" }),
        result: { winner: "RED", method: "DECISION", round: 3 },
      });
    }

    const [a, b] = standings as [UndergroundStanding, UndergroundStanding];

    expect(a).toMatchObject({ wins: 13, koWins: 0, streak: 13 });
    expect(b).toMatchObject({ losses: 13, koLosses: 0, streak: -13 });
    expect(a.recent).toHaveLength(undergroundRecentBoutLimit);
    expect(a.recent[0]!.fightNo).toBe(4);
    expect(() =>
      applyUndergroundBout(standings, {
        fightNo: 99,
        red: "a",
        blue: "a",
        odds: { red: 200, blue: 200 },
        result: { winner: "RED", method: "KO", round: 1 },
      }),
    ).toThrow("themselves");
  });

  it("ranks by rating, then wins, then fewer losses", () => {
    const ranked = rankUndergroundStandings([
      standing("low", { rating: 1_400 }),
      standing("tie-more-losses", { rating: 1_550, wins: 3, losses: 2 }),
      standing("top", { rating: 1_600 }),
      standing("tie-fewer-losses", { rating: 1_550, wins: 3, losses: 1 }),
      standing("tie-more-wins", { rating: 1_550, wins: 4, losses: 4 }),
    ]);

    expect(ranked.map((entry) => entry.fighterId)).toEqual([
      "top",
      "tie-more-wins",
      "tie-fewer-losses",
      "tie-more-losses",
      "low",
    ]);
  });
});

describe("BK Underground randomness", () => {
  it("repeats a sequence for a seed and stays in [0, 1)", () => {
    const first = createUndergroundRandom("seed");
    const again = createUndergroundRandom("seed");
    const other = createUndergroundRandom("seed2");
    const values = Array.from({ length: 1_000 }, () => first());

    expect(values).toEqual(Array.from({ length: 1_000 }, () => again()));
    expect(values.every((value) => value >= 0 && value < 1)).toBe(true);
    expect(other()).not.toBe(createUndergroundRandom("seed")());
  });

  it("never picks a weightless option", () => {
    const random = createUndergroundRandom("weights");

    for (let index = 0; index < 500; index += 1) {
      expect(
        pickUndergroundWeighted(random, [
          ["never", 0],
          ["always", 2],
          ["nope", -1],
        ]),
      ).toBe("always");
    }

    expect(() => pickUndergroundWeighted(random, [["a", 0]])).toThrow(
      "positive weight",
    );
  });
});
