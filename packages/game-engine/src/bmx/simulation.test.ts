import { describe, expect, it } from "vitest";
import { BMX_RIDER_COUNT, bmxRoster, getBmxRider } from "./riders";
import {
  BMX_FRAME_FIELDS,
  bmxEngineVersion,
  bmxModes,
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

  it("has every rider manual the rollers, one to three at a time", () => {
    const pumpSections = new Set(["롤러", "리듬 섹션", "피니시 롤러"]);
    const manualRiders = new Set<number>();
    const counts = new Set<number>();
    let faults = 0;
    let manualPasses = 0;

    for (let index = 0; index < 20; index += 1) {
      const race = runBmxRace(`manual-${index}`);
      const lastManual = new Map<number, BmxRace["ev"][number]>();

      for (const event of race.ev) {
        if (event.type === "manual") {
          manualRiders.add(event.id);
          counts.add(event.n!);
          expect(pumpSections.has(event.sec!)).toBe(true);
          expect(event.rank).toBeGreaterThanOrEqual(1);
          expect(event.rank).toBeLessThanOrEqual(BMX_RIDER_COUNT);
          lastManual.set(event.id, event);
        }
        const fault =
          event.type === "mandrop" ||
          event.type === "loopout" ||
          (event.type === "crash" && (event.cause === "mandrop" || event.cause === "loopout"));
        if (fault) {
          // A dropped front wheel or a loop-out only ends a manual under way.
          const manual = lastManual.get(event.id);
          expect(manual?.sec).toBe(event.sec);
          faults += 1;
        }
        if (event.type === "lead" && event.how === "manual") manualPasses += 1;
      }
    }

    expect([...manualRiders].sort()).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect([...counts].sort()).toEqual([1, 2, 3]);
    expect(faults).toBeGreaterThan(0);
    expect(manualPasses).toBeGreaterThan(0);
  });

  it("lifts the front wheel in a manual and pedals forward", () => {
    const fields = BMX_FRAME_FIELDS;

    for (let index = 0; index < 5; index += 1) {
      const race = runBmxRace(`manual-${index}`, { record: true });
      const frames = race.frames!;
      let lifted = 0;

      for (let step = 0; step <= race.steps; step += 1) {
        for (let rider = 0; rider < BMX_RIDER_COUNT; rider += 1) {
          const at = (step * BMX_RIDER_COUNT + rider) * fields;
          if (frames[at + 3] !== bmxModes.ride || frames[at + 7] === 2) continue;
          // aux in a ride: up to 1.45 for the manual lift, below 0 a stumble.
          expect(frames[at + 7]).toBeLessThanOrEqual(1.45 + 1e-6);
          if (frames[at + 7] > 0.3) lifted += 1;
        }
      }
      expect(lifted).toBeGreaterThan(0);

      // Two seconds in, every rider has pedaled down the start hill: the
      // crank angle falls as the cranks turn forward, clockwise on screen.
      for (let rider = 0; rider < BMX_RIDER_COUNT; rider += 1) {
        expect(frames[(120 * BMX_RIDER_COUNT + rider) * fields + 5]).toBeLessThan(-1);
      }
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
    expect(bmxEngineVersion).toBe("bmx-v2");
  });
});
