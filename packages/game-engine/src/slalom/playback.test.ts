import { describe, expect, it } from "vitest";
import type { SlalomSide } from "./course";
import { getSlalomPracticeSeed } from "./odds";
import {
  getSlalomPlaybackRate,
  getSlalomPlaybackTime,
  getSlalomReadyFrame,
  getSlalomSignalLength,
  getSlalomSignalState,
  hasSlalomPhotoReview,
  isSlalomPhotoFinish,
  planSlalomPlayback,
  sampleSlalomFrame,
  slalomPlaybackRules,
  type SlalomPlaybackPlan,
} from "./playback";
import {
  SLALOM_DT,
  SLALOM_FRAME_FIELDS,
  runSlalomRace,
  slalomRaceRules,
  slalomRiderStates,
  type SlalomRace,
  type SlalomRaceEvent,
} from "./simulation";

const rules = slalomPlaybackRules;
const h = rules.step;

// A race with only what the plan reads: its events, decision and photo, and
// the winner's margin across the line (RED wins; null leaves BLUE without a
// time).
function planned(
  events: SlalomRaceEvent[],
  decidedAt: number,
  photoT: number | null = null,
  margin: number | null = null,
): SlalomRace {
  const rider = (side: SlalomSide, time: number | null) => ({
    side,
    status: time === null ? ("dnf" as const) : ("finished" as const),
    time,
    falls: 0,
    gates: 20,
    splits: [null, null, null],
    reaction: 0.1,
  });

  return {
    seed: "0".repeat(64),
    aSide: "RED",
    winner: "RED",
    decidedBy: "finish",
    decidedAt,
    endTime: decidedAt + 1.5,
    margin,
    photoT,
    riders: {
      RED: rider("RED", decidedAt),
      BLUE: rider("BLUE", margin === null ? null : decidedAt + margin),
    },
    events,
    steps: Math.ceil((decidedAt + 1.5) / SLALOM_DT) + 1,
    frames: null,
  };
}

function slowSegments(plan: SlalomPlaybackPlan, rate: number) {
  return plan.segments.filter((segment) => segment.rate === rate);
}

// How long, in wall time, the segment at `index` lasts.
function lasts(plan: SlalomPlaybackPlan, index: number) {
  const next = plan.segments[index + 1];

  return (next ? next.wall : plan.endWall) - plan.segments[index].wall;
}

describe("BK Slalom start signal", () => {
  it("opens the gates 3 s after it begins, or 1 s for a replay", () => {
    expect(getSlalomSignalLength()).toBe(3);
    expect(getSlalomSignalLength(true)).toBe(1);
  });

  it("runs riders ready, attention, three beeps, then go", () => {
    const at = [0, 0.99, 1.01, 1.79, 1.81, 2.21, 2.61, 2.99, 3, 3.5];
    const states = at.map((elapsed) => getSlalomSignalState(elapsed));

    expect(states.map((state) => state.stage)).toEqual([
      "ready",
      "ready",
      "attention",
      "attention",
      "attention",
      "attention",
      "attention",
      "attention",
      "go",
      "go",
    ]);
    expect(states.map((state) => state.lights)).toEqual([0, 0, 0, 0, 1, 2, 3, 3, 4, 4]);
    expect(states[0].sinceGo).toBe(-3);
    expect(states[9].sinceGo).toBeCloseTo(0.5, 10);
  });

  it("runs the short signal for a replay", () => {
    const states = [0, 0.39, 0.41, 0.61, 0.81, 1].map((elapsed) =>
      getSlalomSignalState(elapsed, true),
    );

    expect(states.map((state) => state.stage)).toEqual([
      "attention",
      "attention",
      "attention",
      "attention",
      "attention",
      "go",
    ]);
    expect(states.map((state) => state.lights)).toEqual([0, 0, 1, 2, 3, 4]);
  });
});

describe("BK Slalom frames", () => {
  const race = runSlalomRace(getSlalomPracticeSeed(4), { record: true });

  it("starts with both riders in the start gates", () => {
    const frame = sampleSlalomFrame(race, 0);
    const ready = getSlalomReadyFrame();

    expect(frame.map((rider) => rider.side)).toEqual(["RED", "BLUE"]);
    frame.forEach((rider, index) => {
      const expected = ready[index];

      expect(rider.side).toBe(expected.side);
      expect(rider.state).toBe("ready");
      expect(rider.turn).toBe(expected.turn);
      for (const key of ["x", "y", "heading", "lean", "speed", "stateT", "skid", "spray"] as const) {
        expect(rider[key]).toBeCloseTo(expected[key], 5);
      }
    });
  });

  it("plays the recorded frames back, blending between steps", () => {
    const step = 900;
    const at = sampleSlalomFrame(race, step * SLALOM_DT);
    const base = step * 2 * SLALOM_FRAME_FIELDS;
    const frames = race.frames!;

    expect(at[0].x).toBeCloseTo(frames[base], 4);
    expect(at[0].y).toBeCloseTo(frames[base + 1], 4);
    expect(at[1].x).toBeCloseTo(frames[base + SLALOM_FRAME_FIELDS], 4);
    expect(at[0].state).toBe(slalomRiderStates[frames[base + 6]]);

    // Halfway between two steps, positions are halfway.
    const half = sampleSlalomFrame(race, (step + 0.5) * SLALOM_DT);
    const next = base + 2 * SLALOM_FRAME_FIELDS;

    expect(half[0].y).toBeCloseTo((frames[base + 1] + frames[next + 1]) / 2, 4);

    // Past the end it holds the last frame.
    expect(sampleSlalomFrame(race, 1_000)).toEqual(sampleSlalomFrame(race, race.steps * SLALOM_DT));
  });

  it("blends the turn phase across a gate without sweeping back", () => {
    const frames = race.frames!;
    let wraps = 0;

    for (let step = 60; step < race.steps; step += 1) {
      const a = step * 2 * SLALOM_FRAME_FIELDS;
      const b = a + 2 * SLALOM_FRAME_FIELDS;
      const phase = (state: number) => state === 1 || state === 2;

      if (!phase(frames[a + 6]) || !phase(frames[b + 6])) continue;
      if (frames[b + 7] > frames[a + 7] - 0.5) continue;

      wraps += 1;
      const stateT = sampleSlalomFrame(race, (step + 0.5) * SLALOM_DT)[0].stateT;

      expect(stateT).toBeGreaterThanOrEqual(0);
      expect(stateT < 0.05 || stateT > 0.95).toBe(true);
    }

    expect(wraps).toBeGreaterThan(10);
  });

  it("needs a race run with its frames", () => {
    expect(() => sampleSlalomFrame(runSlalomRace(getSlalomPracticeSeed(4)), 1)).toThrow();
  });
});

describe("BK Slalom playback", () => {
  it("works out the same plan every time, with or without the frames", () => {
    const seed = getSlalomPracticeSeed(3);
    const plan = planSlalomPlayback(runSlalomRace(seed, { record: true }), "RED");

    expect(planSlalomPlayback(runSlalomRace(seed), "RED")).toEqual(plan);
    expect(planSlalomPlayback(runSlalomRace(seed), "RED")).toEqual(plan);
  });

  it("reaches the decision on time and stops after the tail", () => {
    for (const index of [0, 3, 4, 7, 29, 57]) {
      const race = runSlalomRace(getSlalomPracticeSeed(index));

      for (const pick of [null, "RED", "BLUE"] as const) {
        const plan = planSlalomPlayback(race, pick);

        expect(plan.decidedAt).toBe(race.decidedAt);
        expect(plan.end).toBe(race.endTime);
        expect(getSlalomPlaybackTime(plan, 0)).toBe(0);
        expect(getSlalomPlaybackTime(plan, plan.endWall)).toBeCloseTo(race.endTime, 9);
        expect(getSlalomPlaybackTime(plan, plan.endWall + 10)).toBe(plan.end);

        if (plan.reviewWall === null) {
          expect(getSlalomPlaybackTime(plan, plan.decidedWall)).toBeCloseTo(race.decidedAt, 9);
          expect(plan.endWall).toBeGreaterThan(plan.decidedWall);
        } else {
          // A photo finish under review (seed 4): the result is in once the
          // review has run, after the replay stops.
          expect(plan.reviewWall).toBe(plan.endWall);
          expect(plan.decidedWall).toBeCloseTo(plan.endWall + rules.review, 9);
          expect(getSlalomPlaybackTime(plan, plan.decidedWall)).toBe(plan.end);
        }

        let last = 0;
        for (let wall = 0; wall <= Math.max(plan.endWall, plan.decidedWall) + 0.5; wall += 0.05) {
          const time = getSlalomPlaybackTime(plan, wall);

          expect(time).toBeGreaterThanOrEqual(last - 1e-9);
          last = time;
          expect([1, rules.fallRate, rules.photoRate, rules.fastForward]).toContain(
            getSlalomPlaybackRate(plan, wall),
          );
        }
      }
    }
  });

  it("plays a clean race at normal speed throughout", () => {
    const race = runSlalomRace(getSlalomPracticeSeed(0));
    const plan = planSlalomPlayback(race, "BLUE");

    expect(plan.segments).toEqual([{ wall: 0, sim: 0, rate: 1 }]);
    expect(plan.decidedWall).toBeCloseTo(race.decidedAt, 9);
    expect(plan.endWall).toBeCloseTo(race.endTime, 9);
    expect(plan.photoWall).toBeNull();
  });

  it("slows a fall to 0.4 for a second", () => {
    const race = runSlalomRace(getSlalomPracticeSeed(3));
    const fall = race.events.find((event) => event.type === "fall")!;
    const plan = planSlalomPlayback(race, null);
    const index = plan.segments.findIndex((segment) => segment.rate === rules.fallRate);
    const slow = plan.segments[index];

    expect(slow.sim).toBeGreaterThanOrEqual(fall.t);
    expect(slow.sim).toBeLessThan(fall.t + h);
    expect(lasts(plan, index)).toBeCloseTo(rules.fallSlow, 1);
    expect(plan.decidedWall).toBeGreaterThan(race.decidedAt);
  });

  it("slows a photo finish to 0.3 for 1.2 s, once", () => {
    const race = runSlalomRace(getSlalomPracticeSeed(258));
    const plan = planSlalomPlayback(race, null);
    const index = plan.segments.findIndex((segment) => segment.rate === rules.photoRate);
    const slow = plan.segments[index];

    expect(race.photoT).not.toBeNull();
    expect(slowSegments(plan, rules.photoRate)).toHaveLength(1);
    expect(slow.wall).toBe(plan.photoWall);
    expect(slow.sim).toBeGreaterThanOrEqual(race.photoT!);
    expect(slow.sim).toBeLessThan(race.photoT! + h);
    expect(lasts(plan, index)).toBeCloseTo(rules.photoSlow, 1);
    // Both riders cross the line in it.
    expect(slow.sim + rules.photoSlow * rules.photoRate).toBeGreaterThan(race.decidedAt + race.margin!);
    expect(isSlalomPhotoFinish(plan, plan.photoWall!)).toBe(true);
    expect(isSlalomPhotoFinish(plan, plan.photoWall! + rules.photoSlow)).toBe(false);
    expect(isSlalomPhotoFinish(plan, plan.photoWall! - 0.01)).toBe(false);
  });

  it("fast-forwards from a second after a rider is out to the decision", () => {
    const race = runSlalomRace(getSlalomPracticeSeed(7));
    const flag = race.events.find((event) => event.type === "dsq")!;
    const plan = planSlalomPlayback(race, "RED");
    const index = plan.segments.findIndex((segment) => segment.rate === rules.fastForward);
    const fast = plan.segments[index];

    expect(fast.sim).toBeGreaterThanOrEqual(flag.t + rules.fastForwardAfterOut);
    expect(fast.sim).toBeLessThan(flag.t + rules.fastForwardAfterOut + h);
    expect(plan.segments[index + 1].sim).toBeGreaterThanOrEqual(race.decidedAt);
    expect(plan.segments[index + 1].sim).toBeLessThan(race.decidedAt + 2 * h);
    expect(plan.decidedWall).toBeLessThan(race.decidedAt);
    expect(plan.photoWall).toBeNull();
  });

  it("slows two falls at most, the backed rider's first", () => {
    const race = planned(
      [
        { t: 5, type: "fall", side: "RED", gate: 4 },
        { t: 8, type: "fall", side: "BLUE", gate: 7 },
        { t: 12, type: "fall", side: "BLUE", gate: 10 },
      ],
      25,
    );
    const starts = (pick: SlalomSide | null) =>
      slowSegments(planSlalomPlayback(race, pick), rules.fallRate).map((segment) =>
        Math.round(segment.sim),
      );

    expect(starts(null)).toEqual([5, 8]);
    expect(starts("RED")).toEqual([5, 8]);
    expect(starts("BLUE")).toEqual([8, 12]);
  });

  it("lets a slow motion run into the fast-forward but starts none in it", () => {
    const race = planned(
      [
        { t: 10, type: "miss", side: "RED", gate: 9 },
        { t: 10.5, type: "dsq", side: "RED", gate: 9 },
        { t: 11.2, type: "fall", side: "BLUE", gate: 10 },
        { t: 15, type: "fall", side: "BLUE", gate: 13 },
      ],
      20,
    );
    const plan = planSlalomPlayback(race, "BLUE");

    expect(plan.segments.map((segment) => segment.rate)).toEqual([
      1,
      rules.fallRate,
      rules.fastForward,
      1,
    ]);
    // The fall at 11.2 slows to 11.6, then double speed to the decision.
    expect(plan.segments[1].sim).toBeCloseTo(11.2, 1);
    expect(plan.segments[2].sim).toBeCloseTo(11.2 + rules.fallSlow * rules.fallRate, 1);
    expect(plan.decidedWall).toBeCloseTo(11.2 + rules.fallSlow + (20 - 11.6) / 2, 1);
    // The tick that crosses the decision finishes at double speed.
    expect(plan.endWall - plan.decidedWall).toBeCloseTo(1.5, 1);
  });

  it("times a photo finish from the leader 4 m out", () => {
    const plan = planSlalomPlayback(planned([], 25, 24.8), null);

    expect(plan.photoWall).toBeCloseTo(24.8, 1);
    expect(plan.decidedWall).toBeCloseTo(24.8 + 0.2 / rules.photoRate, 1);
    expect(plan.endWall).toBeCloseTo(24.8 + rules.photoSlow + (26.5 - (24.8 + 0.36)), 1);
    expect(plan.reviewWall).toBeNull();
  });
});

describe("BK Slalom photo-finish review", () => {
  it("reviews a race decided at the line by less than 0.05 s, a dead heat included", () => {
    expect(rules.reviewGap).toBe(0.05);
    // Every photo finish decided at the line goes to the review.
    expect(slalomRaceRules.photoGap).toBe(rules.reviewGap);

    for (const margin of [0, 0.001, 0.016, 0.049]) {
      const race = planned([], 25, 24.8, margin);
      const plan = planSlalomPlayback(race, null);

      expect(hasSlalomPhotoReview(race)).toBe(true);
      expect(plan.reviewWall).toBe(plan.endWall);
      expect(plan.decidedWall).toBe(plan.endWall + rules.review);
    }

    for (const margin of [0.05, 0.12, null]) {
      const race = planned([], 25, 24.8, margin);
      const plan = planSlalomPlayback(race, null);

      expect(hasSlalomPhotoReview(race)).toBe(false);
      expect(plan.reviewWall).toBeNull();
      expect(plan.decidedWall).toBeLessThan(plan.endWall);
    }
  });

  it("runs once the replay stops, long enough to read a dozen frames", () => {
    const reviewed = planSlalomPlayback(planned([], 25, 24.8, 0.02), "RED");
    const clear = planSlalomPlayback(planned([], 25, 24.8, 0.08), "RED");

    expect(rules.review).toBeGreaterThanOrEqual(3);
    expect(rules.review).toBeLessThanOrEqual(4);
    // The replay plays and stops as it would without a review...
    expect(reviewed.segments).toEqual(clear.segments);
    expect(reviewed.endWall).toBe(clear.endWall);
    expect(reviewed.photoWall).toBe(clear.photoWall);
    // ...and the result, in as the winner crosses the line without one,
    // waits for the review to run from the stop.
    expect(clear.decidedWall).toBeLessThan(clear.endWall);
    expect(reviewed.decidedWall).toBe(clear.endWall + rules.review);

    // Nothing moves in the review: the race holds its last frame.
    for (let wall = reviewed.endWall; wall <= reviewed.decidedWall + 1; wall += 0.25) {
      expect(getSlalomPlaybackTime(reviewed, wall)).toBe(reviewed.end);
      expect(getSlalomPlaybackRate(reviewed, wall)).toBe(1);
      expect(isSlalomPhotoFinish(reviewed, wall)).toBe(false);
    }
  });

  it("reviews only races decided at the line", () => {
    // A rider out decides the race, however close the finish would have been.
    const out: SlalomRace = { ...planned([], 25, 24.8, 0.02), decidedBy: "dsq" };

    expect(hasSlalomPhotoReview(out)).toBe(false);
    expect(planSlalomPlayback(out, null).reviewWall).toBeNull();

    // A DSQ and a DNF.
    for (const index of [7, 57]) {
      const race = runSlalomRace(getSlalomPracticeSeed(index));

      expect(race.decidedBy).not.toBe("finish");
      expect(hasSlalomPhotoReview(race)).toBe(false);
      expect(planSlalomPlayback(race, "RED").reviewWall).toBeNull();
    }
  });

  it("reviews practice race 258, decided by 0.013 s, after both riders are across", () => {
    const race = runSlalomRace(getSlalomPracticeSeed(258));

    for (const pick of [null, "RED", "BLUE"] as const) {
      const plan = planSlalomPlayback(race, pick);

      expect(race.margin).toBe(0.013);
      expect(hasSlalomPhotoReview(race)).toBe(true);
      expect(plan.reviewWall).toBe(plan.endWall);
      expect(plan.decidedWall - plan.endWall).toBeCloseTo(rules.review, 9);
      // The second rider crosses in the replay, well before it stops.
      expect(race.decidedAt + race.margin!).toBeLessThan(getSlalomPlaybackTime(plan, plan.reviewWall!));
      expect(isSlalomPhotoFinish(plan, plan.reviewWall!)).toBe(false);
    }
  });
});
