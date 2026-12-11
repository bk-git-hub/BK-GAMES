import {
  SLALOM_DT,
  SLALOM_FRAME_FIELDS,
  SLALOM_GATE_COUNT,
  getSlalomGateX,
  getSlalomGateY,
  getSlalomPlaybackTime,
  sampleSlalomFrame,
  slalomPlaybackRules,
  slalomSides,
  type SlalomPlaybackPlan,
  type SlalomRace,
} from "@bk-games/shared/src/slalom-local";

import {
  getSlalomFollowTop,
  type SlalomCamera,
  type SlalomDrawRider,
  type SlalomGatePass,
} from "./slalom-renderer";

// The sense of speed, read from a race's recorded frames: the riders' speed
// on the readout, how the follow camera frames them, the gates their
// bodies knock on the way past, and how hard the boards drive out of a
// turn. Every value is a function of the frames and the race time on
// screen, worked out over the frames rather than smoothed from one screen
// frame to the next, so a replay, a reload, or a jump in time shows exactly
// the same.

// The course to scale: real metres per engine metre in what the screen
// reads out. The engine lays the course out over 420 m and runs it in about
// 20.5 s; the screen shows it as a 315 m course, so the riders average about
// 55 km/h and top out near 70 rather than 74 and 94. Only the numbers read
// out (the speed readout, a dead heat's centimetres) use it: the race, its
// times, and how it moves on screen stay as they are.
export const SLALOM_REAL_SCALE = 0.75;
// The speed readout: read this many times a second of wall time, each the
// rider's speed down the fall line, to scale (about 58 km/h round a gate,
// about 62 out of it), averaged over the last SPEED_WINDOW of race time.
export const SLALOM_SPEED_HZ = 8;
const SPEED_WINDOW = 0.2;
const SPEED_SAMPLES = 12;
// The path is at most this far off the fall line for the boards' drive
// (cos of the heading), so a frame across the slope never reads as a surge.
const MIN_COS = 0.8;
// Seconds of wall time the camera's shutter stays open: the snow it sees
// streaks over how far the view moved in that time.
export const SLALOM_SHUTTER = 1 / 30;
// The framing camera follows the leader, who sits the stage's anchor of the
// way down the view so the gates ahead are in the picture, and frames a
// rider close behind too: the leader goes lower, at most the stage's `most`
// of the way, to keep the board of the one behind clear of the clock row
// or, while one is up, a split plate. Past what fits, the view goes back to
// the leader alone as the gap grows FRAME_RELEASE metres more.
const FRAME_RELEASE = 8;
// Where the leader sits follows where the framing would put them at no more
// than FRAME_DOWN of the faster rider's speed going down the view (the view
// slowing for a rider falling back) and FRAME_UP going back up (the view
// hurrying back to the leader alone), counted from at least FRAME_FLOOR
// m/s, then averaged over the last FRAME_SMOOTH of race time to round off
// the change. Each step of it moves by the slowest the faster rider gets
// over the FRAME_SMOOTH it is averaged into, so a limit set while a rider
// was fast never carries into frames where both have braked. So however
// suddenly a rider falls back or goes down, or both brake at once, the
// framing never runs the view faster than the leader by more than a fifth
// of the faster rider's speed, or slower by more than a quarter.
const FRAME_DOWN = 0.25;
const FRAME_UP = 0.2;
const FRAME_FLOOR = 8;
const FRAME_SMOOTH = 0.3;
// The framing makes room under a split plate this long (race time) before
// the plate shows, so a plate never drops onto a rider the camera framed.
const FRAME_LEAD = 0.9;
// A board this close to a gate's turning pole (the stubby) as it passes (m)
// knocks it over fully, and one PASS_FADE further off not at all. The line
// through a gate passes half a metre from the pole.
const PASS_NEAR = 0.45;
const PASS_FADE = 0.6;
// Drive out of a turn (m/s² along the path) the boards' sound swells from,
// and fully by.
const DRIVE_FROM = 2;
const DRIVE_FULL = 14;

// When a split plate is up, in race time.
export type SlalomPlate = { from: number; to: number };

export type SlalomFraming = {
  // Where the leader sits down the view, and the lowest they go to frame a
  // close rider behind (fractions of the view's height).
  anchor: number;
  most: number;
  // How far below the top of the view (m) the board of a close rider
  // behind is kept: clear of the clock row, or of a split plate from
  // FRAME_LEAD before one is up (`plates`) until it goes.
  clockClear: number;
  splitClear: number;
  plates: readonly SlalomPlate[];
};

// Where the framing camera puts the leader (m down the view) at each of a
// race's recorded frames, and the running sum of it over race time.
export type SlalomFrameTrack = { anchor: Float64Array; sum: Float64Array };

// Engine state indexes while a rider rides (carve, tuck, wobble): see
// slalomRiderStates.
function isRidingIndex(state: number) {
  return state === 1 || state === 2 || state === 3;
}

// Riding, or across the line (finished): framed with the other rider.
function isFramedIndex(state: number) {
  return isRidingIndex(state) || state === 9;
}

function clamp(value: number, min: number, max: number) {
  return value < min ? min : value > max ? max : value;
}

function smooth(edge0: number, edge1: number, value: number) {
  const u = clamp((value - edge0) / (edge1 - edge0), 0, 1);

  return u * u * (3 - 2 * u);
}

// max(a, b) with the corner rounded over 2k (exact further away).
function smoothMax(a: number, b: number, k: number) {
  const h = Math.max(k - Math.abs(a - b), 0) / k;

  return Math.max(a, b) + (h * h * k) / 4;
}

// Field `field` of rider `rider` (0 RED, 1 BLUE) at race time t, between the
// recorded frames; before the start, the first frame, past the end, the
// last.
function readField(race: SlalomRace, rider: number, t: number, field: number) {
  const frames = race.frames;

  if (!frames) return 0;

  const ft = clamp(t / SLALOM_DT, 0, race.steps);
  const i0 = Math.floor(ft);
  const i1 = Math.min(race.steps, i0 + 1);
  const a = frames[(i0 * 2 + rider) * SLALOM_FRAME_FIELDS + field];
  const b = frames[(i1 * 2 + rider) * SLALOM_FRAME_FIELDS + field];

  return a + (b - a) * (ft - i0);
}

// Speed along the board's path (m/s) at race time t: the speed down the
// fall line over the cosine of the heading.
function readPathSpeed(race: SlalomRace, rider: number, t: number) {
  const along = Math.max(Math.cos(readField(race, rider, t, 2)), MIN_COS);

  return readField(race, rider, t, 5) / along;
}

// The readout's speed for rider `rider` (0 RED, 1 BLUE) at race time t, in
// km/h to scale (SLALOM_REAL_SCALE): down the fall line, averaged over the
// last SPEED_WINDOW, so it reads the scrub through a gate and the drive out
// of it without the flutter of single frames.
export function getSlalomReadoutSpeed(
  race: SlalomRace,
  rider: number,
  t: number,
) {
  let sum = 0;

  for (let k = 0; k <= SPEED_SAMPLES; k += 1) {
    sum += readField(
      race,
      rider,
      Math.max(0, t - (SPEED_WINDOW * k) / SPEED_SAMPLES),
      5,
    );
  }

  return (sum / (SPEED_SAMPLES + 1)) * 3.6 * SLALOM_REAL_SCALE;
}

// How hard rider `rider` drives out of a turn at race time t, 0..1: their
// gain in speed along the path over the last 0.1 s.
export function getSlalomDrive(race: SlalomRace, rider: number, t: number) {
  if (t < 0.1) return 0;

  const gain =
    (readPathSpeed(race, rider, t) - readPathSpeed(race, rider, t - 0.1)) /
    0.1;

  return smooth(DRIVE_FROM, DRIVE_FULL, gain);
}

// The framing camera's track for `race` in a view `viewHeight` metres tall:
// where the leader sits down the view at each recorded frame. At each frame
// the leader goes where the framing would put them (see FRAME_RELEASE) as
// far as the rate limits let them (see FRAME_DOWN) from the frame before,
// so the track is the same whenever it is worked out. Once per race and
// layout.
export function getSlalomFrameTrack(
  race: SlalomRace,
  framing: SlalomFraming,
  viewHeight: number,
): SlalomFrameTrack {
  const frames = race.frames;
  const fields = SLALOM_FRAME_FIELDS;
  const count = race.steps + 1;
  const anchor = new Float64Array(count);
  const sum = new Float64Array(count);
  const a0 = framing.anchor * viewHeight;
  const most = Math.max(a0, framing.most * viewHeight);
  // the faster rider's speed at each frame (m/s, at least FRAME_FLOOR), and
  // how many frames on from a step its move is averaged into (readTrack),
  // with one to spare
  const fastest = new Float64Array(count);
  const reach = Math.ceil(FRAME_SMOOTH / SLALOM_DT) + 1;
  let at = a0;

  if (frames) {
    for (let step = 0; step < count; step += 1) {
      const o = step * 2 * fields;

      fastest[step] = Math.max(
        FRAME_FLOOR,
        frames[o + 5],
        frames[o + fields + 5],
      );
    }
  }

  for (let step = 0; step < count; step += 1) {
    const o = step * 2 * fields;
    let want = a0;

    if (
      frames &&
      isFramedIndex(frames[o + 6]) &&
      isFramedIndex(frames[o + fields + 6])
    ) {
      const t = step * SLALOM_DT;
      const plate = framing.plates.some(
        (p) => t >= p.from - FRAME_LEAD && t < p.to,
      );
      const clear = plate ? framing.splitClear : framing.clockClear;
      const gap = Math.abs(frames[o + 1] - frames[o + fields + 1]);
      const fit = most - clear;
      // low enough for the rider behind, between the anchor and `most`
      const framed = -smoothMax(-smoothMax(clear + gap, a0, 1), -most, 1);

      want = framed + (a0 - framed) * smooth(fit, fit + FRAME_RELEASE, gap);
    }

    if (step === 0) {
      at = want;
    } else {
      // the slowest the faster rider gets while this step's move shows
      let slowest = fastest[step - 1];

      for (let k = step; k <= Math.min(count - 1, step + reach); k += 1) {
        slowest = Math.min(slowest, fastest[k]);
      }

      const speed = slowest * SLALOM_DT;

      at = clamp(want, at - FRAME_UP * speed, at + FRAME_DOWN * speed);
      sum[step] = sum[step - 1] + ((anchor[step - 1] + at) / 2) * SLALOM_DT;
    }

    anchor[step] = at;
  }

  return { anchor, sum };
}

// The track's sum from race time 0 to t: flat before the first frame and
// past the last, straight between frames.
function sumTrack(track: SlalomFrameTrack, t: number) {
  const { anchor, sum } = track;
  const last = anchor.length - 1;
  const f = t / SLALOM_DT;

  if (f <= 0) return anchor[0] * t;
  if (f >= last) return sum[last] + anchor[last] * (t - last * SLALOM_DT);

  const i = Math.floor(f);
  const u = f - i;
  const mid = anchor[i] + (anchor[i + 1] - anchor[i]) * u;

  return sum[i] + ((anchor[i] + mid) / 2) * u * SLALOM_DT;
}

// Where the framing camera puts the leader at race time t (m down the
// view): the track averaged over the last FRAME_SMOOTH.
function readTrack(track: SlalomFrameTrack, t: number) {
  return (
    (sumTrack(track, t) - sumTrack(track, t - FRAME_SMOOTH)) / FRAME_SMOOTH
  );
}

// Every gate a rider's body knocks on the way past, for the whole race:
// the race time their board passes the turning pole, riding, and how hard by
// how close the board goes. Worked out once per race.
export function getSlalomGatePasses(race: SlalomRace): SlalomGatePass[] {
  const frames = race.frames;
  const passes: SlalomGatePass[] = [];

  if (!frames) return passes;

  const fields = SLALOM_FRAME_FIELDS;

  slalomSides.forEach((side, rider) => {
    let gate = 1;

    for (let step = 1; step <= race.steps && gate <= SLALOM_GATE_COUNT; step += 1) {
      const a = ((step - 1) * 2 + rider) * fields;
      const b = (step * 2 + rider) * fields;
      const y0 = frames[a + 1];
      const y1 = frames[b + 1];
      let gy = getSlalomGateY(gate);

      while (gate <= SLALOM_GATE_COUNT && y1 >= gy) {
        if (y0 < gy && y1 > y0 && isRidingIndex(frames[a + 6])) {
          const u = (gy - y0) / (y1 - y0);
          const x = frames[a] + (frames[b] - frames[a]) * u;
          const amount = clamp(
            (PASS_NEAR + PASS_FADE - Math.abs(x - getSlalomGateX(side, gate))) / PASS_FADE,
            0,
            1,
          );

          if (amount > 0.05) {
            passes.push({ side, gate, t: (step - 1 + u) * SLALOM_DT, amount });
          }
        }

        gate += 1;
        gy = getSlalomGateY(gate);
      }
    }
  });

  return passes.sort((x, y) => x.t - y.t);
}

// The follow camera's top (m) `wall` seconds after the gates open, as the
// stage shoots the race: on the leader, framed with a close rider behind
// as `track` has it, then once the race is decided easing, by the time the
// result board is up, to keep the riders past the line in the top `keep` of
// the view. `riders` are the riders at that time when already sampled.
// Called again a shutter earlier, it gives how far the view moved over the
// shutter.
export function getSlalomShotTop(
  race: SlalomRace,
  plan: SlalomPlaybackPlan,
  wall: number,
  track: SlalomFrameTrack,
  keep: number,
  viewHeight: number,
  riders?: readonly SlalomDrawRider[],
): number {
  const t = getSlalomPlaybackTime(plan, wall);
  const at = riders ?? sampleSlalomFrame(race, t);
  const camera: SlalomCamera = { anchor: readTrack(track, t) / viewHeight };
  const follow = getSlalomFollowTop(at, camera, viewHeight);
  const ease = smooth(0, slalomPlaybackRules.resultBoard, wall - plan.decidedWall);

  if (ease <= 0) return follow;

  const kept = getSlalomFollowTop(at, { ...camera, finishKeep: keep }, viewHeight);

  return follow + (kept - follow) * ease;
}
