import { describe, expect, it } from "vitest";
import { BMX_RIDER_COUNT, bmxRoster, getBmxRider } from "./riders";
import {
  BMX_FRAME_FIELDS,
  bmxEngineVersion,
  runBmxRace,
  type BmxRace,
} from "./simulation";

function withoutFrames(race: BmxRace) {
  return { ...race, frames: null };
}

describe("BK BMX race simulation", () => {
  it("runs the same race from the same seed", () => {
    expect(runBmxRace("same-seed")).toEqual(runBmxRace("same-seed"));
  });

  it("runs the same race whether or not it records the frames", () => {
    for (const seed of ["record-0", "record-1", "record-2", "mc-3-7"]) {
      const recorded = runBmxRace(seed, { record: true });

      expect(withoutFrames(recorded)).toEqual(runBmxRace(seed));
    }
  });

  it("runs a different race from a different seed", () => {
    const winners = new Set(
      Array.from({ length: 30 }, (_, index) => runBmxRace(`spread-${index}`).results[0].id),
    );

    expect(winners.size).toBeGreaterThan(3);
    expect(runBmxRace("seed-a").results).not.toEqual(runBmxRace("seed-b").results);
  });

  it("puts all eight riders in the result in finishing order", () => {
    for (let index = 0; index < 20; index += 1) {
      const race = runBmxRace(`order-${index}`);

      expect(race.results).toHaveLength(BMX_RIDER_COUNT);
      expect(race.results.map((result) => result.place)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
      expect(new Set(race.results.map((result) => result.id)).size).toBe(BMX_RIDER_COUNT);
      expect([...race.lanes].sort()).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);

      const finishers = race.results.filter((result) => result.status === "fin");
      expect(finishers.length).toBeGreaterThan(0);
      // Finishers first, in time order; the rest have no time.
      expect(race.results.slice(0, finishers.length)).toEqual(finishers);
      for (let k = 1; k < finishers.length; k += 1) {
        expect(finishers[k].time!).toBeGreaterThanOrEqual(finishers[k - 1].time!);
      }
      for (const result of race.results.slice(finishers.length)) {
        expect(result.time).toBeNull();
        expect(result.status).not.toBe("fin");
      }
      for (const result of race.results) {
        expect(result.lane).toBe(race.lanes[result.id - 1]);
        expect(result.crashes).toBeGreaterThanOrEqual(0);
        expect(result.mistakes).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it("logs the race in time order, with one finish per finisher", () => {
    const race = runBmxRace("events-0");

    for (let k = 1; k < race.ev.length; k += 1) {
      expect(race.ev[k].t).toBeGreaterThanOrEqual(race.ev[k - 1].t);
    }
    const finishes = race.ev.filter((event) => event.type === "finish");
    expect(finishes.map((event) => event.id)).toEqual(
      race.results.filter((result) => result.status === "fin").map((result) => result.id),
    );
    expect(race.ev.filter((event) => event.type === "holeshot")).toHaveLength(1);
    expect(race.holeshot).toBeGreaterThan(0);
    expect(race.ev.filter((event) => event.type === "crash")).toHaveLength(
      race.results.reduce((sum, result) => sum + result.crashes, 0),
    );
  });

  it("ends when every rider is in or out, and draws the gate wait from the seed", () => {
    for (let index = 0; index < 10; index += 1) {
      const race = runBmxRace(`end-${index}`);
      const lastFinish = Math.max(
        ...race.results.map((result) => result.time ?? 0),
      );

      expect(race.endT).toBeGreaterThanOrEqual(lastFinish);
      expect(race.endT).toBeLessThan(80);
      expect(race.gateDelay).toBeGreaterThanOrEqual(0.1);
      expect(race.gateDelay).toBeLessThan(2.7);
    }
  });

  it("records every rider at every step", () => {
    const race = runBmxRace("frames-0", { record: true });

    expect(race.frames).not.toBeNull();
    expect(race.frames!.length).toBe((race.steps + 1) * BMX_RIDER_COUNT * BMX_FRAME_FIELDS);
  });

  it("keeps the roster of eight and names the engine", () => {
    expect(bmxRoster.map((rider) => rider.id)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(getBmxRider(3)?.name).toBe("요나스 베리");
    expect(getBmxRider(9)).toBeNull();
    expect(bmxEngineVersion).toBe("bmx-v1");
  });
});
