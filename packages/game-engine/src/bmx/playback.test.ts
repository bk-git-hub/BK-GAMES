import { describe, expect, it } from "vitest";
import {
  bmxPlaybackRules,
  getBmxCadenceLength,
  getBmxCadenceState,
  getBmxGateFrame,
  getBmxPlaybackRate,
  getBmxPlaybackTime,
  isBmxPhotoFinish,
  planBmxPlayback,
  sampleBmxFrame,
} from "./playback";
import { BMX_FRAME_FIELDS, bmxModes, runBmxRace } from "./simulation";

describe("BK BMX gate call", () => {
  it("drops the gate after the call, the seed's wait, and four lights", () => {
    expect(getBmxCadenceLength(0)).toBeCloseTo(3.16, 10);
    expect(getBmxCadenceLength(2)).toBeCloseTo(4.16, 10);
    // A replay runs the short call.
    expect(getBmxCadenceLength(2, true)).toBeCloseTo(0.96, 10);
  });

  it("runs intro, ready, watch, the lights, then go", () => {
    const delay = 1;
    const stages = [0, 1.31, 2.3, 3.31, 3.43, 3.55, 3.67].map((elapsed) =>
      getBmxCadenceState(elapsed, delay),
    );

    expect(stages.map((state) => state.stage)).toEqual([
      "intro",
      "ready",
      "watch",
      "watch",
      "watch",
      "watch",
      "go",
    ]);
    expect(stages.map((state) => state.lights)).toEqual([0, 0, 0, 1, 2, 3, 4]);
    expect(stages[6].sinceGo).toBeCloseTo(0.01, 10);
  });
});

describe("BK BMX playback", () => {
  const race = runBmxRace("playback-0", { record: true });

  it("plays the recorded frames back, blending between steps", () => {
    const frame = sampleBmxFrame(race, 0);

    expect(frame).toHaveLength(8);
    frame.forEach((rider, index) => {
      expect(rider.i).toBe(index);
      expect(rider.mode).toBe(bmxModes.gate);
    });

    const gate = getBmxGateFrame(race.lanes);
    gate.forEach((rider, index) => {
      expect(rider.lat).toBeCloseTo(frame[index].lat, 5);
      expect(rider.x).toBeCloseTo(frame[index].x, 5);
    });

    // On a step, a frame is the recorded values.
    const step = 600;
    const at = sampleBmxFrame(race, step / 60);
    const base = step * 8 * BMX_FRAME_FIELDS;
    expect(at[0].x).toBeCloseTo(race.frames![base], 4);
    expect(at[0].lat).toBeCloseTo(race.frames![base + 2], 4);

    // Past the end it holds the last frame.
    expect(sampleBmxFrame(race, 1_000)).toEqual(sampleBmxFrame(race, race.steps / 60));
  });

  it("needs a race run with its frames", () => {
    expect(() => sampleBmxFrame(runBmxRace("playback-0"), 1)).toThrow();
  });

  it("works out the same plan every time", () => {
    expect(planBmxPlayback(race, 3)).toEqual(planBmxPlayback(race, 3));
  });

  it("reaches the last rider at the reveal and stops after the tail", () => {
    for (const seed of ["playback-0", "playback-1", "playback-2", "playback-3"]) {
      const recorded = runBmxRace(seed, { record: true });

      for (const pick of [null, 1, 6]) {
        const plan = planBmxPlayback(recorded, pick);

        expect(getBmxPlaybackTime(plan, 0)).toBe(0);
        expect(getBmxPlaybackTime(plan, plan.revealWall)).toBeCloseTo(recorded.endT, 9);
        expect(getBmxPlaybackTime(plan, plan.endWall)).toBeCloseTo(
          recorded.endT + bmxPlaybackRules.tail,
          9,
        );
        expect(getBmxPlaybackTime(plan, plan.endWall + 10)).toBe(plan.end);
        expect(plan.endWall).toBeGreaterThan(plan.revealWall);

        let last = 0;
        for (let wall = 0; wall <= plan.endWall + 0.5; wall += 0.05) {
          const time = getBmxPlaybackTime(plan, wall);
          expect(time).toBeGreaterThanOrEqual(last - 1e-9);
          last = time;
          expect([1, 0.3, 3]).toContain(getBmxPlaybackRate(plan, wall));
        }
      }
    }
  });

  it("slows big crashes and fast-forwards after the podium", () => {
    let slowed = 0;
    let fast = 0;

    for (let index = 0; index < 12; index += 1) {
      const recorded = runBmxRace(`slow-${index}`, { record: true });
      const plan = planBmxPlayback(recorded, null);
      const rates = plan.segments.map((segment) => segment.rate);

      if (rates.includes(bmxPlaybackRules.slowMotion)) slowed += 1;
      if (rates.includes(bmxPlaybackRules.fastForward)) fast += 1;

      // No fast-forward before the third rider is in.
      const third = recorded.results[2].time;
      for (const segment of plan.segments) {
        if (segment.rate === bmxPlaybackRules.fastForward) {
          expect(third).not.toBeNull();
          expect(segment.sim).toBeGreaterThanOrEqual(third! + 1);
        }
      }
      if (plan.photoWall !== null) {
        expect(isBmxPhotoFinish(plan, plan.photoWall)).toBe(true);
        expect(isBmxPhotoFinish(plan, plan.photoWall + bmxPlaybackRules.photoSlow)).toBe(false);
      }
    }

    expect(slowed).toBeGreaterThan(6);
    expect(fast).toBeGreaterThan(6);
  });
});
