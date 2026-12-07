import { BMX_RIDER_COUNT } from "./riders.js";
import {
  BMX_DT,
  BMX_FRAME_FIELDS,
  bmxModes,
  type BmxRace,
} from "./simulation.js";
import {
  BMX_FINISH_X,
  getBmxTrackHeight,
  getBmxTrackSlope,
} from "./track.js";

// How a BK BMX race plays on screen. A race starts with the random-start
// gate call; once the gate drops, the race plays back from its recorded
// frames on a fixed plan: crashes near the front (or the rider you backed)
// drop to slow motion, a close finish gets a photo-finish slow motion, and
// once the podium is in the stragglers run at triple speed. The plan depends
// only on the race and the rider backed, so the device knows from the start
// exactly when the last rider will cross the line and the result goes up.
// Times here are seconds: wall time is real time on screen, race time is the
// race's own clock.

export type BmxRiderFrame = {
  // Roster index, from 0.
  i: number;
  x: number;
  y: number;
  lat: number;
  mode: number;
  pitch: number;
  crank: number;
  pose: number;
  aux: number;
  v: number;
};

const GATE_X = -0.45;

function clamp(value: number, min: number, max: number) {
  return value < min ? min : value > max ? max : value;
}

// Every rider waiting behind the gate, in roster order. `lanes` gives each
// rider's start gate, from 1.
export function getBmxGateFrame(lanes: readonly number[]): BmxRiderFrame[] {
  const y = getBmxTrackHeight(GATE_X);
  const pitch = Math.atan(getBmxTrackSlope(GATE_X));

  return lanes.map((lane, i) => ({
    i,
    x: GATE_X,
    y,
    lat: 0.07 + (lane - 1) * 0.123,
    mode: bmxModes.gate,
    pitch,
    crank: 0,
    pose: 0,
    aux: 0,
    v: 0,
  }));
}

// Every rider at race time t, in roster order, between the recorded frames.
// Positions blend; a pose blends only while the rider stays in one mode.
export function sampleBmxFrame(race: BmxRace, t: number): BmxRiderFrame[] {
  const frames = race.frames;

  if (!frames) {
    throw new Error("BK BMX: this race was run without its frames.");
  }

  const fields = BMX_FRAME_FIELDS;
  const steps = race.steps;
  const ft = clamp(t / BMX_DT, 0, steps);
  const i0 = Math.floor(ft);
  const i1 = Math.min(steps, i0 + 1);
  const k = ft - i0;
  const out: BmxRiderFrame[] = [];

  for (let r = 0; r < BMX_RIDER_COUNT; r += 1) {
    const a = (i0 * BMX_RIDER_COUNT + r) * fields;
    const b = (i1 * BMX_RIDER_COUNT + r) * fields;
    const mode = frames[a + 3];
    const same = frames[b + 3] === mode;
    const blend = (o: number) => frames[a + o] + (frames[b + o] - frames[a + o]) * k;
    const pose = (o: number) => (same ? blend(o) : frames[a + o]);

    out.push({
      i: r,
      x: blend(0),
      y: blend(1),
      lat: blend(2),
      mode,
      pitch: pose(4),
      crank: pose(5),
      pose: pose(6),
      aux: pose(7),
      v: blend(8),
    });
  }

  return out;
}

// The random start: "OK riders, random start", "riders ready", "watch the
// gate", then after a wait drawn from the race's seed, the four lights go
// 0.12 s apart and the gate drops on the last. A replay runs the short call.
export const bmxCadenceRules = {
  normal: { intro: 1.3, ready: 2.25, watch: 0.55, delayShare: 0.5 },
  fast: { intro: 0, ready: 0.25, watch: 0.35, delayShare: 0 },
  light: 0.12,
} as const;

export type BmxCadenceStage = "intro" | "ready" | "watch" | "go";

export type BmxCadenceState = {
  stage: BmxCadenceStage;
  // Lights on, 0 to 4; the gate drops with the fourth.
  lights: number;
  // How long ago the gate dropped (negative before).
  sinceGo: number;
};

function cadenceTimes(gateDelay: number, fast: boolean) {
  const rules = fast ? bmxCadenceRules.fast : bmxCadenceRules.normal;
  const watch = rules.ready + rules.watch + gateDelay * rules.delayShare;

  return {
    intro: rules.intro,
    ready: rules.ready,
    watch,
    go: watch + bmxCadenceRules.light * 3,
  };
}

// Seconds from the start of the gate call to the gate drop.
export function getBmxCadenceLength(gateDelay: number, fast = false): number {
  return cadenceTimes(gateDelay, fast).go;
}

// Where the gate call is, `elapsed` seconds after it began.
export function getBmxCadenceState(
  elapsed: number,
  gateDelay: number,
  fast = false,
): BmxCadenceState {
  const times = cadenceTimes(gateDelay, fast);
  const sinceGo = elapsed - times.go;

  if (elapsed < times.intro) return { stage: "intro", lights: 0, sinceGo };
  if (elapsed < times.ready) return { stage: "ready", lights: 0, sinceGo };
  if (elapsed < times.watch) return { stage: "watch", lights: 0, sinceGo };

  const lights = Math.floor((elapsed - times.watch) / bmxCadenceRules.light) + 1;

  if (lights < 4) return { stage: "watch", lights, sinceGo };

  return { stage: "go", lights: 4, sinceGo };
}

export const bmxPlaybackRules = {
  // The plan is worked out 60 times a second of wall time.
  step: 1 / 60,
  fastForward: 3,
  slowMotion: 0.3,
  // A big crash slows the race for 1.1 s, at most once every 2.6 s; a big
  // crash is one in the top three, one of the rider backed, or a pile-up or
  // a tangle.
  crashSlow: 1.1,
  crashSlowGap: 2.6,
  // A photo finish slows the race for 1.3 s, once: the leader within 3 m of
  // the line and the next rider within 1.2 m.
  photoSlow: 1.3,
  photoReach: 3,
  photoGap: 1.2,
  // After the podium, the race runs at triple speed from a second after the
  // third rider is in until the last rider is in or out.
  fastForwardAfterThird: 1,
  // The result board goes up 0.6 s after the last rider is in, and the
  // replay stops 1.6 s after.
  resultBoard: 0.6,
  tail: 1.6,
} as const;

export type BmxPlaybackSegment = {
  // Wall time and race time where the segment starts, and race seconds per
  // wall second from there.
  wall: number;
  sim: number;
  rate: number;
};

export type BmxPlaybackPlan = {
  segments: BmxPlaybackSegment[];
  // Wall time after the gate drops when the last rider is in or out: the
  // result is in.
  revealWall: number;
  // Wall time after the gate drops when the replay stops.
  endWall: number;
  // Wall time after the gate drops when a photo finish slowed the race, if
  // one did.
  photoWall: number | null;
  // Race time when the last rider is in or out, and when the replay stops.
  endT: number;
  end: number;
};

function isLive(mode: number) {
  return mode === bmxModes.ride || mode === bmxModes.air;
}

// The plan for playing `race` back, for a bet on `pick` (or none).
export function planBmxPlayback(
  race: BmxRace,
  pick: number | null,
): BmxPlaybackPlan {
  const rules = bmxPlaybackRules;
  const h = rules.step;
  const endT = race.endT;
  const end = endT + rules.tail;
  const third = race.results[2];
  const fastFrom =
    third && third.time !== null ? third.time + rules.fastForwardAfterThird : null;
  const crashes = race.ev.filter((event) => event.type === "crash");
  const segments: BmxPlaybackSegment[] = [];
  let sim = 0;
  let slowUntil = -Infinity;
  let lastSlow = -Infinity;
  let photoWall: number | null = null;
  let revealWall: number | null = null;
  let crashIndex = 0;
  let tick = 0;
  let endWall = 0;

  while (sim < end) {
    tick += 1;
    const wall = tick * h;
    const racing = sim < endT;
    const fast = racing && fastFrom !== null && sim > fastFrom;
    const rate = fast
      ? rules.fastForward
      : wall < slowUntil
        ? rules.slowMotion
        : 1;

    if (racing && photoWall === null && !fast) {
      const live = sampleBmxFrame(race, sim)
        .filter((rider) => isLive(rider.mode))
        .sort((a, b) => b.x - a.x);

      if (
        live.length > 1 &&
        live[0].x > BMX_FINISH_X - rules.photoReach &&
        live[0].x < BMX_FINISH_X &&
        live[0].x - live[1].x < rules.photoGap
      ) {
        photoWall = wall;
        slowUntil = wall + rules.photoSlow;
      }
    }

    const before = sim;
    sim = Math.min(end, sim + h * rate);

    const last = segments[segments.length - 1];
    if (!last || last.rate !== rate) {
      segments.push({ wall: wall - h, sim: before, rate });
    }

    if (sim > before) {
      let shown: ReturnType<typeof sampleBmxFrame> | null = null;

      while (crashIndex < crashes.length && crashes[crashIndex].t <= sim) {
        const crash = crashes[crashIndex];
        crashIndex += 1;
        shown ??= sampleBmxFrame(race, before);
        const rider = shown[crash.id - 1];
        const ahead = shown.filter((other) => other.x > rider.x + 0.01).length;
        const big =
          ahead < 3 ||
          crash.id === pick ||
          crash.cause === "pileup" ||
          crash.cause === "tangle";

        if (!fast && big && wall - lastSlow > rules.crashSlowGap) {
          slowUntil = wall + rules.crashSlow;
          lastSlow = wall;
        }
      }
    }

    if (revealWall === null && sim >= endT) {
      revealWall = wall - h + (endT - before) / rate;
    }
    if (sim >= end) endWall = wall - h + (end - before) / rate;
  }

  return {
    segments,
    revealWall: revealWall ?? 0,
    endWall,
    photoWall,
    endT,
    end,
  };
}

function findSegment(plan: BmxPlaybackPlan, wall: number) {
  const segments = plan.segments;
  let lo = 0;
  let hi = segments.length - 1;

  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (segments[mid].wall <= wall) lo = mid;
    else hi = mid - 1;
  }

  return segments[lo];
}

// Race time on screen `wall` seconds after the gate drops.
export function getBmxPlaybackTime(plan: BmxPlaybackPlan, wall: number): number {
  if (wall <= 0 || plan.segments.length === 0) return 0;

  const segment = findSegment(plan, wall);

  return Math.min(plan.end, segment.sim + (wall - segment.wall) * segment.rate);
}

// Race seconds per wall second, `wall` seconds after the gate drops: 3 in
// the fast-forward, 0.3 in slow motion, 1 otherwise.
export function getBmxPlaybackRate(plan: BmxPlaybackPlan, wall: number): number {
  if (wall <= 0 || plan.segments.length === 0) return 1;
  if (wall >= plan.endWall) return 1;

  return findSegment(plan, wall).rate;
}

// Whether the photo-finish slow motion is on screen `wall` seconds after the
// gate drops.
export function isBmxPhotoFinish(plan: BmxPlaybackPlan, wall: number): boolean {
  return (
    plan.photoWall !== null &&
    wall >= plan.photoWall &&
    wall < plan.photoWall + bmxPlaybackRules.photoSlow
  );
}
