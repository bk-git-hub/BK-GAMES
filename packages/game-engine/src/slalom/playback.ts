import {
  SLALOM_START_Y,
  getSlalomLaneX,
  slalomSides,
  type SlalomSide,
} from "./course.js";
import {
  SLALOM_DT,
  SLALOM_FRAME_FIELDS,
  slalomRiderStates,
  type SlalomRace,
  type SlalomRiderState,
} from "./simulation.js";

// How a BK Slalom race plays on screen. A race starts with the start signal;
// once the gates open, the race plays back from its recorded frames on a
// fixed plan: a fall drops to slow motion, a photo finish gets a slower one,
// and once a rider is out the other one's run is fast-forwarded to the
// decision. A race decided at the line by a whisker then goes to a
// photo-finish review once the replay stops, and its result is in only when
// the review ends. The plan depends only on the race and the side backed, so
// the device knows from the start exactly when the result goes up on screen.
// Times here are seconds: wall time is real time on screen, race time is the
// race's own clock.

export type SlalomRiderFrame = {
  side: SlalomSide;
  // Across the slope (m): RED's lane centre is -6, BLUE's +6.
  x: number;
  // Down the fall line (m): start line 0, finish line 420.
  y: number;
  // Direction of travel against the fall line (rad), + towards +X.
  heading: number;
  // Which way the line bends: 1 towards +X, -1 towards -X.
  turn: number;
  // Carving inclination into the turn, 0..1.
  lean: number;
  // Speed down the fall line (m/s).
  speed: number;
  state: SlalomRiderState;
  // Progress through the state, 0..1; see slalomRiderStates.
  stateT: number;
  // Sideways slip, 0..1 (1 is the board fully across).
  skid: number;
  // Snow thrown up, 0..1.
  spray: number;
};

function clamp(value: number, min: number, max: number) {
  return value < min ? min : value > max ? max : value;
}

// Carve and tuck share the turn phase, which wraps from 1 back to 0 at a
// gate.
function isPhaseState(state: number) {
  return state === 1 || state === 2;
}

// Both riders waiting in the start gates, RED first: the race's first frame.
export function getSlalomReadyFrame(): SlalomRiderFrame[] {
  return slalomSides.map((side) => ({
    side,
    x: getSlalomLaneX(side),
    y: SLALOM_START_Y,
    heading: 0,
    turn: 1,
    lean: 0,
    speed: 0,
    state: "ready",
    stateT: 0,
    skid: 0,
    spray: 0,
  }));
}

// Both riders at race time t, RED first, between the recorded frames.
// Positions blend; the state and the turn come from the step before, and
// stateT blends only while the rider stays in one state. Past the end it
// holds the last frame.
export function sampleSlalomFrame(
  race: SlalomRace,
  t: number,
): SlalomRiderFrame[] {
  const frames = race.frames;

  if (!frames) {
    throw new Error("BK Slalom: this race was run without its frames.");
  }

  const fields = SLALOM_FRAME_FIELDS;
  const steps = race.steps;
  const ft = clamp(t / SLALOM_DT, 0, steps);
  const i0 = Math.floor(ft);
  const i1 = Math.min(steps, i0 + 1);
  const k = ft - i0;

  return slalomSides.map((side, r) => {
    const a = (i0 * 2 + r) * fields;
    const b = (i1 * 2 + r) * fields;
    const blend = (o: number) => frames[a + o] + (frames[b + o] - frames[a + o]) * k;
    const state = frames[a + 6];
    const nextState = frames[b + 6];
    let stateT = frames[a + 7];

    if (isPhaseState(state) && isPhaseState(nextState)) {
      let to = frames[b + 7];

      if (to < stateT - 0.5) to += 1;
      stateT = (stateT + (to - stateT) * k) % 1;
    } else if (state === nextState) {
      stateT = blend(7);
    }

    return {
      side,
      x: blend(0),
      y: blend(1),
      heading: blend(2),
      turn: frames[a + 3],
      lean: blend(4),
      speed: blend(5),
      state: slalomRiderStates[state] ?? "ready",
      stateT,
      skid: blend(8),
      spray: blend(9),
    };
  });
}

// The start signal: "RIDERS READY", "ATTENTION", then three beeps, one amber
// light with each, and the gates open on the high beep as the light turns
// green. A replay runs the short signal: "ATTENTION" and quicker beeps.
export const slalomSignalRules = {
  normal: { ready: 1, attention: 0.8, beep: 0.4 },
  fast: { ready: 0, attention: 0.4, beep: 0.2 },
} as const;

export type SlalomSignalStage = "ready" | "attention" | "go";

export type SlalomSignalState = {
  stage: SlalomSignalStage;
  // Lights on, 0 to 4: an amber one with each of the three beeps, and the
  // fourth, green, as the gates open.
  lights: number;
  // How long ago the gates opened (negative before).
  sinceGo: number;
};

// To the millisecond, so 1 + 0.8 + 3 x 0.4 is exactly 3.
function signalTimes(fast: boolean) {
  const rules = fast ? slalomSignalRules.fast : slalomSignalRules.normal;
  const ms = (seconds: number) => Math.round(seconds * 1000) / 1000;
  const beeps = ms(rules.ready + rules.attention);

  return {
    attention: rules.ready,
    beeps,
    beep: rules.beep,
    go: ms(beeps + 3 * rules.beep),
  };
}

// Seconds from the start of the signal to the gates opening: 3, or 1 for a
// replay.
export function getSlalomSignalLength(fast = false): number {
  return signalTimes(fast).go;
}

// Where the signal is, `elapsed` seconds after it began.
export function getSlalomSignalState(
  elapsed: number,
  fast = false,
): SlalomSignalState {
  const times = signalTimes(fast);
  const sinceGo = elapsed - times.go;

  if (elapsed < times.attention) return { stage: "ready", lights: 0, sinceGo };
  if (elapsed < times.beeps) return { stage: "attention", lights: 0, sinceGo };
  if (sinceGo < 0) {
    const lights = Math.min(3, Math.floor((elapsed - times.beeps) / times.beep) + 1);

    return { stage: "attention", lights, sinceGo };
  }

  return { stage: "go", lights: 4, sinceGo };
}

export const slalomPlaybackRules = {
  // The plan is worked out 60 times a second of wall time.
  step: 1 / 60,
  // A fall slows the race to 0.4 for 1 s, twice a race at most: the falls
  // of the rider backed first, then the earliest.
  fallRate: 0.4,
  fallSlow: 1,
  fallSlows: 2,
  // A photo finish (decided by less than slalomRaceRules.photoGap, 0.05 s)
  // slows the race to 0.3 for 1.2 s, from the leader coming within 4 m of
  // the line.
  photoRate: 0.3,
  photoSlow: 1.2,
  // Once a rider is out, the other rider's run plays at double speed from a
  // second after the call until the race is decided. No fall is slowed in
  // the fast-forward.
  fastForward: 2,
  fastForwardAfterOut: 1,
  // A race decided at the line by less than reviewGap (s), a dead heat to
  // the 1/1000 s included, goes to a photo-finish review once the replay
  // stops: `review` seconds of the finish line read frame by frame, and the
  // result is in on screen only when it ends. The same as the race model's
  // photoGap, so every photo finish decided at the line is reviewed.
  reviewGap: 0.05,
  review: 4,
  // The result board goes up 0.5 s after the result is in on screen. The
  // race runs on for 1.5 s of race time after the decision, then the replay
  // stops.
  resultBoard: 0.5,
} as const;

export type SlalomPlaybackSegment = {
  // Wall time and race time where the segment starts, and race seconds per
  // wall second from there.
  wall: number;
  sim: number;
  rate: number;
};

export type SlalomPlaybackPlan = {
  segments: SlalomPlaybackSegment[];
  // Wall time after the gates open when the result is in on screen: when
  // the race is decided on screen (the winner crosses the line, or the
  // second rider is out), or, for a race under a photo-finish review, when
  // the review ends (after the replay has stopped).
  decidedWall: number;
  // Wall time after the gates open when the replay stops.
  endWall: number;
  // Wall time after the gates open when the photo-finish slow motion
  // began, if one did.
  photoWall: number | null;
  // Wall time after the gates open when the photo-finish review begins:
  // endWall for a race that gets one (see hasSlalomPhotoReview), null for
  // any other. It runs to decidedWall.
  reviewWall: number | null;
  // Race time of the decision, and when the replay stops.
  decidedAt: number;
  end: number;
};

// Whether `race` goes to a photo-finish review: decided at the line, both
// riders with a time, by less than reviewGap (a dead heat to the 1/1000 s
// included).
export function hasSlalomPhotoReview(race: SlalomRace): boolean {
  return (
    race.decidedBy === "finish" &&
    race.riders.RED.time !== null &&
    race.riders.BLUE.time !== null &&
    race.margin !== null &&
    race.margin < slalomPlaybackRules.reviewGap
  );
}

// The plan for playing `race` back, for a bet on `pick` (or none). It needs
// only the race's events and result, not its frames.
export function planSlalomPlayback(
  race: SlalomRace,
  pick: SlalomSide | null,
): SlalomPlaybackPlan {
  const rules = slalomPlaybackRules;
  const h = rules.step;
  const decidedAt = race.decidedAt;
  const end = race.endTime;
  const out = race.events.find(
    (event) => (event.type === "dsq" || event.type === "dnf") && event.t < decidedAt,
  );
  const fastFrom = out ? out.t + rules.fastForwardAfterOut : null;
  const falls = race.events
    .filter(
      (event) =>
        event.type === "fall" &&
        event.t < decidedAt &&
        (fastFrom === null || event.t < fastFrom),
    )
    .sort(
      (x, y) =>
        (x.side === pick ? 0 : 1) - (y.side === pick ? 0 : 1) || x.t - y.t,
    )
    .slice(0, rules.fallSlows)
    .map((event) => event.t)
    .sort((x, y) => x - y);
  const photoT = race.photoT;
  const segments: SlalomPlaybackSegment[] = [];
  let sim = 0;
  let slowUntil = -Infinity;
  let slowRate = 1;
  let photoWall: number | null = null;
  let decidedWall: number | null = null;
  let endWall = 0;
  let fallIndex = 0;
  let tick = 0;

  while (sim < end) {
    const wall = tick * h;

    tick += 1;

    if (photoT !== null && photoWall === null && sim >= photoT) {
      photoWall = wall;
      slowUntil = wall + rules.photoSlow;
      slowRate = rules.photoRate;
    }

    while (fallIndex < falls.length && falls[fallIndex] <= sim) {
      fallIndex += 1;

      if (!(slowRate === rules.photoRate && wall < slowUntil)) {
        slowUntil = wall + rules.fallSlow;
        slowRate = rules.fallRate;
      }
    }

    const fast = fastFrom !== null && sim >= fastFrom && sim < decidedAt;
    const rate = wall < slowUntil ? slowRate : fast ? rules.fastForward : 1;
    const before = sim;
    const last = segments[segments.length - 1];

    if (!last || last.rate !== rate) {
      segments.push({ wall, sim: before, rate });
    }

    sim = Math.min(end, sim + h * rate);

    if (decidedWall === null && sim >= decidedAt) {
      decidedWall = wall + (decidedAt - before) / rate;
    }
    if (sim >= end) endWall = wall + (end - before) / rate;
  }

  // The replay plays and stops the same either way; a review only holds the
  // result back until it has run.
  const reviewWall = hasSlalomPhotoReview(race) ? endWall : null;

  return {
    segments,
    decidedWall:
      reviewWall === null ? (decidedWall ?? 0) : reviewWall + rules.review,
    endWall,
    photoWall,
    reviewWall,
    decidedAt,
    end,
  };
}

function findSegment(plan: SlalomPlaybackPlan, wall: number) {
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

// Race time on screen `wall` seconds after the gates open.
export function getSlalomPlaybackTime(
  plan: SlalomPlaybackPlan,
  wall: number,
): number {
  if (wall <= 0 || plan.segments.length === 0) return 0;

  const segment = findSegment(plan, wall);

  return Math.min(plan.end, segment.sim + (wall - segment.wall) * segment.rate);
}

// Race seconds per wall second, `wall` seconds after the gates open: 0.4 in
// a fall's slow motion, 0.3 in a photo finish's, 2 in the fast-forward, 1
// otherwise.
export function getSlalomPlaybackRate(
  plan: SlalomPlaybackPlan,
  wall: number,
): number {
  if (wall <= 0 || plan.segments.length === 0) return 1;
  if (wall >= plan.endWall) return 1;

  return findSegment(plan, wall).rate;
}

// Whether the photo-finish slow motion is on screen `wall` seconds after the
// gates open.
export function isSlalomPhotoFinish(
  plan: SlalomPlaybackPlan,
  wall: number,
): boolean {
  return (
    plan.photoWall !== null &&
    wall >= plan.photoWall &&
    wall < plan.photoWall + slalomPlaybackRules.photoSlow
  );
}
