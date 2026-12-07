import { describe, expect, it } from "vitest";
import { getUndergroundFighter, undergroundRoster } from "./fighters";
import {
  simulateUndergroundBout,
  undergroundBoutRules,
  type UndergroundBout,
  type UndergroundBoutEvent,
  type UndergroundCorner,
} from "./simulation";

const publicEventKeys = new Set([
  "type",
  "atMs",
  "round",
  "clockMs",
  "corner",
  "strike",
  "outcome",
  "impact",
  "counter",
  "lucky",
  "foul",
  "combo",
  "count",
  "deducted",
  "winner",
  "method",
]);

function bout(seed: string, red: string, blue: string) {
  return simulateUndergroundBout({
    seed,
    red: getUndergroundFighter(red),
    blue: getUndergroundFighter(blue),
  });
}

function bouts(count: number, red: string, blue: string) {
  return Array.from({ length: count }, (_, index) =>
    bout(`test-${index}`, red, blue),
  );
}

type StrikeEvent = Extract<UndergroundBoutEvent, { type: "STRIKE" }>;

function eventsOf<T extends UndergroundBoutEvent["type"]>(
  result: UndergroundBout,
  type: T,
): Extract<UndergroundBoutEvent, { type: T }>[] {
  return result.events.filter(
    (event): event is Extract<UndergroundBoutEvent, { type: T }> =>
      event.type === type,
  );
}

describe("BK Underground bout simulation", () => {
  it("replays the same bout from the same seed", () => {
    expect(bout("same-seed", "taxi", "sprinter")).toEqual(
      bout("same-seed", "taxi", "sprinter"),
    );
  });

  it("plays a different bout from a different seed", () => {
    const first = JSON.stringify(bout("seed-a", "taxi", "sprinter").events);
    const second = JSON.stringify(bout("seed-b", "taxi", "sprinter").events);

    expect(first).not.toBe(second);
  });

  it("never puts HP, stamina or damage in the public timeline", () => {
    for (const result of bouts(60, "gymrat", "zombie")) {
      for (const event of result.events) {
        for (const key of Object.keys(event)) {
          expect(
            publicEventKeys.has(key),
            `unexpected event field ${key}`,
          ).toBe(true);
        }
      }

      expect(JSON.stringify(result)).not.toMatch(
        /"(hp|stamina|damage|form|points)"/i,
      );
    }
  });

  it("keeps the timeline in order and ends it with the result", () => {
    for (const result of bouts(80, "elephant", "onepunch")) {
      const { events } = result;
      const last = events[events.length - 1];

      expect(events[0]).toMatchObject({
        type: "ROUND_START",
        atMs: 0,
        round: 1,
        clockMs: 0,
      });
      expect(last).toEqual({
        type: "FINISH",
        winner: result.result.winner,
        method: result.result.method,
        atMs: result.result.atMs,
        round: result.result.round,
        clockMs: result.result.clockMs,
      });
      expect(eventsOf(result, "FINISH")).toHaveLength(1);

      for (let index = 1; index < events.length; index += 1) {
        expect(events[index]!.atMs).toBeGreaterThanOrEqual(
          events[index - 1]!.atMs,
        );
      }

      for (const event of events) {
        expect(event.round).toBeGreaterThanOrEqual(1);
        expect(event.round).toBeLessThanOrEqual(undergroundBoutRules.rounds);
        expect(event.clockMs).toBeGreaterThanOrEqual(0);
        expect(event.clockMs).toBeLessThanOrEqual(undergroundBoutRules.roundMs);
      }
    }
  });

  it("decides a bout by knockout, stoppage or the judges", () => {
    const results = bouts(200, "sorry", "kebab").map((result) => result.result);
    const methods = new Set(results.map((result) => result.method));

    expect(methods).toEqual(new Set(["KO", "TKO", "DECISION"]));

    for (const result of results) {
      if (result.method === "DECISION") {
        const redCards = result.scorecards!.filter(
          (card) => card.winner === "RED",
        ).length;

        expect(result.stoppage).toBeNull();
        expect(result.round).toBe(undergroundBoutRules.rounds);
        expect(result.scorecards).toHaveLength(3);
        expect(result.winner).toBe(redCards >= 2 ? "RED" : "BLUE");
        expect(result.decision).toBe(
          redCards === 0 || redCards === 3 ? "UNANIMOUS" : "SPLIT",
        );

        for (const card of result.scorecards!) {
          if (card.red !== card.blue) {
            expect(card.winner).toBe(card.red > card.blue ? "RED" : "BLUE");
          }
        }
      } else {
        expect(result.stoppage).not.toBeNull();
        expect(result.scorecards).toBeNull();
        expect(result.decision).toBeNull();
      }

      if (result.method === "KO") {
        expect(result.stoppage).toBe("TEN_COUNT");
      }
    }
  });

  it("counts strikes and knockdowns the way the timeline shows them", () => {
    for (const result of bouts(60, "burrito", "goldspoon")) {
      for (const corner of ["RED", "BLUE"] as UndergroundCorner[]) {
        result.stats[corner].forEach((stats, index) => {
          const round = index + 1;
          const strikes = eventsOf(result, "STRIKE").filter(
            (event) => event.corner === corner && event.round === round,
          );
          const interrupted = eventsOf(result, "INTERRUPTED").filter(
            (event) => event.corner === corner && event.round === round,
          );
          const knockdowns = eventsOf(result, "KNOCKDOWN").filter(
            (event) => event.corner !== corner && event.round === round,
          );

          expect(stats.thrown).toBe(strikes.length + interrupted.length);
          expect(stats.landed).toBe(
            strikes.filter(
              (event) => event.outcome === "LANDED" || event.outcome === "CRIT",
            ).length,
          );
          expect(stats.blocked).toBe(
            strikes.filter((event) => event.outcome === "BLOCKED").length,
          );
          expect(stats.missed).toBe(
            strikes.filter((event) => event.outcome === "DODGED").length +
              interrupted.length,
          );
          expect(stats.knockdowns).toBe(knockdowns.length);
        });
      }
    }
  });

  it("counts each combo's strikes up from one, a corner at a time", () => {
    const comboStrikes = new Set(["JAB", "STRAIGHT", "HOOK", "UPPERCUT"]);
    let longest = 0;
    let uppercuts = 0;

    for (const result of bouts(80, "punctual", "taxi")) {
      const previous: Partial<Record<UndergroundCorner, StrikeEvent>> = {};

      for (const event of eventsOf(result, "STRIKE")) {
        const last = previous[event.corner];

        expect(Number.isInteger(event.combo)).toBe(true);
        expect(event.combo).toBeGreaterThanOrEqual(1);

        if (event.combo > 1) {
          expect(last).toBeDefined();
          expect(last!.combo).toBe(event.combo - 1);
          expect(last!.round).toBe(event.round);
          expect(event.atMs - last!.atMs).toBeLessThanOrEqual(400);
          // A flurry throws all its hits; a combo stops at a dodge.
          expect(event.strike === "FLURRY").toBe(last!.strike === "FLURRY");

          if (event.strike !== "FLURRY") {
            expect(comboStrikes.has(event.strike)).toBe(true);
            expect(last!.outcome).not.toBe("DODGED");
          }
        }

        // The uppercut is only ever thrown off another punch.
        if (event.strike === "UPPERCUT") {
          expect(event.combo).toBeGreaterThan(1);
          uppercuts += 1;
        }

        previous[event.corner] = event;
        longest = Math.max(longest, event.combo);
      }
    }

    expect(longest).toBeGreaterThanOrEqual(4);
    expect(uppercuts).toBeGreaterThan(0);
  });

  it("lets a run of landed strikes end in a knockdown", () => {
    const comboKnockdowns = bouts(150, "punctual", "goldspoon").flatMap(
      (result) =>
        result.events.filter((event, index) => {
          if (event.type !== "KNOCKDOWN") {
            return false;
          }

          const strike = result.events
            .slice(0, index)
            .reverse()
            .find(
              (earlier): earlier is StrikeEvent =>
                earlier.type === "STRIKE" && earlier.atMs === event.atMs,
            );

          return strike !== undefined && strike.combo >= 2;
        }),
    );

    expect(comboKnockdowns.length).toBeGreaterThan(10);
  });

  it("ends most bouts inside the distance, many of them early", () => {
    const results: UndergroundBout["result"][] = [];

    undergroundRoster.forEach((red, redIndex) => {
      undergroundRoster.slice(redIndex + 1).forEach((blue) => {
        results.push(
          simulateUndergroundBout({
            seed: `mix:${red.id}:${blue.id}`,
            red,
            blue,
          }).result,
        );
      });
    });

    const share = (test: (result: UndergroundBout["result"]) => boolean) =>
      results.filter(test).length / results.length;

    expect(results).toHaveLength(780);
    expect(share((result) => result.method === "KO")).toBeGreaterThan(0.4);
    expect(share((result) => result.method === "DECISION")).toBeLessThan(0.4);
    expect(
      share((result) => result.method !== "DECISION" && result.round === 1),
    ).toBeGreaterThan(0.08);
  });

  it("shows a trait only on the fighter who has it", () => {
    // Red: drunken old man with a second wind. Blue: a showboat who fights dirty.
    const results = bouts(150, "makgeolli", "streamer");
    const corners = (type: UndergroundBoutEvent["type"]) =>
      new Set(
        results
          .flatMap((result) =>
            result.events.filter((event) => event.type === type),
          )
          .map((event) => (event as { corner: UndergroundCorner }).corner),
      );

    expect(corners("STUMBLE")).toEqual(new Set(["RED"]));
    expect(corners("TAUNT")).toEqual(new Set(["BLUE"]));
    expect(corners("WARNING")).toEqual(new Set(["BLUE"]));
    expect(corners("SECOND_WIND")).toEqual(new Set(["RED"]));

    const strikes = results.flatMap((result) => eventsOf(result, "STRIKE"));

    expect(strikes.some((event) => event.lucky)).toBe(false);
    expect(
      strikes
        .filter((event) => event.strike === "DIRTY")
        .every((event) => event.corner === "BLUE"),
    ).toBe(true);
    expect(
      strikes.every(
        (event) => (event.strike === "DIRTY") === (event.foul !== null),
      ),
    ).toBe(true);
  });

  it("lets the slow lucky puncher win now and then, mostly by knockout", () => {
    const results = bouts(400, "onepunch", "sorry").map(
      (result) => result.result,
    );
    const wins = results.filter((result) => result.winner === "RED");
    const knockouts = wins.filter((result) => result.method !== "DECISION");

    expect(wins.length).toBeGreaterThan(20);
    expect(wins.length).toBeLessThan(200);
    expect(knockouts.length / wins.length).toBeGreaterThan(0.5);
    expect(wins.some((result) => result.lucky)).toBe(true);
  });

  it("favours the better fighter without making the bout a foregone conclusion", () => {
    const results = bouts(300, "elephant", "onepunch").map(
      (result) => result.result,
    );
    const favouriteWins = results.filter(
      (result) => result.winner === "RED",
    ).length;

    expect(favouriteWins).toBeGreaterThan(210);
    expect(favouriteWins).toBeLessThan(300);
  });

  it("refuses a bout without a seed or against oneself", () => {
    const taxi = getUndergroundFighter("taxi");

    expect(() =>
      simulateUndergroundBout({
        seed: "  ",
        red: taxi,
        blue: getUndergroundFighter("sprinter"),
      }),
    ).toThrow("needs a seed");
    expect(() =>
      simulateUndergroundBout({ seed: "x", red: taxi, blue: taxi }),
    ).toThrow("themselves");
  });
});
