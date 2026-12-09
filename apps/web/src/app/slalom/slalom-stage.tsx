"use client";

import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import {
  SLALOM_DT,
  SLALOM_FINISH_Y,
  SLALOM_FRAME_FIELDS,
  getOtherSlalomSide,
  getSlalomPayout,
  getSlalomPlaybackRate,
  getSlalomPlaybackTime,
  getSlalomReadyFrame,
  getSlalomSignalState,
  sampleSlalomFrame,
  slalomPlaybackRules,
  slalomSides,
  type SlalomPlaybackPlan,
  type SlalomRace,
  type SlalomSide,
  type SlalomSignalStage,
  type SlalomSignalState,
} from "@bk-games/shared/src/slalom-local";

import { formatCompactPoints } from "@/lib/compact-points";

import {
  attachSlalomAudio,
  getSlalomAudio,
  getSlalomCrowdLevel,
} from "./slalom-audio";
import {
  formatSlalomClock,
  formatSlalomGapBetween,
  formatSlalomTime,
  getSlalomCallouts,
  getSlalomMissedGates,
  getSlalomTimeDigits,
  readSlalomSplit,
  slalomSideNames,
  type SlalomCallout,
  type SlalomSplitRow,
} from "./slalom-commentary";
import { slalomDisplayFontStack } from "./slalom-fonts";
import {
  SLALOM_SHUTTER,
  SLALOM_SPEED_HZ,
  getSlalomDrive,
  getSlalomFrameTrack,
  getSlalomGatePasses,
  getSlalomReadoutSpeed,
  getSlalomShotTop,
  type SlalomFrameTrack,
  type SlalomPlate,
} from "./slalom-motion";
import {
  drawSlalomPhoto,
  getSlalomPhoto,
  getSlalomPhotoShot,
  type SlalomPhoto,
} from "./slalom-photo";
import {
  createSlalomRenderer,
  fitSlalomCanvas,
  type SlalomCamera,
  type SlalomCanvasSize,
  type SlalomDrawRider,
  type SlalomFinishBoard,
  type SlalomFrameInfo,
  type SlalomGatePass,
  type SlalomTrailPoint,
} from "./slalom-renderer";
import styles from "./slalom-stage.module.css";

// The course feed: the chase-camera canvas and the broadcast HUD over it.
// Every animation frame turns the clock into a scene (the start signal, then
// the race on its playback plan, a photo-finish review for a race decided by
// a whisker, then the result) and paints it with the canvas renderer; the
// HUD's text and positions follow in the same frame, while its pieces (the
// clock's tag, a split, the callouts, the signal plate, the photo-finish
// panel, the result board) change through React only when they appear or go.

export type SlalomRun = {
  // Run again from its seed, frames and all.
  race: SlalomRace;
  plan: SlalomPlaybackPlan;
  raceNo: number;
  // The side backed (내 픽), with or without points; null to watch.
  pick: SlalomSide | null;
  // Points on the pick; "0" for none.
  amount: string;
  // Date.now() epoch ms when the start signal began and when the gates
  // opened: the record's lockedAt and startedAt, or a replay's own.
  signalStartMs: number;
  goMs: number;
  // A replay: the short signal and the REPLAY tag.
  replay: boolean;
  // Straight to the end: the last frame, the result board up.
  skipped: boolean;
  // Changes on every new run (a new race or a replay).
  runId: number;
};

export type SlalomStageProps = {
  // null shows the riders waiting in the start gates.
  run: SlalomRun | null;
  // The side picked on the race card now: 내 픽 on its lane with no run.
  idlePick: SlalomSide | null;
  // The player's sound toggle.
  sound: boolean;
  className?: string;
};

// When the run's result is in on screen (Date.now() epoch ms): the race
// decided, or its photo-finish review over, as the device's finishedAt for a
// stored race.
export function getSlalomRunRevealMs(run: SlalomRun) {
  return run.skipped
    ? run.goMs
    : run.goMs + Math.ceil(run.plan.decidedWall * 1000);
}

// Race time on screen at `nowMs`.
export function getSlalomRunTime(run: SlalomRun, nowMs: number) {
  return run.skipped
    ? run.plan.end
    : getSlalomPlaybackTime(run.plan, (nowMs - run.goMs) / 1000);
}

type StagePhase = "idle" | "signal" | "race" | "end";

type StageScene = {
  phase: StagePhase;
  // Wall seconds since the gates opened (negative during the signal).
  wall: number;
  // Race time on screen.
  t: number;
  rate: number;
  signal: SlalomSignalState | null;
  // The result is in on screen: the winner across the line (or the second
  // rider out), or for a race under a photo-finish review, the review over.
  decided: boolean;
  // The result board is up.
  board: boolean;
};

// The signal plate stays up this long after the gates open, GO lit.
const SIGNAL_LINGER = 0.8;
// The start gates' flaps swing open over this long.
const GATES_OPEN = 0.3;
// A callout pops up over 0.12 s, fades from 1.1 s and is gone at 1.5 s;
// two over one rider stack, the newer one lower.
const CALLOUT_LIFE = 1.5;
const CALLOUT_POP = 0.12;
const CALLOUT_FADE = 1.1;
const CALLOUT_STACK = 34;
// A split stays up this long (wall seconds).
const SPLIT_HOLD = 3.5;
// The leader rides this far down the view (the renderer's default is
// 0.33), so a rider just behind stays clear of the clock and split plates.
const RACE_ANCHOR = 0.38;
const raceCamera: SlalomCamera = { anchor: RACE_ANCHOR };
// Close racing: the camera keeps the board of the rider behind this far (m)
// under the clock row, or under a split plate while one is up, room for
// their body and helmet. To show both it lets the leader down the view as
// far as FRAME_ANCHOR, about 8.4 m (0.35 s) of gap on a phone under a
// split plate, and goes back to the leader alone as the gap grows past that
// (see getSlalomFrameTrack).
const FRAME_HEAD = 2.2;
const FRAME_ANCHOR = 0.56;
// Once the race is decided the camera eases, by the time the result board
// is up, to keep the riders past the line in the upper part of the view,
// clear of the board.
const BOARD_KEEP = 0.4;
// The photo-finish panel fades over this long, gone as the result board
// comes up (the photoOut animation in the style sheet).
const REVIEW_LEAVE = 0.3;
// The trail behind a rider: as far back as this (m), at most 10 s of it.
const TRAIL_BACK = 19;
const TRAIL_STEPS = 600;
// The HUD's clock row ends 50 px down the view (54 px from 601 px wide)
// and a split plate 113 px (119 px); callouts keep 6 px clear of them.
const HUD_CLOCK_BOTTOM = { narrow: 50, wide: 54 };
const HUD_SPLIT_BOTTOM = { narrow: 113, wide: 119 };
const HUD_CLEAR = 6;

const idleScene: StageScene = {
  phase: "idle",
  wall: 0,
  t: 0,
  rate: 1,
  signal: null,
  decided: false,
  board: false,
};

function getScene(run: SlalomRun | null, nowMs: number): StageScene {
  if (!run) return idleScene;

  const { plan } = run;

  if (run.skipped) {
    return {
      phase: "end",
      // past every callout, camera move, and the photo-finish review
      wall: Math.max(plan.endWall, plan.decidedWall) + CALLOUT_LIFE + 10,
      t: plan.end,
      rate: 1,
      signal: null,
      decided: true,
      board: true,
    };
  }

  const elapsed = (nowMs - run.signalStartMs) / 1000;
  const wall = (nowMs - run.goMs) / 1000;
  const signal =
    wall < SIGNAL_LINGER
      ? getSlalomSignalState(Math.max(0, elapsed), run.replay)
      : null;

  if (wall < 0) {
    return { ...idleScene, phase: "signal", wall, signal };
  }

  return {
    phase: wall < plan.endWall ? "race" : "end",
    wall,
    t: getSlalomPlaybackTime(plan, wall),
    rate: getSlalomPlaybackRate(plan, wall),
    signal,
    decided: wall >= plan.decidedWall,
    board: wall >= plan.decidedWall + slalomPlaybackRules.resultBoard,
  };
}

// Wall seconds after the gates open when the playback reaches race time
// `sim`: the plan read backwards.
function getWallAt(plan: SlalomPlaybackPlan, sim: number) {
  const segments = plan.segments;

  if (segments.length === 0) return sim;

  let lo = 0;
  let hi = segments.length - 1;

  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;

    if (segments[mid].sim <= sim) lo = mid;
    else hi = mid - 1;
  }

  const segment = segments[lo];

  return segment.wall + (sim - segment.sim) / segment.rate;
}

type TimedCallout = SlalomCallout & { wall: number };

type TimedSplit = {
  t: number;
  wall: number;
  n: number;
  gate: number;
  // The riders as the plate reads them, the first through the gate first.
  rows: SlalomSplitRow[];
};

// What a run shows besides its frames, worked out once per run.
type RunInfo = {
  race: SlalomRace;
  plan: SlalomPlaybackPlan;
  callouts: TimedCallout[];
  splits: TimedSplit[];
  missed: Record<SlalomSide, number | null>;
  // When each side is called out on screen, and how the board reads it.
  out: Record<SlalomSide, { t: number; label: "DSQ" | "DNF" } | null>;
  // The clock once the race is decided.
  finishClock: string;
  // A race under a photo-finish review: its frames, and the race time the
  // first board reaches the line, from when the clock stops (on the first
  // time, whoever's it is) and the gantry reads PHOTO until the result is in.
  photo: SlalomPhoto | null;
  photoFrom: number | null;
  // Every gate a rider's shoulder slaps on the way past, for the renderer.
  passes: SlalomGatePass[];
  // When the split plates are up, in race time, for the framing camera.
  plates: SlalomPlate[];
};

function describeRun(run: SlalomRun): RunInfo {
  const { race, plan } = run;
  const out: RunInfo["out"] = { RED: null, BLUE: null };
  const photo = plan.reviewWall !== null ? getSlalomPhoto(race) : null;

  for (const event of race.events) {
    if ((event.type === "dsq" || event.type === "dnf") && !out[event.side]) {
      out[event.side] = {
        t: event.t,
        label: event.type === "dsq" ? "DSQ" : "DNF",
      };
    }
  }

  // The loser's run goes on past the end of the playback: only what the
  // screen reaches pops up.
  const shown = (t: number) => t <= plan.end;
  const splits: TimedSplit[] = race.events
    .filter((event) => event.type === "split" && shown(event.t))
    .map((event, index) => ({
      t: event.t,
      wall: getWallAt(plan, event.t),
      n: event.split ?? index + 1,
      gate: event.gate ?? 0,
      rows: readSlalomSplit(race, event),
    }));

  return {
    race,
    plan,
    callouts: getSlalomCallouts(race)
      .filter((callout) => shown(callout.t))
      .map((callout) => ({ ...callout, wall: getWallAt(plan, callout.t) })),
    splits,
    missed: getSlalomMissedGates(race),
    out,
    finishClock: formatSlalomClock(
      race.riders[race.winner].time ?? race.decidedAt,
    ),
    photo,
    photoFrom: photo ? race.decidedAt : null,
    passes: getSlalomGatePasses(race),
    // up for SPLIT_HOLD of wall time, or until the race is decided (getHud)
    plates: splits.map((split) => ({
      from: split.t,
      to: getSlalomPlaybackTime(
        plan,
        Math.min(split.wall + SPLIT_HOLD, plan.decidedWall),
      ),
    })),
  };
}

type HudCallout = {
  key: string;
  side: SlalomSide | null;
  label: string;
  flag: boolean;
};

// The HUD's pieces that come and go; their text and positions within a
// frame are written straight to the page.
type Hud = {
  // The run it was worked out for (null with no run).
  runId: number | null;
  tag: "live" | "replay" | "finish" | null;
  signal: { stage: SlalomSignalStage; lights: number } | null;
  split: { n: number; gate: number; rows: SlalomSplitRow[] } | null;
  rate: number | null;
  callouts: HudCallout[];
  // The photo-finish panel: stepping through the frames, on the decisive
  // frame, the result in, then going before the result board comes up.
  review: ReviewStage | null;
  // The panel is open again from the result board (see PhotoAgain), with
  // its close button, in place of the board.
  again: boolean;
  board: boolean;
  lanes: boolean;
};

type ReviewStage = "frames" | "decisive" | "verdict" | "leaving";

// The photo-finish panel opened again from the result board's PHOTO FINISH
// badge, for run `runId`, at `startMs` (Date.now() epoch ms).
type PhotoAgain = { runId: number; startMs: number };

const idleHud: Hud = {
  runId: null,
  tag: null,
  signal: null,
  split: null,
  rate: null,
  callouts: [],
  review: null,
  again: false,
  board: false,
  lanes: true,
};

type ActiveCallout = { callout: TimedCallout; age: number; level: number };

// The callouts up at `wall`, two at most over each rider.
function getActiveCallouts(info: RunInfo, wall: number): ActiveCallout[] {
  const active: ActiveCallout[] = [];

  for (const callout of info.callouts) {
    const age = wall - callout.wall;

    if (age >= 0 && age < CALLOUT_LIFE) {
      active.push({ callout, age, level: 0 });
    }
  }

  for (const side of slalomSides) {
    active
      .filter((entry) => entry.callout.side === side)
      .sort((a, b) => a.age - b.age)
      .forEach((entry, index) => {
        entry.level = index;
      });
  }

  return active.filter((entry) => entry.level < 2);
}

// The photo-finish panel's stage at `wall`, or null when it is not up. A run
// skipped to its end never shows it; `still` (reduced motion) shows the
// decisive frame without stepping. Once the result is in, the panel has gone
// by the time the result board comes up, so the two never overlap: it fades
// over REVIEW_LEAVE before then, or with reduced motion goes as the board
// comes up.
function getReviewStage(
  run: SlalomRun,
  info: RunInfo,
  wall: number,
  still: boolean,
): ReviewStage | null {
  const { plan, photo } = info;

  if (run.skipped || !photo || plan.reviewWall === null) return null;
  if (wall < plan.reviewWall) return null;
  if (wall < plan.decidedWall) {
    return getSlalomPhotoShot(photo, wall - plan.reviewWall, still).stage;
  }

  const since = wall - plan.decidedWall;
  const board = slalomPlaybackRules.resultBoard;

  if (since < board - (still ? 0 : REVIEW_LEAVE)) return "verdict";

  return since < board ? "leaving" : null;
}

// The photo-finish panel opened again from the result board `elapsed`
// seconds ago (see PhotoAgain): the review's frames as they first played,
// then the verdict, held until the panel is closed. Null for a race with no
// review.
function getAgainStage(
  info: RunInfo,
  elapsed: number,
  still: boolean,
): ReviewStage | null {
  const { plan, photo } = info;

  if (!photo || plan.reviewWall === null) return null;

  return elapsed < plan.decidedWall - plan.reviewWall
    ? getSlalomPhotoShot(photo, elapsed, still).stage
    : "verdict";
}

// `again`: seconds since the photo-finish panel was opened again from the
// result board, or null.
function getHud(
  run: SlalomRun | null,
  info: RunInfo | null,
  scene: StageScene,
  active: readonly ActiveCallout[],
  still: boolean,
  again: number | null,
): Hud {
  if (!run || !info) return idleHud;

  let split: Hud["split"] = null;

  if (!scene.decided) {
    for (const entry of info.splits) {
      if (scene.wall >= entry.wall && scene.wall < entry.wall + SPLIT_HOLD) {
        split = { n: entry.n, gate: entry.gate, rows: entry.rows };
      }
    }
  }

  const callouts: HudCallout[] = active.map(({ callout }) => ({
    key: callout.key,
    side: callout.side,
    label: callout.label,
    flag: callout.flag,
  }));

  // Over the riders from the photo-finish slow motion of a race that goes to
  // the review, until the review's panel takes over. A close finish short of
  // the review gets the slow motion with its rate tag, never a promise of a
  // photo it will not show.
  if (
    info.plan.reviewWall !== null &&
    info.plan.photoWall !== null &&
    scene.wall >= info.plan.photoWall &&
    scene.wall < info.plan.reviewWall
  ) {
    callouts.push({
      key: "photo",
      side: null,
      label: "PHOTO FINISH",
      flag: false,
    });
  }

  const againStage = again === null ? null : getAgainStage(info, again, still);

  return {
    runId: run.runId,
    tag: scene.decided ? "finish" : run.replay ? "replay" : "live",
    signal: scene.signal
      ? { stage: scene.signal.stage, lights: scene.signal.lights }
      : null,
    split,
    rate: scene.phase === "race" && scene.rate !== 1 ? scene.rate : null,
    callouts,
    review:
      againStage ??
      (scene.phase === "end"
        ? getReviewStage(run, info, scene.wall, still)
        : null),
    again: againStage !== null,
    board: scene.board && againStage === null,
    lanes: !scene.board,
  };
}

function hudKey(hud: Hud) {
  return JSON.stringify(hud);
}

function clamp(value: number, min: number, max: number) {
  return value < min ? min : value > max ? max : value;
}

// The pop of a callout: up from 55% to a slight overshoot, then settled.
function popScale(age: number) {
  if (age < CALLOUT_POP) {
    const u = age / CALLOUT_POP;

    return 0.55 + 0.53 * (1 - (1 - u) * (1 - u));
  }

  return age < CALLOUT_POP + 0.1
    ? 1.08 - 0.08 * ((age - CALLOUT_POP) / 0.1)
    : 1;
}

function calloutAlpha(age: number) {
  return age < CALLOUT_FADE
    ? 1
    : clamp(1 - (age - CALLOUT_FADE) / (CALLOUT_LIFE - CALLOUT_FADE), 0, 1);
}

// The trail behind rider `rider` (0 RED, 1 BLUE) at race time t, from the
// recorded frames: every step back to TRAIL_BACK metres above the rider.
// The points come from `pool` and are reused frame to frame.
function fillTrail(
  race: SlalomRace,
  rider: 0 | 1,
  t: number,
  pool: SlalomTrailPoint[],
  out: SlalomTrailPoint[],
) {
  out.length = 0;

  const frames = race.frames;

  if (!frames) return out;

  const fields = SLALOM_FRAME_FIELDS;
  const last = Math.min(race.steps, Math.floor(t / SLALOM_DT));

  if (last < 1) return out;

  const top = frames[(last * 2 + rider) * fields + 1] - TRAIL_BACK;
  let first = last;

  while (
    first > 0 &&
    last - first < TRAIL_STEPS &&
    frames[((first - 1) * 2 + rider) * fields + 1] > top
  ) {
    first -= 1;
  }

  for (let step = first; step <= last; step += 1) {
    const at = (step * 2 + rider) * fields;
    const index = step - first;
    let point = pool[index];

    if (!point) {
      point = { x: 0, y: 0, skid: 0 };
      pool[index] = point;
    }

    point.x = frames[at];
    point.y = frames[at + 1];
    point.skid = frames[at + 8];
    out.push(point);
  }

  return out;
}

// The timing board on the finish gantry: a running clock for a rider still
// racing, the time once across the line, DSQ or DNF once called; the final
// result once the result board is up. Under a photo-finish review both read
// PHOTO from the first board across the line until the result is in.
function getBoardTime(
  info: RunInfo,
  side: SlalomSide,
  scene: StageScene,
): number | string | null {
  const rider = info.race.riders[side];
  const out = info.out[side];

  if (info.photoFrom !== null && !scene.decided && scene.t >= info.photoFrom) {
    return "PHOTO";
  }

  if (out && (scene.t >= out.t || scene.board)) return out.label;
  if (rider.time !== null && (scene.t >= rider.time || scene.board)) {
    return rider.time;
  }

  return scene.t > 0 ? scene.t : null;
}

function isRiding(rider: SlalomDrawRider) {
  return (
    rider.state === "carve" ||
    rider.state === "tuck" ||
    rider.state === "wobble"
  );
}

// The speed readout on rider `index`'s lane label (0 RED, 1 BLUE), in km/h to
// scale (SLALOM_REAL_SCALE), as the race plays: the speed down the fall line,
// read SLALOM_SPEED_HZ times a second of wall time, so it steps like a
// broadcast's and never flickers. Empty (and gone) before the gates open,
// while the rider waits in the gate or is down, once called out (a rider who
// missed a gate reads on as they pull up, until the DSQ call), once across
// the line, and once the replay stops. For a race that goes to a photo-finish
// review both go together as its slow motion begins (with the PHOTO FINISH
// callout), so neither the speeds at the line nor one readout going first
// tells who crossed first.
function getSpeedText(
  info: RunInfo,
  scene: StageScene,
  riders: readonly SlalomDrawRider[],
  index: number,
) {
  const rider = riders[index];
  const { plan } = info;

  if (scene.phase !== "race" || !rider) return "";
  if (
    plan.reviewWall !== null &&
    scene.wall >= (plan.photoWall ?? plan.reviewWall)
  ) {
    return "";
  }
  if (info.photoFrom !== null && scene.t >= info.photoFrom) return "";

  const out = info.out[rider.side];
  const pulling = rider.state === "dsq" && out !== null && scene.t < out.t;

  if (!(isRiding(rider) || pulling) || rider.y >= SLALOM_FINISH_Y) return "";

  const wall = Math.floor(scene.wall * SLALOM_SPEED_HZ) / SLALOM_SPEED_HZ;
  const t = getSlalomPlaybackTime(plan, wall);

  return String(Math.round(getSlalomReadoutSpeed(info.race, index, t)));
}

const sideClass: Record<SlalomSide, string | undefined> = {
  RED: styles.red,
  BLUE: styles.blue,
};

export function SlalomStage(props: SlalomStageProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const clockRef = useRef<HTMLTimeElement>(null);
  const redSpeedRef = useRef<HTMLElement>(null);
  const blueSpeedRef = useRef<HTMLElement>(null);
  const calloutLayerRef = useRef<HTMLDivElement>(null);
  const photoRef = useRef<HTMLCanvasElement>(null);
  // Set by the result board's PHOTO FINISH badge and the panel's close
  // button; the frame loop reads it.
  const againRef = useRef<PhotoAgain | null>(null);
  const latest = useRef(props);
  const [loopHud, setHud] = useState<Hud>(idleHud);

  useEffect(() => {
    latest.current = props;
  });

  // The sound plays only while the race is on screen and the page visible;
  // the sound toggle itself switches it (see SlalomClient).
  useEffect(() => attachSlalomAudio(() => latest.current.sound), []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");

    if (!canvas || !ctx) return;

    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const renderer = createSlalomRenderer({
      fontFamily: slalomDisplayFontStack,
      reducedMotion: reduceMotion,
    });
    const audio = getSlalomAudio();
    // The HUD's larger layout, as in the style sheet.
    const wide = window.matchMedia("(min-width: 601px)");
    let onScreen = true;
    const observer =
      typeof IntersectionObserver === "undefined"
        ? null
        : new IntersectionObserver((entries) => {
            onScreen = entries.some((entry) => entry.isIntersecting);
          });

    observer?.observe(canvas);

    const pools: Record<SlalomSide, SlalomTrailPoint[]> = { RED: [], BLUE: [] };
    const trails: Record<SlalomSide, SlalomTrailPoint[]> = {
      RED: [],
      BLUE: [],
    };
    const widths = new WeakMap<HTMLElement, { w: number; h: number }>();
    // The highest stack level over each rider this frame.
    const stackTop: Record<SlalomSide, number> = { RED: 0, BLUE: 0 };
    let info: RunInfo | null = null;
    let lastHud = "";
    // What the photo-finish canvas last showed, so it is painted only when
    // its frame, the result, its size, or the fonts change.
    let photoCanvas: HTMLCanvasElement | null = null;
    let photoKey = "";
    // The framing camera's track for the run on screen, worked out again
    // only when the run or the canvas's size or layout changes.
    let track: (SlalomFrameTrack & { viewHeight: number }) | null = null;
    let trackInfo: RunInfo | null = null;
    let trackKey = "";
    let frameId = 0;
    // What the sound has played for the run on screen.
    let soundRunId = Number.NaN;
    let lastLights = 0;
    let lastT = 0;
    let lastWall = 0;
    let lastDecided = false;
    let photoCheered = false;
    let quiet = false;

    const measure = (element: HTMLElement) => {
      let box = widths.get(element);

      if (!box) {
        box = { w: element.offsetWidth, h: element.offsetHeight };
        widths.set(element, box);
      }

      return box;
    };

    const playSound = (
      run: SlalomRun | null,
      scene: StageScene,
      riders: readonly SlalomDrawRider[],
    ) => {
      const goQuiet = () => {
        if (!quiet) {
          audio.idle();
          quiet = true;
        }
      };

      if (!run || !info) {
        soundRunId = Number.NaN;
        goQuiet();
        return;
      }

      const lights = scene.phase === "signal" ? (scene.signal?.lights ?? 0) : 4;

      const isNewRun = run.runId !== soundRunId;

      if (isNewRun) {
        soundRunId = run.runId;
        quiet = false;
      }

      if (run.skipped) {
        goQuiet();
        return;
      }

      // A new run, one already under way when the page opened, or a big
      // jump (the tab coming back after a while): only what happens from
      // here on sounds, so nothing missed plays late.
      if (isNewRun || Math.abs(scene.wall - lastWall) > 0.5) {
        lastLights = lights;
        lastT = scene.t;
        lastDecided = scene.decided;
        photoCheered =
          info.plan.photoWall !== null && scene.wall >= info.plan.photoWall;
      }

      lastWall = scene.wall;

      if (lights > lastLights) {
        if (lights >= 4) audio.beep(true);
        else audio.beep();
      }

      lastLights = lights;

      if (scene.phase === "race") {
        quiet = false;

        let speed = 0;
        let edge = 0;
        let skid = 0;
        let drive = 0;
        let rush = 0;
        let leader = -Infinity;
        const { race } = info;

        riders.forEach((rider, index) => {
          speed = Math.max(speed, rider.speed ?? 0);
          edge = Math.max(edge, rider.lean);
          skid = Math.max(skid, rider.skid);
          leader = Math.max(leader, rider.y);

          if (isRiding(rider)) {
            drive = Math.max(drive, getSlalomDrive(race, index, scene.t));
            rush = Math.max(
              rush,
              (rider.speed ?? 0) / Math.max(Math.cos(rider.heading), 0.8),
            );
          }
        });

        audio.carve(speed, edge, skid, drive);
        // the air rushing past the camera, slower in slow motion
        audio.wind(rush * Math.min(1, scene.rate));
        audio.setCrowd(getSlalomCrowdLevel(leader));

        for (const event of info.race.events) {
          if (event.t <= lastT || event.t > scene.t) continue;
          // A lead change goes unannounced, so the crowd keeps it too.
          if (event.type === "fall") audio.cheer(0.5, 1.6);
        }

        if (
          !photoCheered &&
          info.plan.photoWall !== null &&
          scene.wall >= info.plan.photoWall
        ) {
          photoCheered = true;
          audio.cheer(0.7, 2.2);
        }
      } else if (scene.phase === "signal") {
        // Both riders stand in the gates: no carving or wind left over from
        // the last run.
        audio.carve(0, 0);
        audio.wind(0);
      } else if (scene.phase === "end") {
        // The boards and the wind stop with the replay; the crowd settles a
        // little later.
        if (scene.wall >= info.plan.decidedWall + 3) goQuiet();
        else {
          audio.carve(0, 0);
          audio.wind(0);
        }
      }

      // The horn and the big cheer with the result: as the winner crosses
      // the line, or once a photo-finish review is over.
      if (
        (scene.phase === "race" || scene.phase === "end") &&
        scene.decided &&
        !lastDecided
      ) {
        audio.horn();
        audio.cheer(0.95, 3);
      }

      lastT = scene.t;
      lastDecided = scene.decided;
    };

    const placeHud = (
      frame: SlalomFrameInfo,
      scene: StageScene,
      active: readonly ActiveCallout[],
      shown: Hud,
    ) => {
      const layer = calloutLayerRef.current;

      if (!layer || !info) return;

      const width = frame.width;
      const height = frame.height;
      // The clock row, and a split plate while one is up, fill the top of
      // the view: no callout reaches under them.
      const layout = wide.matches ? "wide" : "narrow";
      const reserved =
        (shown.split ? HUD_SPLIT_BOTTOM[layout] : HUD_CLOCK_BOTTOM[layout]) +
        HUD_CLEAR;

      stackTop.RED = 0;
      stackTop.BLUE = 0;

      for (const entry of active) {
        const side = entry.callout.side;

        stackTop[side] = Math.max(stackTop[side], entry.level);
      }

      for (const node of Array.from(layer.children)) {
        const element = node as HTMLElement;
        const key = element.dataset.key;
        let x = 0;
        let y = 0;
        let scale = 1;
        let alpha = 0;
        const box = measure(element);

        if (key === "photo") {
          let top = Infinity;

          for (const side of slalomSides) {
            const rider = frame.riders[side];

            if (rider?.onScreen) top = Math.min(top, rider.calloutY);
          }

          const age = scene.wall - (info.plan.photoWall ?? 0);

          x = width / 2;
          y = clamp(
            (top === Infinity ? height * 0.4 : top) - 8,
            reserved + box.h,
            Math.max(reserved + box.h, height - 8),
          );
          scale = reduceMotion ? 1 : popScale(age);
          alpha = 1;
        } else {
          const entry = active.find((item) => item.callout.key === key);
          const rider = entry ? frame.riders[entry.callout.side] : null;

          if (entry && rider?.onScreen) {
            const side = entry.callout.side;

            x = clamp(
              rider.calloutX,
              box.w / 2 + 6,
              Math.max(box.w / 2 + 6, width - box.w / 2 - 6),
            );
            // Stacked over the helmet, the newest lowest; when the stack
            // would reach under the HUD, under the board instead, the
            // newest highest.
            y =
              rider.calloutY - stackTop[side] * CALLOUT_STACK - box.h >=
              reserved
                ? rider.calloutY - entry.level * CALLOUT_STACK
                : Math.max(
                    reserved + box.h,
                    rider.y +
                      0.8 * frame.scale +
                      box.h +
                      entry.level * CALLOUT_STACK,
                  );
            scale = reduceMotion ? 1 : popScale(entry.age);
            alpha = calloutAlpha(entry.age);
          }
        }

        element.style.opacity = alpha.toFixed(3);
        element.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -100%) scale(${scale.toFixed(3)})`;
      }
    };

    // The framing camera's track for `current` on a canvas this size: the
    // board of a close rider behind kept clear of the clock row, or of a
    // split plate while one is up, in this layout's HUD.
    const getTrack = (current: RunInfo, size: SlalomCanvasSize) => {
      const layout = wide.matches ? "wide" : "narrow";
      const key = `${size.width}x${size.height}|${layout}`;

      if (!track || trackInfo !== current || trackKey !== key) {
        const scale = size.width / 24;
        const viewHeight = size.height / scale;

        track = {
          ...getSlalomFrameTrack(
            current.race,
            {
              anchor: RACE_ANCHOR,
              most: FRAME_ANCHOR,
              clockClear:
                (HUD_CLOCK_BOTTOM[layout] + HUD_CLEAR) / scale + FRAME_HEAD,
              splitClear:
                (HUD_SPLIT_BOTTOM[layout] + HUD_CLEAR) / scale + FRAME_HEAD,
              plates: current.plates,
            },
            viewHeight,
          ),
          viewHeight,
        };
        trackInfo = current;
        trackKey = key;
      }

      return track;
    };

    // The photo-finish panel's frame, once React has put its canvas up: as
    // the review plays, or as it plays again from the result board `again`
    // seconds ago (see PhotoAgain).
    const drawPhoto = (
      run: SlalomRun | null,
      current: RunInfo | null,
      scene: StageScene,
      again: number | null,
    ) => {
      const target = photoRef.current;

      if (!run || !current || !target) return;

      const { plan, photo } = current;

      if (!photo || plan.reviewWall === null) return;

      const photoCtx = target.getContext("2d");

      if (!photoCtx) return;

      const size = fitSlalomCanvas(target);
      const shot = getSlalomPhotoShot(
        photo,
        again ?? scene.wall - plan.reviewWall,
        reduceMotion,
      );
      const verdict =
        again === null
          ? scene.decided
          : again >= plan.decidedWall - plan.reviewWall;
      const fonts =
        typeof document !== "undefined" && document.fonts
          ? document.fonts.status
          : "loaded";
      const key = `${run.runId}|${shot.index}|${verdict}|${size.width}x${size.height}@${size.dpr}|${fonts}`;

      if (target === photoCanvas && key === photoKey) return;

      photoCanvas = target;
      photoKey = key;
      drawSlalomPhoto(
        photoCtx,
        size,
        current.race,
        photo,
        shot,
        verdict,
        slalomDisplayFontStack,
      );
    };

    const loop = () => {
      frameId = requestAnimationFrame(loop);

      const { run } = latest.current;
      const nowMs = Date.now();

      if (!run) info = null;
      else if (!info || info.race !== run.race || info.plan !== run.plan) {
        info = describeRun(run);
      }

      const current = info;
      const scene = getScene(run, nowMs);
      const racing = scene.phase === "race" || scene.phase === "end";
      const active =
        current && racing ? getActiveCallouts(current, scene.wall) : [];
      // The photo-finish panel opened again from the result board, for the
      // run on screen only: a new run closes it.
      const opened = againRef.current;
      let again: number | null = null;

      if (opened && (!run || opened.runId !== run.runId)) {
        againRef.current = null;
      } else if (opened && scene.board) {
        again = Math.max(0, (nowMs - opened.startMs) / 1000);
      }

      const nextHud = getHud(run, current, scene, active, reduceMotion, again);
      const key = hudKey(nextHud);

      if (key !== lastHud) {
        lastHud = key;
        setHud(nextHud);
      }

      // The riders on screen.
      let riders: SlalomDrawRider[];
      let lights = 0;
      let gatesOpen = 0;
      let time: number;
      let stopped: number | undefined;
      let board: SlalomFinishBoard | undefined;
      let camera = raceCamera;

      if (run && current && racing) {
        riders = sampleSlalomFrame(current.race, scene.t);

        for (let index = 0; index < riders.length; index += 1) {
          const rider = riders[index];

          rider.trail = fillTrail(
            current.race,
            index === 0 ? 0 : 1,
            scene.t,
            pools[rider.side],
            trails[rider.side],
          );
          rider.missedGate = current.missed[rider.side];
        }

        gatesOpen = clamp(scene.wall / GATES_OPEN, 0, 1);
        // How long the playback has been stopped, the riders held where
        // they are; a run skipped to its end stopped before the page's own
        // clock began.
        stopped =
          scene.phase === "end"
            ? Math.max(0, scene.wall - current.plan.endWall) +
              (run.skipped ? performance.now() / 1000 : 0)
            : undefined;
        // A steady clock for the moving parts: the race clock, then on
        // from there while the playback is stopped.
        time = scene.t + (stopped ?? 0);
        const redTime = getBoardTime(current, "RED", scene);
        const blueTime = getBoardTime(current, "BLUE", scene);

        board = {
          redTime,
          blueTime,
          // thousandths only once both are in, so a running clock never
          // flickers into them; after a photo-finish review, as the photo
          // read them
          digits:
            redTime === current.race.riders.RED.time &&
            blueTime === current.race.riders.BLUE.time
              ? getSlalomTimeDigits(
                  redTime,
                  blueTime,
                  current.plan.reviewWall !== null,
                )
              : 2,
          winner: scene.decided ? current.race.winner : null,
        };
      } else {
        riders = getSlalomReadyFrame();
        lights = scene.signal ? Math.min(3, scene.signal.lights) : 0;
        time =
          scene.phase === "signal" && scene.signal
            ? scene.signal.sinceGo
            : performance.now() / 1000;
      }

      playSound(run, scene, riders);

      const clock = clockRef.current;

      if (clock && current) {
        // Under a photo-finish review the clock stops on the first time
        // across the line, whoever's it is.
        const text =
          scene.decided ||
          (current.photoFrom !== null && scene.t >= current.photoFrom)
            ? current.finishClock
            : formatSlalomClock(scene.t);

        if (clock.textContent !== text) clock.textContent = text;
      }

      slalomSides.forEach((side, index) => {
        const element = (side === "RED" ? redSpeedRef : blueSpeedRef).current;
        const text =
          current && racing ? getSpeedText(current, scene, riders, index) : "";

        if (element && element.textContent !== text) element.textContent = text;
      });

      if (!onScreen) return;

      const size = fitSlalomCanvas(canvas);

      if (run && current && racing) {
        // The leader, with a close rider behind framed below the HUD, and
        // how far the view moved over the shutter for the snow's streaks:
        // held at the last of the replay once it stops, for the renderer to
        // fade with the spray, and nothing for a run skipped to its end.
        const framing = getTrack(current, size);
        const shotTop = (wall: number, at?: SlalomDrawRider[]) =>
          getSlalomShotTop(
            current.race,
            current.plan,
            wall,
            framing,
            BOARD_KEEP,
            framing.viewHeight,
            at,
          );
        const top = shotTop(scene.wall, riders);
        const shutter = Math.min(scene.wall, current.plan.endWall);
        const shutterTop = shutter === scene.wall ? top : shotTop(shutter);

        camera = {
          top,
          blur: run.skipped
            ? 0
            : shutterTop - shotTop(shutter - SLALOM_SHUTTER),
        };
      }

      const frame = renderer.draw(ctx, {
        size,
        camera,
        riders,
        lights,
        gatesOpen,
        board,
        time,
        stopped,
        passes: current && racing ? current.passes : undefined,
      });

      placeHud(frame, scene, active, nextHud);
      // Only while the HUD shows the panel. Once it is closed, React takes
      // the canvas down a frame later, and painting it meanwhile on the race
      // clock would flash the verdict in a panel closed before its verdict.
      if (nextHud.review) drawPhoto(run, current, scene, again);
    };

    frameId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(frameId);
      observer?.disconnect();
      renderer.dispose();
    };
  }, []);

  const { run, className } = props;
  const lanePick = run ? run.pick : props.idlePick;
  // The frame loop picks up a new run only at its next frame, so until then
  // its HUD is still the last run's: shown against the new run, the last
  // run's result board would show the new race's result at its start.
  const hud = loopHud.runId === (run ? run.runId : null) ? loopHud : idleHud;
  // The result board's PHOTO FINISH badge opens the photo-finish panel
  // again in place of the board: the frames as the review played them, then
  // the verdict, held until the panel's close button. Only the course feed
  // changes: no sound, and the race card and the stored races stay as they
  // are.
  const openPhotoAgain = () => {
    if (run) againRef.current = { runId: run.runId, startMs: Date.now() };
  };
  const closePhotoAgain = () => {
    againRef.current = null;
  };

  return (
    <section
      aria-label="레이스 중계 화면"
      className={className ? `${styles.stage} ${className}` : styles.stage}
    >
      <div className={styles.view}>
        <canvas
          aria-label="레드와 블루 두 코스를 나란히 내려오는 스노보더"
          ref={canvasRef}
          role="img"
        />
        <div aria-hidden="true" className={styles.hud}>
          {hud.tag ? (
            <div className={styles.hudTop}>
              <div className={styles.clock}>
                <span
                  className={`${styles.tag} ${
                    hud.tag === "live"
                      ? styles.tagLive
                      : hud.tag === "replay"
                        ? styles.tagReplay
                        : styles.tagFinish
                  }`}
                >
                  {hud.tag === "live"
                    ? "LIVE"
                    : hud.tag === "replay"
                      ? "REPLAY"
                      : "FINISH"}
                </span>
                <time ref={clockRef} />
              </div>
              {hud.rate !== null ? (
                <span
                  className={`${styles.rate} ${hud.rate < 1 ? styles.rateSlow : ""}`}
                >
                  {hud.rate < 1 ? "슬로 모션" : "빨리 감기"}{" "}
                  <b>{`${hud.rate}x`}</b>
                </span>
              ) : null}
            </div>
          ) : null}

          {hud.split ? (
            <div className={styles.splitRow}>
              <div className={styles.split}>
                <div className={styles.splitHead}>
                  <b>SPLIT {hud.split.n}</b>
                  <span>기문 {hud.split.gate}</span>
                </div>
                <ol className={styles.splitTimes}>
                  {hud.split.rows.map((row) => (
                    <li className={sideClass[row.side]} key={row.side}>
                      <span
                        className={`${styles.splitPos} ${
                          row.place === 2 ? styles.splitSecond : ""
                        }`}
                      >
                        {row.place}
                      </span>
                      <span className={styles.splitSide}>{row.side}</span>
                      <span className={styles.splitTime}>{row.time}</span>
                      {row.gap !== null ? (
                        <span className={styles.splitGap}>+{row.gap}</span>
                      ) : null}
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          ) : null}

          {hud.lanes
            ? slalomSides.map((side) => (
                <span
                  className={`${styles.lane} ${sideClass[side]}`}
                  key={side}
                >
                  {side}
                  {lanePick === side ? <em>내 픽</em> : null}
                  <b
                    className={styles.laneSpeed}
                    ref={side === "RED" ? redSpeedRef : blueSpeedRef}
                  />
                </span>
              ))
            : null}

          <div className={styles.callouts} ref={calloutLayerRef}>
            {hud.callouts.map((callout) => (
              <div
                className={styles.calloutPos}
                data-key={callout.key}
                key={callout.key}
              >
                {callout.side === null ? (
                  <span
                    className={`${styles.callout} ${styles.calloutGold} ${styles.calloutLarge}`}
                  >
                    <i className={`${styles.ico} ${styles.icoCamera}`} />
                    {callout.label}
                  </span>
                ) : (
                  <span
                    className={`${styles.callout} ${sideClass[callout.side]} ${
                      callout.side === "BLUE" ? styles.calloutTiltRight : ""
                    }`}
                  >
                    {callout.flag ? (
                      <i className={`${styles.ico} ${styles.icoFlag}`} />
                    ) : null}
                    {callout.label}
                  </span>
                )}
              </div>
            ))}
          </div>

          {hud.signal ? (
            <div className={styles.signalRow}>
              <SignalPlate
                lights={hud.signal.lights}
                stage={hud.signal.stage}
              />
            </div>
          ) : null}

          {hud.review && run ? (
            <PhotoReview
              canvasRef={photoRef}
              onClose={hud.again ? closePhotoAgain : undefined}
              run={run}
              stage={hud.review}
            />
          ) : null}

          {hud.board && run ? (
            <div className={styles.boardRow}>
              <ResultBoard onPhotoAgain={openPhotoAgain} run={run} />
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}

function SignalPlate({
  stage,
  lights,
}: {
  stage: SlalomSignalStage;
  lights: number;
}) {
  const step = (on: boolean, done: boolean) =>
    `${styles.signalStep} ${on ? styles.on : done ? styles.done : ""}`;

  return (
    <div className={styles.signal}>
      <span className={step(stage === "ready", stage !== "ready")}>
        RIDERS READY
      </span>
      <span className={step(stage === "attention" && lights === 0, lights > 0)}>
        ATTENTION
      </span>
      <span className={styles.signalLights}>
        {[1, 2, 3].map((light) => (
          <i className={lights >= light ? styles.on : undefined} key={light} />
        ))}
      </span>
      <span className={`${styles.signalGo} ${stage === "go" ? styles.on : ""}`}>
        GO
      </span>
    </div>
  );
}

// A press on one of the HUD's buttons leaves focus where it was rather than
// moving it into the HUD, which is hidden from assistive technology. The
// click still comes.
function keepFocus(event: { preventDefault: () => void }) {
  event.preventDefault();
}

// The photo-finish review, once the replay of a race decided by a whisker
// stops: the two riders at the finish line frame by frame (painted on the
// canvas by the frame loop, see drawSlalomPhoto), then the result. Opened
// again from the result board it has a close button (`onClose`).
//
// The HUD is hidden from assistive technology and lets taps through, so its
// two buttons (this close button and the result board's PHOTO FINISH badge)
// take taps and clicks only, stay out of the tab order, and leave focus
// where it was (keepFocus); the race card's 사진 판독 다시 보기 plays the
// photo again from the keyboard. The panel is inside the HUD, so a screen
// reader does not read it either way.
function PhotoReview({
  run,
  stage,
  canvasRef,
  onClose,
}: {
  run: SlalomRun;
  stage: ReviewStage;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  onClose?: () => void;
}) {
  const { race } = run;
  const winner = race.winner;
  const loser = getOtherSlalomSide(winner);
  const won = race.riders[winner].time;
  const lost = race.riders[loser].time;
  const deadHeat = race.margin === 0;
  const done = stage === "verdict" || stage === "leaving";
  const name = (
    <b className={`${styles.photoWinner} ${sideClass[winner]}`}>
      {slalomSideNames[winner]} 승
    </b>
  );
  // Played again (a replay, or opened again from the result board, when it
  // has its close button): the result is already in.
  const again = run.replay || onClose !== undefined;
  // Under the photo: nothing while the frames step, the dead heat on the
  // decisive frame, then the winner and the gap.
  let foot: ReactNode = null;

  if (done && deadHeat) {
    foot = <>1/1000초까지 동착 · 사진 판정 {name}</>;
  } else if (done) {
    foot = (
      <>
        {name} ·{" "}
        {won !== null && lost !== null
          ? `${formatSlalomGapBetween(won, lost, 3)}초 차`
          : null}
      </>
    );
  } else if (stage === "decisive" && deadHeat) {
    foot = "1/1000초까지 동착 · 사진으로 가려요";
  }

  return (
    <div
      className={`${styles.photoRow} ${stage === "leaving" ? styles.photoLeaving : ""}`}
    >
      <div className={styles.photo}>
        <div className={styles.photoHead}>
          <span className={styles.boardBadge}>
            <i className={`${styles.ico} ${styles.icoCamera}`} />
            PHOTO FINISH
          </span>
          <small className={done ? styles.photoDone : undefined}>
            {done ? "판독 완료" : again ? "다시 보기" : "결승선 판독 중"}
          </small>
          {onClose ? (
            <button
              aria-label="닫기"
              className={styles.photoClose}
              onClick={onClose}
              onMouseDown={keepFocus}
              tabIndex={-1}
              title="닫기"
              type="button"
            >
              <i className={`${styles.ico} ${styles.icoClose}`} />
            </button>
          ) : null}
        </div>
        <canvas className={styles.photoCanvas} ref={canvasRef} />
        {foot ? <p className={styles.photoFoot}>{foot}</p> : null}
      </div>
    </div>
  );
}

// The result board, up 0.5 s after the result is in on screen: both times
// and the gap (or DSQ and DNF), and how the pick did. A race that went to
// the photo-finish review carries its badge and reads to 1/1000 s, as the
// photo did; the badge opens the photo-finish panel again (`onPhotoAgain`).
function ResultBoard({
  run,
  onPhotoAgain,
}: {
  run: SlalomRun;
  onPhotoAgain: () => void;
}) {
  const { race } = run;
  const winner = race.winner;
  const loser = getOtherSlalomSide(winner);
  const won = race.riders[winner];
  const lost = race.riders[loser];
  const missed = getSlalomMissedGates(race);
  const photoReview = run.plan.reviewWall !== null;
  const digits = getSlalomTimeDigits(won.time, lost.time, photoReview);
  const outOf = (side: SlalomSide) =>
    race.riders[side].status === "dsq" ? "DSQ" : "DNF";
  const gateOf = (side: SlalomSide) =>
    race.riders[side].status === "dsq"
      ? (missed[side] ?? race.riders[side].gates)
      : race.riders[side].gates;

  const row = (side: SlalomSide, place: 1 | 2) => {
    const rider = race.riders[side];
    const isOut = rider.time === null;
    const gap =
      place === 2 && rider.time !== null && won.time !== null
        ? `+${formatSlalomGapBetween(won.time, rider.time, digits)}`
        : "";
    // A dead heat to 1/1000 s: the photo decided it, so the +0.000 says so.
    const byPhoto = place === 2 && rider.time !== null && rider.time === won.time;

    return (
      <li
        className={`${sideClass[side]} ${isOut && place === 2 ? styles.out : ""}`}
        key={side}
      >
        <span className={styles.boardPos}>
          {isOut && place === 2 ? "–" : place}
        </span>
        <span className={styles.boardSide}>{side}</span>
        {rider.time !== null ? (
          <span className={styles.boardTime}>
            {formatSlalomTime(rider.time, digits)}
          </span>
        ) : (
          <span className={styles.boardDsq}>
            {rider.status === "dsq" ? (
              <i className={`${styles.ico} ${styles.icoFlag}`} />
            ) : null}
            {outOf(side)}
            <small>기문 {gateOf(side)}</small>
          </span>
        )}
        <span className={styles.boardGap}>
          {gap}
          {byPhoto ? <small>사진 판정</small> : null}
        </span>
      </li>
    );
  };

  let bet: { text: string; won: boolean } | null = null;

  if (run.pick) {
    const pickWon = run.pick === winner;
    const name = slalomSideNames[run.pick];

    const amount = BigInt(run.amount);

    if (amount > BigInt(0)) {
      const profit = getSlalomPayout(amount) - amount;

      bet = {
        won: pickWon,
        text: pickWon
          ? `내 픽 ${name} · 적중! +${formatCompactPoints(profit)}P`
          : `내 픽 ${name} · 낙첨 −${formatCompactPoints(amount)}P`,
      };
    } else {
      bet = {
        won: pickWon,
        text: pickWon ? `내 픽 ${name} · 적중!` : `내 픽 ${name} · 아쉽네요`,
      };
    }
  }

  return (
    <div className={styles.board}>
      <div className={styles.boardHead}>
        <b>RACE {run.raceNo} RESULT</b>
        {photoReview ? (
          <button
            className={`${styles.boardBadge} ${styles.boardBadgeButton}`}
            onClick={onPhotoAgain}
            onMouseDown={keepFocus}
            tabIndex={-1}
            title="사진 판독 다시 열기"
            type="button"
          >
            <i className={`${styles.ico} ${styles.icoCamera}`} />
            PHOTO FINISH
            <i className={styles.boardBadgeMore} />
          </button>
        ) : null}
      </div>
      <div className={`${styles.boardWinner} ${sideClass[winner]}`}>
        <small>WINNER</small>
        <b>{winner}</b>
        {race.decidedBy !== "finish" ? (
          <span>
            {loser} {outOf(loser)} <em>(기문 {gateOf(loser)})</em>
          </span>
        ) : null}
      </div>
      <ol className={styles.boardRows}>
        {row(winner, 1)}
        {row(loser, 2)}
      </ol>
      {bet ? (
        <p
          className={`${styles.boardBet} ${bet.won ? styles.win : styles.lose}`}
        >
          {bet.text}
        </p>
      ) : null}
    </div>
  );
}
