import { describe, expect, it } from "vitest";
import {
  SLALOM_FENCE_X,
  SLALOM_FINISH_Y,
  SLALOM_GATE_COUNT,
  SLALOM_LANE_GAP,
  getSlalomGateX,
  getSlalomIdealLine,
  slalomSides,
  type SlalomSide,
} from "./course";
import { getSlalomPracticeSeed } from "./odds";
import { sampleSlalomFrame } from "./playback";
import { createSlalomSeedFromKey } from "./random";
import {
  SLALOM_FRAME_FIELDS,
  getOtherSlalomSide,
  getSlalomASide,
  isSlalomSeed,
  roundSlalomTime,
  runSlalomRace,
  slalomEngineVersion,
  slalomRaceRules,
  type SlalomRace,
} from "./simulation";

function withoutFrames(race: SlalomRace) {
  return { ...race, frames: null };
}

// The same seed with the course draw flipped: the last character's parity.
function flipDraw(seed: string) {
  return seed.slice(0, 63) + (parseInt(seed.charAt(63), 16) ^ 1).toString(16);
}

// Practice races of the kinds the tests need: a fall, a photo finish, a
// disqualification, a rider who stays down, and two dead heats to the
// 1/1000 s, one won by rider B and one by rider A.
const fallSeed = getSlalomPracticeSeed(3);
const photoSeed = getSlalomPracticeSeed(258);
const dsqSeed = getSlalomPracticeSeed(7);
const dnfSeed = getSlalomPracticeSeed(57);
const twoFallsSeed = getSlalomPracticeSeed(497);
const deadHeatSeed = getSlalomPracticeSeed(336);
const deadHeatASeed = getSlalomPracticeSeed(346);
// Both riders out: RED misses gate 2, BLUE gate 8; and both stay down.
const bothDsqSeed = createSlalomSeedFromKey("both-out|11004");
const bothDnfSeed = createSlalomSeedFromKey("both-out|578360");

describe("BK Slalom race simulation", () => {
  it("runs the same race from the same seed", () => {
    expect(runSlalomRace(fallSeed)).toEqual(runSlalomRace(fallSeed));
  });

  it("runs the same race whether or not it records the frames", () => {
    for (const seed of [fallSeed, photoSeed, dsqSeed, dnfSeed, twoFallsSeed, bothDsqSeed]) {
      const recorded = runSlalomRace(seed, { record: true });

      expect(recorded.frames).not.toBeNull();
      expect(withoutFrames(recorded)).toEqual(runSlalomRace(seed));
    }
  });

  it("runs a different race from a different seed", () => {
    const times = new Set(
      Array.from({ length: 20 }, (_, index) => runSlalomRace(getSlalomPracticeSeed(index)).decidedAt),
    );

    expect(times.size).toBe(20);
  });

  it("reads the course draw from the seed's last character", () => {
    expect(getSlalomASide(`${"0".repeat(63)}0`)).toBe("RED");
    expect(getSlalomASide(`${"0".repeat(63)}e`)).toBe("RED");
    expect(getSlalomASide(`${"0".repeat(63)}1`)).toBe("BLUE");
    expect(getSlalomASide(`${"0".repeat(63)}f`)).toBe("BLUE");
    expect(getOtherSlalomSide("RED")).toBe("BLUE");
    expect(getOtherSlalomSide("BLUE")).toBe("RED");
  });

  it("sets both courses the same way, side by side, as a parallel event does", () => {
    for (let n = 1; n <= SLALOM_GATE_COUNT; n += 1) {
      expect(getSlalomGateX("BLUE", n) - getSlalomGateX("RED", n)).toBe(
        SLALOM_LANE_GAP,
      );
    }

    for (let y = 0; y <= SLALOM_FINISH_Y; y += 2.5) {
      const red = getSlalomIdealLine("RED", y);
      const blue = getSlalomIdealLine("BLUE", y);

      expect(blue.x - red.x).toBeCloseTo(SLALOM_LANE_GAP, 9);
      expect(blue.heading).toBe(red.heading);
      expect(blue.turn).toBe(red.turn);
      expect(blue.curvature).toBe(red.curvature);
    }

    // So the riders turn the same way at the same moment: in a clean race
    // their turn fields agree frame by frame while both are carving.
    const race = runSlalomRace(photoSeed, { record: true });
    const frames = race.frames!;
    const fields = SLALOM_FRAME_FIELDS;
    let agree = 0;
    let checked = 0;

    for (let step = 0; step <= race.steps; step += 1) {
      const red = step * 2 * fields;
      const blue = red + fields;
      const y = Math.min(frames[red + 1], frames[blue + 1]);

      if (y > 30 && y < SLALOM_FINISH_Y - 20) {
        checked += 1;
        agree += frames[red + 3] === frames[blue + 3] ? 1 : 0;
      }
    }

    expect(checked).toBeGreaterThan(100);
    expect(agree / checked).toBeGreaterThan(0.85);
  });

  it("swaps only the colours when the course draw flips", () => {
    const other = (side: SlalomSide) => getOtherSlalomSide(side);

    for (const seed of [fallSeed, photoSeed, dsqSeed, dnfSeed, deadHeatSeed]) {
      const race = runSlalomRace(seed, { record: true });
      const flipped = runSlalomRace(flipDraw(seed), { record: true });

      expect(flipped.aSide).toBe(other(race.aSide));
      expect(flipped.winner).toBe(other(race.winner));
      expect(flipped.decidedBy).toBe(race.decidedBy);
      expect(flipped.decidedAt).toBe(race.decidedAt);
      expect(flipped.endTime).toBe(race.endTime);
      expect(flipped.margin).toBe(race.margin);
      expect(flipped.photoT).toBe(race.photoT);
      expect(flipped.steps).toBe(race.steps);
      expect(flipped.riders.RED).toEqual({ ...race.riders.BLUE, side: "RED" });
      expect(flipped.riders.BLUE).toEqual({ ...race.riders.RED, side: "BLUE" });
      expect(flipped.events).toEqual(
        race.events.map((event) => ({ ...event, side: other(event.side) })),
      );

      // On screen, each rider runs the other's run on the other course,
      // which is set the same way: x moves across by the lane gap, and the
      // rest, heading and turn included, stays.
      const a = race.frames!;
      const b = flipped.frames!;
      const fields = SLALOM_FRAME_FIELDS;

      expect(b.length).toBe(a.length);
      for (let step = 0; step <= race.steps; step += 1) {
        for (let r = 0; r < 2; r += 1) {
          const at = (step * 2 + r) * fields;
          const from = (step * 2 + (1 - r)) * fields;
          // Into the red slot from blue's, or into blue's from red's.
          const across = r === 0 ? -SLALOM_LANE_GAP : SLALOM_LANE_GAP;

          expect(b[at]).toBeCloseTo(a[from] + across, 4);
          for (let o = 1; o < fields; o += 1) {
            expect(b[at + o]).toBe(a[from + o]);
          }
        }
      }
    }
  });

  it("crowns exactly one winner by the rules", () => {
    for (let index = 0; index < 300; index += 1) {
      const race = runSlalomRace(getSlalomPracticeSeed(index));
      const winner = race.riders[race.winner];
      const loser = race.riders[getOtherSlalomSide(race.winner)];

      expect(slalomSides).toContain(race.winner);
      expect(winner.side).toBe(race.winner);
      expect(loser.side).toBe(getOtherSlalomSide(race.winner));

      if (winner.time !== null && loser.time !== null) {
        // The faster time to 1/1000 s; a dead heat to the 1/1000 s goes to
        // the first across the line (see below).
        expect(winner.time).toBeLessThanOrEqual(loser.time);
        expect(race.margin).toBe(roundSlalomTime(loser.time - winner.time));
        expect(race.decidedBy).toBe("finish");
      } else {
        expect(race.margin).toBeNull();
      }

      if (winner.time !== null) {
        expect(winner.status).toBe("finished");
        expect(winner.gates).toBe(20);
        expect(roundSlalomTime(race.decidedAt)).toBe(winner.time);
      }

      if (loser.time === null) {
        expect(["dsq", "dnf"]).toContain(loser.status);
      }

      expect(race.endTime).toBeCloseTo(race.decidedAt + slalomRaceRules.tail, 12);
      expect(race.photoT !== null).toBe(race.margin !== null && race.margin < slalomRaceRules.photoGap);
    }
  });

  it("gives a dead heat to the 1/1000 s to the first across the line", () => {
    for (const [seed, first] of [
      [deadHeatSeed, "B"],
      [deadHeatASeed, "A"],
    ] as const) {
      const race = runSlalomRace(seed, { record: true });
      const [red, blue] = sampleSlalomFrame(race, race.decidedAt);
      const winner = race.winner === "RED" ? red : blue;
      const loser = race.winner === "RED" ? blue : red;

      expect(race.riders.RED.time).toBe(race.riders.BLUE.time);
      expect(race.margin).toBe(0);
      expect(race.winner).toBe(first === "A" ? race.aSide : getOtherSlalomSide(race.aSide));
      // The winner is on the line as the race is decided; the other rider is
      // still short of it, as the photo shows.
      expect(winner.y).toBeCloseTo(SLALOM_FINISH_Y, 3);
      expect(loser.y).toBeLessThan(SLALOM_FINISH_Y);
      // The same rider wins on the other course.
      expect(runSlalomRace(flipDraw(seed)).winner).toBe(getOtherSlalomSide(race.winner));
    }
  });

  it("decides on gates passed when both riders are out", () => {
    const dsq = runSlalomRace(bothDsqSeed);

    expect(dsq.riders.RED).toMatchObject({ status: "dsq", time: null, gates: 1 });
    expect(dsq.riders.BLUE).toMatchObject({ status: "dsq", time: null, gates: 7 });
    expect(dsq.winner).toBe("BLUE");
    expect(dsq.decidedBy).toBe("dsq");
    // The second rider out decides it: the judge's flag on BLUE.
    const flags = dsq.events.filter((event) => event.type === "dsq");
    expect(flags.map((event) => event.side)).toEqual(["RED", "BLUE"]);
    expect(dsq.decidedAt).toBe(flags[1].t);

    const dnf = runSlalomRace(bothDnfSeed);

    expect(dnf.riders.RED).toMatchObject({ status: "dnf", gates: 17, falls: 1 });
    expect(dnf.riders.BLUE).toMatchObject({ status: "dnf", gates: 3, falls: 1 });
    expect(dnf.winner).toBe("RED");
    expect(dnf.decidedBy).toBe("dnf");
  });

  it("disqualifies a missed gate and lets the other rider win across the line", () => {
    const race = runSlalomRace(dsqSeed);
    const out = race.riders[getOtherSlalomSide(race.winner)];
    const miss = race.events.find((event) => event.type === "miss")!;
    const flag = race.events.find((event) => event.type === "dsq")!;

    expect(out.status).toBe("dsq");
    expect(out.time).toBeNull();
    expect(miss.side).toBe(out.side);
    expect(miss.gate).toBe(out.gates + 1);
    expect(flag.t).toBeCloseTo(miss.t + slalomRaceRules.dsqDelay, 12);
    expect(race.decidedBy).toBe("dsq");
    expect(race.riders[race.winner].status).toBe("finished");
  });

  it("logs the race in time order, one start for each rider", () => {
    for (const seed of [fallSeed, photoSeed, dsqSeed, dnfSeed, twoFallsSeed]) {
      const race = runSlalomRace(seed);

      for (let k = 1; k < race.events.length; k += 1) {
        expect(race.events[k].t).toBeGreaterThanOrEqual(race.events[k - 1].t);
      }

      for (const side of slalomSides) {
        const rider = race.riders[side];
        const mine = race.events.filter((event) => event.side === side);
        const starts = mine.filter((event) => event.type === "start");

        expect(starts).toHaveLength(1);
        expect(roundSlalomTime(starts[0].t)).toBe(rider.reaction);
        expect(starts[0].reaction).toBe(rider.reaction);
        expect(rider.reaction).toBeGreaterThanOrEqual(0.05);
        expect(rider.reaction).toBeLessThanOrEqual(0.25);
        expect(mine.filter((event) => event.type === "fall")).toHaveLength(rider.falls);
        expect(mine.filter((event) => event.type === "finish").map((event) => event.time)).toEqual(
          rider.time === null ? [] : [rider.time],
        );
        expect(mine.some((event) => event.type === "dsq")).toBe(rider.status === "dsq");
        expect(mine.some((event) => event.type === "dnf")).toBe(rider.status === "dnf");
        expect(rider.splits).toHaveLength(3);
      }

      const splits = race.events.filter((event) => event.type === "split");
      expect(splits.map((event) => event.split)).toEqual([1, 2, 3].slice(0, splits.length));
      for (const split of splits) {
        const k = split.split! - 1;
        const ahead = race.riders[split.side].splits[k]!;
        const behind = race.riders[getOtherSlalomSide(split.side)].splits[k]!;

        // The gap is worked out before the times are rounded.
        expect(Math.abs(split.gap! - (behind - ahead))).toBeLessThanOrEqual(0.0011);
      }
    }
  });

  it("brings a fallen rider back up, or leaves them down", () => {
    const race = runSlalomRace(fallSeed);
    const side = race.events.find((event) => event.type === "fall")!.side;
    const types = race.events.filter((event) => event.side === side).map((event) => event.type);

    expect(types.indexOf("edge")).toBeLessThan(types.indexOf("fall"));
    expect(types.indexOf("fall")).toBeLessThan(types.indexOf("getUp"));

    const down = runSlalomRace(dnfSeed);
    const out = down.riders[getOtherSlalomSide(down.winner)];

    expect(out.status).toBe("dnf");
    expect(out.falls).toBeGreaterThan(0);
    expect(down.events.filter((event) => event.side === out.side).at(-1)?.type).toBe("dnf");
  });

  it("records both riders at every step, RED first", () => {
    const race = runSlalomRace(photoSeed, { record: true });

    expect(race.frames!.length).toBe((race.steps + 1) * 2 * SLALOM_FRAME_FIELDS);
    expect(race.steps * (1 / 60)).toBeGreaterThanOrEqual(race.endTime);
    // RED rides the left course, BLUE the right.
    const mid = Math.floor(race.steps / 2) * 2 * SLALOM_FRAME_FIELDS;
    expect(race.frames![mid]).toBeLessThan(0);
    expect(race.frames![mid + SLALOM_FRAME_FIELDS]).toBeGreaterThan(0);
  });

  it("keeps both riders inside the fences, however wide they are thrown", () => {
    let widest = 0;
    let wide = 0;

    for (let index = 0; index < 400; index += 1) {
      const seed = getSlalomPracticeSeed(index);
      const frames = runSlalomRace(seed, { record: true }).frames!;

      for (let at = 0; at < frames.length; at += SLALOM_FRAME_FIELDS) {
        const out = Math.abs(frames[at]);

        if (out > 10.5) wide += 1;
        if (out > widest) widest = out;
      }
    }

    // Edge catches and late lines at the fence-side gates do get near the
    // B-net, but a rider's centre stays 0.2 m or more inside it.
    expect(wide).toBeGreaterThan(0);
    expect(widest).toBeLessThanOrEqual(SLALOM_FENCE_X - 0.2);
  });

  it("takes only 64 lowercase hex characters as a seed", () => {
    expect(isSlalomSeed(fallSeed)).toBe(true);
    for (const seed of ["", "a".repeat(63), "a".repeat(65), "A".repeat(64), "g".repeat(64), 7]) {
      expect(isSlalomSeed(seed)).toBe(false);
    }
    expect(() => runSlalomRace("a".repeat(63))).toThrow();
    expect(() => runSlalomRace("Z".repeat(64))).toThrow();
  });

  // If this fails, the model runs stored seeds differently: bump
  // slalomEngineVersion so old races show their stored result instead of a
  // different replay, then update these results.
  it("runs these seeds as slalom-v3 always has", () => {
    expect(slalomEngineVersion).toBe("slalom-v3");

    const summary = (index: number) => {
      const race = runSlalomRace(getSlalomPracticeSeed(index));

      return [
        race.winner,
        race.decidedBy,
        race.riders.RED.time,
        race.riders.BLUE.time,
        race.riders.RED.falls + race.riders.BLUE.falls,
        race.steps,
      ];
    };

    expect(summary(0)).toEqual(["RED", "finish", 20.789, 20.808, 0, 1338]);
    expect(summary(7)).toEqual(["BLUE", "dsq", null, 20.588, 0, 1326]);
    expect(summary(57)).toEqual(["BLUE", "dnf", null, 20.776, 1, 1337]);
    expect(summary(336)).toEqual(["RED", "finish", 20.369, 20.369, 0, 1313]);
  });
});
