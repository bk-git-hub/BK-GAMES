import {
  SLALOM_FENCE_X,
  SLALOM_FINISH_Y,
  SLALOM_GATE_COUNT,
  SLALOM_SPLIT_GATES,
  SLALOM_START_RAMP,
  getSlalomGateX,
  getSlalomGateY,
  getSlalomIdealLine,
  getSlalomLaneX,
  slalomSides,
  type SlalomRiderFrame,
  type SlalomRiderState,
  type SlalomSide,
} from "@bk-games/shared/src/slalom-local";

import {
  SLALOM_START_ART,
  SLALOM_VZ,
  drawSlalomCarveTrail,
  drawSlalomFinish,
  drawSlalomGate,
  drawSlalomGateJudge,
  drawSlalomRider,
  drawSlalomSkid,
  drawSlalomSlope,
  drawSlalomSnowLogo,
  drawSlalomSpray,
  drawSlalomStartHouse,
  drawSlalomStartLights,
  drawSlalomTimingPost,
  getSlalomCarvePose,
  getSlalomGateFlip,
  getSlalomSideColors,
  getSlalomTrailFade,
  makeSlalomView,
  setSlalomArtFont,
  slalomHash,
  updateSlalomView,
  type SlalomBounds,
  type SlalomPose,
  type SlalomPoseMix,
  type SlalomRiderOptions,
  type SlalomView,
} from "./slalom-art";

// BK Slalom's course view: one frame of the chase camera, painted with the
// art kit in slalom-art.ts. The page owns the canvas, its size, and the
// animation loop, and calls draw() once a frame with where the riders are;
// the renderer keeps no game state. The still parts of the slope (snow,
// worn grooves, fences, crowd, the start and finish structures) are cached
// in world-anchored strips, so a frame only copies the strips and paints the
// trails, gates, riders, and the timing board on top.
//
// Units are the course's: metres, X across the slope (RED's lane on the
// left), Y down the fall line from the start line (0) to the finish (420).

export type SlalomTrailPoint = {
  x: number;
  y: number;
  // 0..1 sideways slip there; from 0.4 the snow shows scrape marks instead
  // of a carved groove.
  skid: number;
};

// A rider to draw: the replay's frame for that side (sampleSlalomFrame from
// the shared module), plus the trail behind them and, once disqualified, the
// gate they missed. stateT is the engine's progress through the state, 0..1.
// The speed (m/s down the fall line) draws the speed lines behind a rider;
// left out, none.
export type SlalomDrawRider = Omit<SlalomRiderFrame, "speed"> & {
  speed?: number;
  // Where the board has been, oldest first; the last 18 m are drawn. Left
  // out or empty: a groove along the ideal line.
  trail?: readonly SlalomTrailPoint[];
  // dsq: the gate missed, where the gate judge raises a flag. Left out: the
  // last gate above the rider.
  missedGate?: number | null;
};

// CSS pixels, and the device pixels per CSS pixel the canvas is sized for.
export type SlalomCanvasSize = { width: number; height: number; dpr: number };

export type SlalomCamera = {
  // Pixels per metre; default width / 24.
  scale?: number;
  // World Y at the canvas top. Left out: the camera follows the leading
  // rider, who sits `anchor` of the way down (0.33), easing to
  // `finishAnchor` (0.54, or anchor if lower down) over the last 34 m. Past
  // the line it eases to a stop `finishHold` metres (8) on, but pans on with
  // the leader rather than let them slide lower than `finishKeep` (0.9) of
  // the way down, so the winner stays in the picture while skidding to a
  // stop. It never looks further up than `minTop` (-9, the start house in
  // view).
  top?: number;
  anchor?: number;
  finishAnchor?: number;
  finishHold?: number;
  finishKeep?: number;
  minTop?: number;
  // Metres the view moved down the slope over a 1/30 s shutter, like a
  // camera's: the snow streaks and the snow in the air are smeared that
  // far, and gone while the camera is still. Left out: none.
  blur?: number;
};

export type SlalomFinishBoard = {
  // Seconds (shown truncated to `digits` decimals) or text such as "DSQ";
  // null or left out shows --.--
  redTime?: number | string | null;
  blueTime?: number | string | null;
  // 2 (the default), or 3 once both are in and the hundredths alone would
  // tie them.
  digits?: 2 | 3;
  // The gold "1" on the board, and who celebrates once across the line.
  // Left out: the lower of two times; null: nobody yet, so a rider across
  // the line skids to a stop, and turns into the winner (or the loser) over
  // 0.6 s once one is given.
  winner?: SlalomSide | null;
};

// A gate pole flexed by more than the riders' own positions show (0..1).
export type SlalomGateHit = { side: SlalomSide; gate: number; amount: number };

// A rider passing a gate's turning pole (the stubby) close enough to knock
// it over: the race time the board passed the pole and how hard (0..1).
export type SlalomGatePass = { side: SlalomSide; gate: number; t: number; amount: number };

export type SlalomFrame = {
  size: SlalomCanvasSize;
  camera?: SlalomCamera;
  riders: readonly SlalomDrawRider[];
  // Amber start lights lit, 0..3.
  lights?: number;
  // 0..1 the start gates' flaps; once they move the lights turn green.
  gatesOpen?: number;
  board?: SlalomFinishBoard;
  hits?: readonly SlalomGateHit[];
  // Every close pass of the race (getSlalomGatePasses): each knocked stubby
  // flexes and wobbles for about 0.4 s of race time from its pass, the
  // flag's sleeve with it, throwing a little snow. Left out: a stubby flexes
  // only while a rider brushes it.
  passes?: readonly SlalomGatePass[];
  // Seconds on a steady clock (the race clock suits slow motion): drives
  // the moving parts (snow spray, a rocking rider in the gate, flailing
  // arms) and smooths changes of state. Left out: a still frame.
  time?: number;
  // Seconds on the same clock since the replay stopped, the riders held
  // where they are. Their boards stop with it: the spray fades out over
  // the first 0.4 s and a wobble holds still, while the rest (a
  // celebration, the judges' flags) goes on. Left out: the riders are
  // moving.
  stopped?: number;
};

export type SlalomRiderInfo = {
  side: SlalomSide;
  // false when the rider is out of the picture (the positions are then
  // where they would be).
  onScreen: boolean;
  // The board's centre, CSS pixels.
  x: number;
  y: number;
  // Just above the helmet, for a callout.
  calloutX: number;
  calloutY: number;
  headX: number;
  headY: number;
  bounds: SlalomBounds;
  pose: SlalomPose;
};

// Where things landed in the frame, for an HTML overlay. The object is
// reused from frame to frame: copy what you keep.
export type SlalomFrameInfo = {
  top: number;
  scale: number;
  width: number;
  height: number;
  laneX: Record<SlalomSide, number>;
  // The start line's and the finish line's centre, when in view.
  start: { x: number; y: number } | null;
  finish: { x: number; y: number } | null;
  riders: Record<SlalomSide, SlalomRiderInfo | null>;
  // World metres to CSS pixels: view.sx(x), view.sy(y).
  view: SlalomView;
};

export type SlalomRendererOptions = {
  // The display face stack (slalomDisplayFontStack) for every sign and
  // number on the canvas.
  fontFamily?: string;
  // Slope seed: snow texture, bumps, and where the crowd stands.
  seed?: number;
  // Spectators beyond the fences, 0..1, or by world Y (default: sparse on
  // the course, packed along the finish).
  crowd?: number | ((worldY: number) => number);
  trees?: boolean;
  // Both riders ride regular by default, as in the approved course frames;
  // { BLUE: "goofy" } makes BLUE's rider RED's mirror image, like the
  // lobby card.
  stance?: Partial<Record<SlalomSide, "regular" | "goofy">>;
  // false paints the still slope every frame instead of caching it (much
  // slower; for comparisons).
  cache?: boolean;
  // prefers-reduced-motion: no snow drifting in the air or knocked off a
  // slapped gate, whose pole springs back without wobbling.
  reducedMotion?: boolean;
};

export type SlalomRenderer = {
  // Paints the whole canvas (sized width * dpr by height * dpr).
  draw(ctx: CanvasRenderingContext2D, frame: SlalomFrame): SlalomFrameInfo;
  // Drops the cached slope, e.g. after the display face has loaded.
  invalidate(): void;
  dispose(): void;
};

const FINISH_Y = SLALOM_FINISH_Y;
const RAMP = SLALOM_START_RAMP;
const FENCE = SLALOM_FENCE_X;
// Cached slope strips are this many CSS pixels tall.
const TILE_CSS = 64;
// Metres of trail behind a rider.
const TRAIL_M = 18;
const SKID_ON = 0.4;
// Seconds a change of state takes to blend.
const FADE_S = 0.25;
// Seconds a rider already across the line takes to turn into the winner (or
// the loser) when the result comes in after them: a photo-finish review.
const REVEAL_FADE = 0.6;
// Seconds the spray takes to fade out once the replay stops. Everything
// else that comes from the riding (the snow streaks, the snow in the air,
// the speed lines, a slapped gate's wobble) fades with it.
const SPRAY_SETTLE = 0.4;
const MAX_POINTS = 1024;

// ---- the sense of speed
// Loose snow grains on the piste, fixed on the slope: at most one in each
// cell this big (m), in about GRAIN_SHARE of them, for the camera's shutter
// to smear into streaks down the fall line.
const GRAIN_X = 1.25;
const GRAIN_Y = 0.85;
const GRAIN_SHARE = 0.36;
const GRAIN_MAX = 1200;
// Snow in the air between the camera and the slope, in three layers: the
// nearer the layer, the bigger its flakes (radius, m) and the faster they
// slide past (`pace` times the ground), so they read as near the lens; few
// of the nearest, whose streaks are the longest.
const AIR = [
  { count: 7, pace: 1.35, r: 0.045, alpha: 0.42 },
  { count: 5, pace: 1.8, r: 0.07, alpha: 0.5 },
  { count: 2, pace: 2.5, r: 0.1, alpha: 0.55 },
] as const;
// A streak longer than this (m) spreads the same snow thinner: its ink falls
// with the square root of its length, so the long streaks at speed stay
// faint rather than reading as rain.
const STREAK_INK = 0.45;
// Speed lines behind a rider: from this speed along their path (m/s; the
// scrub through a gate is about 21.5), full length (m) at SPEED_FULL (about
// 75 km/h on the readout's scale; a turn's fastest is about 26.5 as a
// median and 27.7 on the bottom steep and the finish pitch, where nearly
// all full-length lines are), fading out over the last metres before the
// finish line.
const SPEED_FROM = 20;
const SPEED_FULL = 28;
const SPEED_LINE_M = 2.1;
// Each line: across the body (m), its height (m), and its share of the
// length.
const SPEED_LINES = [
  [-0.3, 0.55, 0.62],
  [-0.08, 1.05, 1],
  [0.14, 0.8, 0.8],
  [0.34, 0.4, 0.55],
] as const;
// A skid this big (the scrub through a gate) throws the full fan of snow
// off the board's outside edge; the part of it behind the board trails
// SCRUB_TRAIL times as far back along the slide.
const SCRUB_FROM = 0.03;
const SCRUB_FULL = 0.24;
const SCRUB_TRAIL = 1.6;
// A slapped gate: the flex at its biggest (0..1), how fast the wobble dies
// (s) and how often it swings (Hz); its snow flies for PUFF_S.
const SLAP_FLEX = 0.85;
const SLAP_DECAY = 0.11;
const SLAP_HZ = 5.5;
const SLAP_LEAD = 0.07;
const PUFF_S = 0.35;
const PUFF_GRAINS = 7;

function clamp(v: number, a: number, b: number) {
  return v < a ? a : v > b ? b : v;
}
function lerp(a: number, b: number, k: number) {
  return a + (b - a) * k;
}
function smooth(e0: number, e1: number, v: number) {
  const u = clamp((v - e0) / (e1 - e0), 0, 1);
  return u * u * (3 - 2 * u);
}
// max(a, b) with the corner rounded over 2k (exact further away).
function smoothMax(a: number, b: number, k: number) {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.max(a, b) + (h * h * k) / 4;
}

// Default spectators: 0.38 on the course, 0.95 along the finish.
export function getSlalomCrowdDensity(worldY: number): number {
  return 0.38 + 0.57 * smooth(375, 405, worldY);
}

// The height of the surface a rider stands on: the start deck behind the
// line, the ramp down to the snow, then the snow.
function standZ(y: number) {
  if (y <= 0) return SLALOM_START_ART.deckH;
  return y < RAMP ? SLALOM_START_ART.deckH * (1 - y / RAMP) : 0;
}

// Canvas angle of travel for a heading, and of the outside of a turn.
function dirAngle(h: number) {
  return Math.atan2(Math.cos(h), Math.sin(h));
}
function outsideAngle(h: number, turn: number) {
  return turn > 0 ? Math.atan2(Math.sin(h), -Math.cos(h)) : Math.atan2(-Math.sin(h), Math.cos(h));
}

// How much ink a streak smeared `metres` long keeps (see STREAK_INK).
function streakInk(metres: number) {
  return Math.min(1, Math.sqrt(STREAK_INK / Math.max(1e-6, Math.abs(metres))));
}

// A slapped stubby's flex `age` seconds after the board passed it, -1..1:
// knocked over as the rider's body goes by, then springing back and forth,
// settled by about 0.4 s. `still` (reduced motion) springs back without the
// wobble.
function slapCurve(age: number, still: boolean) {
  if (age < -SLAP_LEAD || age > 0.5) return 0;
  if (age < 0) return smooth(-SLAP_LEAD, 0, age);
  const decay = Math.exp(-age / SLAP_DECAY);
  return still ? decay : decay * Math.cos(age * SLAP_HZ * Math.PI * 2);
}

// The camera top for a frame: follow the leading rider. A rider out of the
// race (dsq, dnf) hands the lead back to the other as their stateT runs to 1
// (through the stop for dsq, over the first second for dnf).
export function getSlalomFollowTop(
  riders: readonly SlalomDrawRider[],
  camera: SlalomCamera,
  viewHeight: number,
): number {
  let racing = -Infinity;
  let all = -Infinity;
  for (const r of riders) {
    if (r.y > all) all = r.y;
    if (r.state !== "dsq" && r.state !== "dnf" && r.y > racing) racing = r.y;
  }
  let lead = all;
  if (racing > -Infinity) {
    lead = racing;
    for (const r of riders) {
      if (r.state !== "dsq" && r.state !== "dnf") continue;
      // stateT runs 0..1 through the stop (dsq) or the first second (dnf)
      const w = 1 - smooth(0, 1, r.stateT);
      lead = Math.max(lead, racing + (r.y - racing) * w);
    }
  }
  if (lead === -Infinity) lead = SLALOM_START_ART.spotY;
  const leader = lead;
  const hold = camera.finishHold ?? 8;
  if (lead > FINISH_Y && hold > 0) lead = FINISH_Y + hold * (1 - Math.exp(-(lead - FINISH_Y) / hold));
  // a framing anchor already lower than the finish one stays where it is
  const a0 = camera.anchor ?? 0.33;
  const a1 = Math.max(a0, camera.finishAnchor ?? 0.54);
  const anchor = lerp(a0, a1, smooth(FINISH_Y - 34, FINISH_Y, lead));
  // the leader skidding to a stop past the line stays in the picture
  const keep = camera.finishKeep ?? 0.9;
  const top = smoothMax(lead - anchor * viewHeight, leader - keep * viewHeight, 2);
  return smoothMax(top, camera.minTop ?? -9, 2);
}

// Sizes a canvas's backing store for its CSS box (at most 2 device pixels
// per CSS pixel) and returns the size to draw at.
export function fitSlalomCanvas(canvas: HTMLCanvasElement): SlalomCanvasSize {
  const dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
  const width = Math.max(1, Math.round(canvas.clientWidth));
  const height = Math.max(1, Math.round(canvas.clientHeight));
  const bw = Math.round(width * dpr);
  const bh = Math.round(height * dpr);
  if (canvas.width !== bw) canvas.width = bw;
  if (canvas.height !== bh) canvas.height = bh;
  return { width, height, dpr };
}

type Tile = { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D };

const SPRAY_NONE = 0;
const SPRAY_CARVE = 1;
const SPRAY_UP = 2;
const SPRAY_WOBBLE = 3;
const SPRAY_STOP = 4;

type Look = {
  pose: SlalomPose;
  blendPose: SlalomPose | undefined;
  blend: number;
  heading: number;
  lean: number;
  t: number;
  turn: number;
  skid: number | undefined;
  spray: number;
  sprayAmount: number;
};

function newLook(): Look {
  return {
    pose: "tuck",
    blendPose: undefined,
    blend: 0,
    heading: 0,
    lean: 0,
    t: 0,
    turn: 1,
    skid: undefined,
    spray: SPRAY_NONE,
    sprayAmount: 0,
  };
}

function copyLook(to: Look, from: Look) {
  to.pose = from.pose;
  to.blendPose = from.blendPose;
  to.blend = from.blend;
  to.heading = from.heading;
  to.lean = from.lean;
  to.t = from.t;
  to.turn = from.turn;
  to.skid = from.skid;
  to.spray = from.spray;
  to.sprayAmount = from.sprayAmount;
}

// How a rider in a state looks: art poses, the mix between them, and the
// snow they throw.
function resolveLook(
  L: Look,
  r: SlalomDrawRider,
  stance: "regular" | "goofy",
  time: number | undefined,
  stopped: number | undefined,
  winner: SlalomSide | null | undefined,
) {
  const p = clamp(r.stateT || 0, 0, 1);
  const lean = clamp(r.lean || 0, 0, 1);
  const turn = r.turn < 0 ? -1 : 1;
  const clock = time ?? 0;
  // the riding itself (a wobble) holds still once the replay stops
  const ride = clock - Math.max(0, stopped ?? 0);
  const carvePose = getSlalomCarvePose(turn, stance);
  const engineSpray = clamp(r.spray || 0, 0, 1);
  L.pose = "tuck";
  L.blendPose = undefined;
  L.blend = 0;
  L.heading = r.heading || 0;
  L.lean = lean;
  L.t = 0;
  L.turn = turn;
  L.skid = undefined;
  L.spray = SPRAY_NONE;
  L.sprayAmount = 0;
  switch (r.state) {
    case "ready":
      L.pose = "ready";
      L.t = clock * 0.5;
      L.lean = 0;
      break;
    case "carve":
    case "tuck": {
      // the tuck leans into the carve through each turn
      const k = smooth(0.1, 0.3, lean);
      L.blendPose = carvePose;
      L.blend = k;
      L.spray = SPRAY_CARVE;
      L.sprayAmount = k * (engineSpray > 0.02 ? engineSpray : 0.22 + 0.36 * lean);
      break;
    }
    case "wobble":
      L.pose = "wobble";
      // the board slews round with the slip: 0.62 rad at a full catch
      L.skid = turn * 0.62 * Math.min(1, Math.max(0, r.skid || 0) / 0.8);
      L.t = 0.2 + (time === undefined ? 0 : ride * 2.4);
      L.spray = SPRAY_WOBBLE;
      L.sprayAmount = engineSpray > 0.02 ? engineSpray : 0.7;
      break;
    case "fall":
      L.pose = "fall";
      L.t = p * 0.6;
      L.lean = 0;
      L.spray = SPRAY_UP;
      L.sprayAmount = engineSpray > 0.02 ? engineSpray : 0.6;
      break;
    case "slide":
      L.pose = "fall";
      L.t = 0.6;
      L.lean = 0;
      L.spray = SPRAY_STOP;
      L.sprayAmount = engineSpray;
      break;
    case "getUp":
      // off the snow onto a knee, then up into a tuck
      L.lean = 0;
      L.t = 0.6 + p * 0.6;
      if (p < 0.5) {
        L.pose = "fall";
        L.blendPose = "getUp";
        L.blend = smooth(0, 0.45, p);
      } else {
        L.pose = "getUp";
        L.blendPose = "tuck";
        L.blend = smooth(0.55, 1, p);
      }
      break;
    case "dsq":
      L.blendPose = "dsq";
      L.blend = smooth(0.15, 0.7, p);
      L.spray = SPRAY_STOP;
      L.sprayAmount = engineSpray;
      break;
    case "dnf":
      // down for good: up onto a knee and stays there
      L.pose = "fall";
      L.blendPose = "getUp";
      L.blend = smooth(0.3, 1, p);
      L.t = 0.6;
      L.lean = 0;
      break;
    case "finished": {
      const won = !!winner && winner === r.side;
      if (winner) {
        L.blendPose = won ? "celebrate" : "dsq";
        L.blend = won ? smooth(0.1, 0.4, p) : smooth(0.2, 0.5, p);
        if (won) L.t = clock * 1.6;
      } else {
        L.blendPose = carvePose;
        L.blend = smooth(0.1, 0.3, lean);
      }
      // the winner celebrates instead of skidding to a stop, so throws no
      // snow; the other rider's skid stop does
      L.spray = SPRAY_STOP;
      L.sprayAmount = won ? 0 : engineSpray;
      break;
    }
  }
}

type Memory = {
  state: SlalomRiderState | null;
  // The winner the last frame was drawn for.
  winner: SlalomSide | null | undefined;
  changedAt: number;
  // Seconds the last change blends over.
  fade: number;
  lastTime: number;
  last: Look;
  from: Look;
};

// How the course view draws `rider` (its pose, the mix, the heading and the
// lean), to draw them the same way elsewhere: the photo-finish review draws
// its frames with it. `winner` as SlalomFinishBoard's; `time` as
// SlalomFrame's.
export function getSlalomRiderLook(
  rider: SlalomDrawRider,
  options: {
    stance?: "regular" | "goofy";
    time?: number;
    winner?: SlalomSide | null;
  } = {},
): SlalomRiderOptions {
  const look = newLook();
  const stance = options.stance ?? "regular";

  resolveLook(look, rider, stance, options.time, undefined, options.winner ?? null);

  return {
    side: rider.side,
    pose: look.pose,
    blendPose: look.blendPose,
    blend: look.blend,
    heading: look.heading,
    lean: look.lean,
    stance,
    t: look.t,
    turn: look.turn,
    skid: look.skid,
  };
}

const KIND_HOUSE = 0;
const KIND_GATE = 1;
const KIND_POST = 2;
const KIND_JUDGE = 3;
const KIND_RIDER = 4;

type Item = { y: number; kind: number; side: SlalomSide; n: number; x: number; rider: SlalomDrawRider | null };

const byY = (a: Item, b: Item) => a.y - b.y;

export function createSlalomRenderer(options: SlalomRendererOptions = {}): SlalomRenderer {
  const fontFamily = options.fontFamily;
  if (fontFamily) setSlalomArtFont(fontFamily);
  const seed = options.seed ?? 4;
  const crowd = options.crowd ?? getSlalomCrowdDensity;
  const trees = options.trees ?? false;
  const stance: Record<SlalomSide, "regular" | "goofy"> = {
    RED: options.stance?.RED ?? "regular",
    BLUE: options.stance?.BLUE ?? "regular",
  };
  const reduced = options.reducedMotion === true;

  // ---- cached slope strips: strip k covers device rows k * tileH .. of
  // the world (world Y = row / (scale * dpr)), so it lands on whole device
  // pixels whenever the camera top does.
  const tiles = new Map<number, Tile>();
  const spare: Tile[] = [];
  let tileDevW = 0;
  let tileCssW = 0;
  let tileH = 0;
  let tileS = 0;
  let tileDpr = 0;
  let cacheOff = options.cache === false;
  const tileView = makeSlalomView({ w: 1, h: 1 });
  const view = makeSlalomView({ w: 1, h: 1 });

  // ---- per-frame scratch, reused
  const items: Item[] = [];
  const itemPool: Item[] = [];
  let itemCount = 0;
  const trailXY = new Float64Array(MAX_POINTS * 2 + 4);
  const trailSkid = new Uint8Array(MAX_POINTS + 2);
  const wornXY = new Float64Array(2 * 64);
  const grainXYL = new Float64Array(GRAIN_MAX * 3);
  const grainDark = new Uint8Array(GRAIN_MAX);
  const look = newLook();
  const memory: Record<SlalomSide, Memory> = {
    RED: newMemory(),
    BLUE: newMemory(),
  };
  const fromMix: SlalomPoseMix = { pose: "tuck" };
  const startPos = { x: 0, y: 0 };
  const finishPos = { x: 0, y: 0 };
  const riderInfo: Record<SlalomSide, SlalomRiderInfo> = {
    RED: blankRiderInfo("RED"),
    BLUE: blankRiderInfo("BLUE"),
  };
  const info: SlalomFrameInfo = {
    top: 0,
    scale: 15,
    width: 0,
    height: 0,
    laneX: { RED: 0, BLUE: 0 },
    start: null,
    finish: null,
    riders: { RED: null, BLUE: null },
    view,
  };

  // frame values the item painters read
  let S = 15;
  let open = 0;
  let frameTime: number | undefined;
  let frameStopped: number | undefined;
  let frameRiders: readonly SlalomDrawRider[] = [];
  let frameHits: readonly SlalomGateHit[] | undefined;
  let framePasses: readonly SlalomGatePass[] | undefined;
  let frameWinner: SlalomSide | null | undefined;
  // The race clock (frameTime without the time stopped), and 1 while the
  // riders move, down to 0 over SPRAY_SETTLE once the replay stops.
  let raceTime = 0;
  let settle = 1;

  // ---- the display face: repaint the cached text once it has loaded
  let disposed = false;
  const fonts = typeof document !== "undefined" ? document.fonts : undefined;
  const onFonts = () => {
    if (!disposed) invalidate();
  };
  if (fonts) {
    fonts.addEventListener("loadingdone", onFonts);
    if (fontFamily) {
      Promise.all([
        fonts.load("italic 800 16px " + fontFamily),
        fonts.load("800 16px " + fontFamily),
        fonts.load("italic 700 16px " + fontFamily),
      ]).then(onFonts, () => undefined);
    }
  }

  function invalidate() {
    for (const t of tiles.values()) spare.push(t);
    tiles.clear();
  }

  function resetTiles(devW: number, cssW: number, scale: number, dpr: number) {
    invalidate();
    tileDevW = devW;
    tileCssW = cssW;
    tileS = scale;
    tileDpr = dpr;
    tileH = Math.max(16, Math.round(TILE_CSS * dpr));
  }

  function newTile(): Tile | null {
    if (typeof document === "undefined") return null;
    const canvas = document.createElement("canvas");
    canvas.width = tileDevW;
    canvas.height = tileH;
    const c = canvas.getContext("2d", { alpha: false });
    return c ? { canvas, ctx: c } : null;
  }

  function tileFor(k: number): Tile | null {
    const have = tiles.get(k);
    if (have) return have;
    const t = spare.pop() ?? newTile();
    if (!t) return null;
    if (t.canvas.width !== tileDevW || t.canvas.height !== tileH) {
      t.canvas.width = tileDevW;
      t.canvas.height = tileH;
    }
    const c = t.ctx;
    c.setTransform(tileDpr, 0, 0, tileDpr, 0, 0);
    c.globalAlpha = 1;
    c.globalCompositeOperation = "source-over";
    updateSlalomView(
      tileView,
      { x: 0, y: 0, w: tileCssW, h: tileH / tileDpr },
      { scale: tileS, top: (k * tileH) / (tileS * tileDpr) },
    );
    paintStill(c, tileView, tileS);
    tiles.set(k, t);
    return t;
  }

  // Everything that never moves, back to front: the slope with its crowd
  // and fences, the worn grooves, the logo in the run-out, the split lines,
  // the finish line, and the start house (its lights off).
  function paintStill(c: CanvasRenderingContext2D, V: SlalomView, scale: number) {
    drawSlalomSlope(c, V, { seed, crowd, trees });
    drawWornLines(c, V, scale);
    const logo = V.sy(FINISH_Y + 7.4);
    const lp = 3.1 * scale;
    if (logo > V.y - lp && logo < V.y + V.h + lp) drawSlalomSnowLogo(c, V.sx(0), logo, scale);
    for (const n of SLALOM_SPLIT_GATES) {
      const py = V.sy(getSlalomGateY(n));
      if (py < V.y - 30 || py > V.y + V.h + 30) continue;
      c.save();
      c.setLineDash([Math.max(2, scale * 0.28), Math.max(2, scale * 0.26)]);
      c.lineCap = "butt";
      c.strokeStyle = "rgba(11,59,115,0.18)";
      c.lineWidth = Math.max(1, scale * 0.07);
      c.beginPath();
      c.moveTo(V.sx(-FENCE + 0.45), py);
      c.lineTo(V.sx(FENCE - 0.45), py);
      c.stroke();
      c.restore();
    }
    const fpx = V.sy(FINISH_Y);
    if (fpx > V.y - 4 * scale && fpx < V.y + V.h + 4 * scale) {
      drawSlalomFinish(c, V.sx(0), fpx, { scale, layer: "back" });
    }
    if (V.sy(-7) < V.y + V.h + 4 && V.sy(RAMP + 1) > V.y - 4) {
      drawSlalomStartHouse(c, V.sx(0), V.sy(0), { scale, layer: "back", camX: V.camX });
    }
  }

  // The scraped groove of earlier runs along both ideal lines, with scrape
  // marks through each turn (strongest just past the pole).
  function drawWornLines(c: CanvasRenderingContext2D, V: SlalomView, scale: number) {
    const y0 = Math.max(V.top - 3, RAMP + 3);
    const y1 = Math.min(V.bottom + 3, FINISH_Y + 4);
    if (y1 <= y0) return;
    const ya = RAMP + 3;
    const yb = FINISH_Y - 1;
    const yc = FINISH_Y + 5;
    const span = yc - ya;
    const step = 0.3;
    slalomSides.forEach((side, si) => {
      const g = c.createLinearGradient(0, V.sy(ya), 0, V.sy(yc));
      g.addColorStop(0, "rgba(160,180,212,0)");
      g.addColorStop(10 / span, "rgba(160,180,212,0.09)");
      g.addColorStop((yb - ya) / span, "rgba(160,180,212,0.09)");
      g.addColorStop(1, "rgba(160,180,212,0)");
      c.save();
      c.lineCap = "butt";
      c.lineJoin = "round";
      c.strokeStyle = g;
      c.lineWidth = 1.15 * scale;
      c.beginPath();
      // samples on a world grid, so neighbouring strips trace the same line
      c.moveTo(V.sx(getSlalomIdealLine(side, y0).x), V.sy(y0));
      for (let i = Math.floor(y0 / step) + 1; i * step < y1; i += 1) {
        const y = i * step;
        c.lineTo(V.sx(getSlalomIdealLine(side, y).x), V.sy(y));
      }
      c.lineTo(V.sx(getSlalomIdealLine(side, y1).x), V.sy(y1));
      c.stroke();
      c.restore();
      for (let n = 1; n <= SLALOM_GATE_COUNT; n += 1) {
        const gy = getSlalomGateY(n);
        if (gy + 2 < y0 || gy - 7 > y1) continue;
        let count = 0;
        for (let y = gy - 7; y <= gy + 1.6 && count < 64; y += 0.2) {
          wornXY[count * 2] = V.sx(getSlalomIdealLine(side, y).x);
          wornXY[count * 2 + 1] = V.sy(y);
          count += 1;
        }
        drawSlalomSkid(c, wornXY, count, { scale, width: 0.95, alpha: 0.55, seed: n * 2 + si, streaks: 3 });
      }
    });
  }

  function addItem(y: number, kind: number, side: SlalomSide, n: number, x: number, rider: SlalomDrawRider | null) {
    let it = itemPool[itemCount];
    if (!it) {
      it = { y: 0, kind: 0, side: "RED", n: 0, x: 0, rider: null };
      itemPool[itemCount] = it;
    }
    itemCount += 1;
    it.y = y;
    it.kind = kind;
    it.side = side;
    it.n = n;
    it.x = x;
    it.rider = rider;
    items.push(it);
  }

  // A gate's stubby flex, -1..1 (+ toward the flag). With the race's close
  // passes, a knocked stubby is pushed over as the rider goes by, then
  // springs back and forth until it settles (slapCurve), on the race clock,
  // and eases back to rest once the replay stops. Without them a stubby
  // flexes while a rider of that course is just past it and within a metre
  // of it. A hit given with the frame flexes it further.
  function hitFor(side: SlalomSide, n: number, gx: number, gy: number) {
    let best = 0;
    if (framePasses && frameTime !== undefined) {
      for (const p of framePasses) {
        if (p.side !== side || p.gate !== n) continue;
        const flex = p.amount * SLAP_FLEX * slapCurve(raceTime - p.t, reduced) * settle;
        if (Math.abs(flex) > Math.abs(best)) best = flex;
      }
    } else {
      for (const r of frameRiders) {
        if (r.side !== side) continue;
        const lat = Math.abs(r.x - gx);
        const dy = r.y - gy;
        const k = clamp((1.05 - lat) / 0.6, 0, 1) * clamp(1 - Math.abs(dy - 0.5) / 1.3, 0, 1);
        best = Math.max(best, k * 0.68);
      }
    }
    if (frameHits) {
      for (const h of frameHits) {
        if (h.side === side && h.gate === n) best = Math.max(best, clamp(h.amount, 0, 1));
      }
    }
    return best;
  }

  // The snow a knocked gate throws off its flag: a few grains thrown out
  // past the flag and down the hill, arcing up and falling back within
  // PUFF_S of the pass. `dir` is the flag's side of the stubby (+1 screen
  // right). None with reduced motion.
  function drawPuff(ctx: CanvasRenderingContext2D, side: SlalomSide, n: number, gx: number, gy: number, dir: number) {
    if (reduced || !framePasses || frameTime === undefined) return;
    for (const p of framePasses) {
      if (p.side !== side || p.gate !== n) continue;
      const age = raceTime - p.t;
      if (!(age > 0 && age < PUFF_S)) continue;
      const u = age / PUFF_S;
      const a = p.amount * (1 - u) * (1 - u) * settle;
      if (a <= 0.02) continue;
      const out = 1 - (1 - u) * (1 - u);
      const x0 = view.sx(gx + dir * 0.35);
      const y0 = view.sy(gy + 0.15);
      const sideSeed = side === "RED" ? 61 : 67;
      ctx.save();
      for (let pass = 0; pass < 2; pass += 1) {
        ctx.beginPath();
        for (let k = 0; k < PUFF_GRAINS; k += 1) {
          const h1 = slalomHash(n, k, sideSeed);
          const h2 = slalomHash(k, n, sideSeed + 2);
          const h3 = slalomHash(n + k, k, sideSeed + 4);
          // out past the flag and down the hill, a fan about 90 degrees wide
          const ang = (dir > 0 ? 0.55 : Math.PI - 0.55) + (h1 - 0.5) * 1.6;
          const dist = (0.15 + 1.05 * (0.45 + 0.55 * h2) * out) * S;
          const lift = 0.75 * (0.4 + 0.6 * h3) * 4 * u * (1 - u) * SLALOM_VZ * S;
          const r = Math.max(0.8, (0.075 + 0.07 * h3) * S * (1 - 0.35 * u));
          // the shaded underside, then the lit top
          const px = x0 + Math.cos(ang) * dist + (pass === 0 ? r * 0.12 : -r * 0.12);
          const py = y0 + Math.sin(ang) * dist * 0.75 - lift + (pass === 0 ? r * 0.18 : -r * 0.12);
          const rr = pass === 0 ? r : r * 0.74;
          ctx.moveTo(px + rr, py);
          ctx.arc(px, py, rr, 0, Math.PI * 2);
        }
        ctx.fillStyle = pass === 0 ? "rgba(122,150,194," + a.toFixed(3) + ")" : "rgba(255,255,255," + a.toFixed(3) + ")";
        ctx.fill();
      }
      ctx.restore();
    }
  }

  // Loose snow grains fixed on the piste, smeared along the screen by how far
  // the camera moved over the shutter (`blur`, m; less than 0 when it moved
  // back up): streaks at speed, shorter in slow motion, gone while the
  // camera is still. Painted on the snow, under the trails, gates, riders,
  // and the start lights.
  function drawGrains(ctx: CanvasRenderingContext2D, blur: number) {
    const V = view;
    const len = blur * S;
    const k = settle * smooth(0.4, 3, Math.abs(len)) * streakInk(blur);
    if (!(k > 0.004)) return;
    const i0 = Math.ceil((-FENCE + 0.35) / GRAIN_X);
    const i1 = Math.floor((FENCE - 0.35) / GRAIN_X) - 1;
    // from the foot of the start ramps down
    const j0 = Math.max(Math.ceil(RAMP / GRAIN_Y), Math.floor((V.top - Math.max(0, blur) * 1.35) / GRAIN_Y) - 1);
    const j1 = Math.ceil((V.bottom - Math.min(0, blur) * 1.35) / GRAIN_Y);
    let n = 0;
    for (let j = j0; j <= j1 && n < GRAIN_MAX; j += 1) {
      for (let i = i0; i <= i1 && n < GRAIN_MAX; i += 1) {
        const h = slalomHash(i, j, seed + 101);
        if (h >= GRAIN_SHARE) continue;
        const py = V.sy((j + slalomHash(j, i, seed + 103)) * GRAIN_Y);
        // a little longer or shorter each, so they read as snow, not a grid
        const l = len * (0.65 + (0.7 * h) / GRAIN_SHARE);
        if (Math.min(py, py + l) > V.h + 1 || Math.max(py, py + l) < -1) continue;
        grainXYL[n * 3] = V.sx((i + slalomHash(i, j, seed + 107)) * GRAIN_X);
        grainXYL[n * 3 + 1] = py;
        grainXYL[n * 3 + 2] = l;
        grainDark[n] = slalomHash(i + 7, j, seed + 109) < 0.28 ? 1 : 0;
        n += 1;
      }
    }
    // thin upright rectangles in two shades: each filled on its own, which
    // rasterises much faster than stroked lines or one path of them all
    for (let dark = 0; dark < 2; dark += 1) {
      const w = Math.max(0.55, S * (dark ? 0.05 : 0.035));
      ctx.fillStyle = dark
        ? "rgba(96,122,166," + (0.3 * k).toFixed(3) + ")"
        : "rgba(120,146,186," + (0.26 * k).toFixed(3) + ")";
      for (let m = 0; m < n; m += 1) {
        if (grainDark[m] !== dark) continue;
        const l = grainXYL[m * 3 + 2];
        ctx.fillRect(grainXYL[m * 3] - w / 2, l < 0 ? grainXYL[m * 3 + 1] + l : grainXYL[m * 3 + 1], w, Math.abs(l));
      }
    }
  }

  // Snow in the air between the camera and the slope: a few flakes in three
  // layers sliding up the screen faster than the ground (each layer `pace`
  // times as fast) and swaying a little on the race clock, out of focus and
  // smeared over the same shutter into soft streaks. None while the camera
  // is still, none with reduced motion, and none over the start lights.
  function drawAirSnow(ctx: CanvasRenderingContext2D, blur: number, below: number) {
    if (reduced) return;
    const V = view;
    const k = settle * smooth(0.05, 0.45, Math.abs(blur));
    if (!(k > 0.004)) return;
    const wide = V.w / S;
    const span = V.h / S + 3;
    ctx.save();
    ctx.lineCap = "round";
    for (let layer = 0; layer < AIR.length; layer += 1) {
      const L = AIR[layer];
      const smear = L.pace * blur * S;
      ctx.beginPath();
      for (let i = 0; i < L.count; i += 1) {
        const u = slalomHash(i, layer, seed + 211) * span - L.pace * V.top;
        // each time a flake wraps round it comes back somewhere else
        const lap = Math.floor(u / span);
        const sway = 0.3 * Math.sin(raceTime * (0.5 + 0.5 * slalomHash(i, layer, seed + 213)) + 6.283 * slalomHash(layer, i, seed + 217));
        const x = V.x + (slalomHash(i, lap * 3 + layer, seed + 219) * wide + sway) * S;
        const y = V.y + (u - lap * span - 1.5) * S;
        if (y < below) continue;
        ctx.moveTo(x, y);
        ctx.lineTo(x, y + smear);
      }
      ctx.lineWidth = Math.max(1, L.r * 2 * S);
      ctx.strokeStyle = "rgba(168,190,226," + (L.alpha * k * streakInk(L.pace * blur)).toFixed(3) + ")";
      ctx.stroke();
    }
    ctx.restore();
  }

  // Speed lines behind a rider riding fast: thin strokes off the back of
  // the body along the line they ride, longer the faster, in their colour
  // and the snow's shadow blue.
  function drawSpeedLines(
    ctx: CanvasRenderingContext2D,
    r: SlalomDrawRider,
    bx: number,
    by: number,
    heading: number,
    amount: number,
  ) {
    const dx = Math.sin(heading);
    const dy = Math.cos(heading);
    const C = getSlalomSideColors(r.side);
    ctx.save();
    ctx.lineCap = "round";
    for (let k = 0; k < SPEED_LINES.length; k += 1) {
      const [across, z, share] = SPEED_LINES[k];
      const len = SPEED_LINE_M * share * amount * S;
      const x0 = bx + (dy * across - dx * 0.45) * S;
      const y0 = by + (-dx * across - dy * 0.45 - z * SLALOM_VZ) * S;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x0 - dx * len, y0 - dy * len);
      ctx.lineWidth = Math.max(0.7, S * (k === 1 ? 0.06 : 0.045));
      ctx.strokeStyle = k % 2 === 1 ? C.tint : "rgb(120,146,186)";
      ctx.globalAlpha = (k % 2 === 1 ? 0.5 : 0.42) * amount;
      ctx.stroke();
    }
    ctx.restore();
  }

  // The scrub through a gate: a sheet of snow fanned off the board's
  // outside edge as the rider brakes round the pole, under the spray's
  // grains, the part of it behind the board trailing back along the slide.
  // Filled without an outline over its own shaded underside, so it reads as
  // loose snow rather than a cut-out. `scrub` 0..1.
  function drawScrubFan(
    ctx: CanvasRenderingContext2D,
    bx: number,
    by: number,
    heading: number,
    turn: number,
    scrub: number,
    opacity: number,
  ) {
    const out = outsideAngle(heading, turn) + turn * 0.3;
    const reach = (0.75 + 1.35 * scrub) * S;
    const half = 0.48 + 0.22 * scrub;
    const lift = 0.5 * scrub * SLALOM_VZ * S;
    const ax = bx + Math.cos(out) * 0.2 * S;
    const ay = by + Math.sin(out) * 0.2 * S;
    // the way the board is going, on screen
    const tx = Math.sin(heading);
    const ty = Math.cos(heading);
    const clumps = 4;
    const sheet = (dx: number, dy: number) => {
      // a point `d` out from the edge at angle `a`, `up` above the snow
      const at = (a: number, d: number, up: number, k: number) => {
        const ox = Math.cos(a) * d;
        const oy = Math.sin(a) * d;
        const back = Math.min(0, ox * tx + oy * ty) * (SCRUB_TRAIL - 1);
        return k === 0 ? ax + dx + ox + tx * back : ay + dy + oy + ty * back - up;
      };
      ctx.beginPath();
      ctx.moveTo(ax + dx, ay + dy);
      // the far edge breaks into clumps
      for (let c = 0; c <= clumps; c += 1) {
        const a = out - half + (2 * half * c) / clumps;
        const d = reach * (c === 0 || c === clumps ? 0.72 : 0.9 + 0.1 * Math.sin(c * 2.1));
        const up = lift * (d / reach);
        if (c === 0) ctx.lineTo(at(a, d, up, 0), at(a, d, up, 1));
        else {
          const am = a - half / clumps;
          const dm = d * 1.08;
          ctx.quadraticCurveTo(
            at(am, dm, lift * 1.08, 0),
            at(am, dm, lift * 1.08, 1),
            at(a, d, up, 0),
            at(a, d, up, 1),
          );
        }
      }
      ctx.closePath();
    };
    sheet(0.05 * S, 0.12 * S);
    ctx.fillStyle = "rgba(150,176,214," + (0.3 * scrub * opacity).toFixed(3) + ")";
    ctx.fill();
    sheet(0, 0);
    ctx.fillStyle = "rgba(255,255,255," + (0.62 * scrub * opacity).toFixed(3) + ")";
    ctx.fill();
  }

  function drawItem(ctx: CanvasRenderingContext2D, it: Item) {
    const V = view;
    switch (it.kind) {
      case KIND_HOUSE:
        // posts and flaps: over riders in the gates, under riders on the ramps
        drawSlalomStartHouse(ctx, V.sx(0), V.sy(0), { scale: S, layer: "front", open, camX: V.camX });
        break;
      case KIND_GATE: {
        const flip = getSlalomGateFlip(it.x, getSlalomLaneX(it.side));
        drawSlalomGate(ctx, V.sx(it.x), V.sy(it.y), {
          side: it.side,
          flip,
          scale: S,
          persp: V.persp(it.x),
          hit: hitFor(it.side, it.n, it.x, it.y),
        });
        drawPuff(ctx, it.side, it.n, it.x, it.y, flip ? -1 : 1);
        break;
      }
      case KIND_POST: {
        // the photocells stand just past the timing line, as in the mockups
        const ex = FENCE - 0.45;
        drawSlalomTimingPost(ctx, V.sx(-ex), V.sy(it.y), S, 1, V.persp(-ex));
        drawSlalomTimingPost(ctx, V.sx(ex), V.sy(it.y), S, -1, V.persp(ex));
        break;
      }
      case KIND_JUDGE: {
        // the flag goes up as the rider is called out: a few tenths of a
        // second into the stop (stateT runs 0..1 through it)
        const r = it.rider;
        const a = r ? smooth(0, 0.06, r.stateT) : 1;
        if (a <= 0) break;
        ctx.save();
        ctx.globalAlpha = a;
        drawSlalomGateJudge(ctx, V.sx(it.x), V.sy(it.y), {
          scale: S,
          persp: V.persp(it.x),
          seed: it.side === "RED" ? 5 : 6,
          flag: "up",
          t: frameTime === undefined ? 0 : frameTime * 1.5,
        });
        ctx.restore();
        break;
      }
      case KIND_RIDER:
        if (it.rider) drawRider(ctx, it.rider);
        break;
    }
  }

  function drawRider(ctx: CanvasRenderingContext2D, r: SlalomDrawRider) {
    const V = view;
    const side = r.side;
    const st = stance[side];
    resolveLook(look, r, st, frameTime, frameStopped, frameWinner);
    // blend from the last state's look after a change of state, or from a
    // rider's look across the line when the result comes in after them
    const mem = memory[side];
    const time = frameTime;
    if (time === undefined || mem.state === null || time < mem.lastTime || time - mem.lastTime > 0.5) {
      mem.changedAt = -Infinity;
    } else if (r.state !== mem.state) {
      copyLook(mem.from, mem.last);
      mem.changedAt = time;
      mem.fade = FADE_S;
    } else if (r.state === "finished" && frameWinner !== mem.winner) {
      copyLook(mem.from, mem.last);
      mem.changedAt = time;
      mem.fade = REVEAL_FADE;
    }
    mem.state = r.state;
    mem.winner = frameWinner;
    mem.lastTime = time ?? 0;
    copyLook(mem.last, look);
    const fw = time === undefined ? 0 : 1 - smooth(0, mem.fade, time - mem.changedAt);
    let heading = look.heading;
    if (fw > 0) {
      const f = mem.from;
      heading = lerp(heading, f.heading, fw);
      fromMix.pose = f.pose;
      fromMix.blendPose = f.blendPose;
      fromMix.blend = f.blend;
      fromMix.lean = f.lean;
      fromMix.t = f.t;
      fromMix.turn = f.turn;
      fromMix.skid = f.skid;
    }

    const persp = V.persp(r.x);
    const z = standZ(r.y);
    const bx = V.sx(r.x) + z * persp * S;
    const by = V.sy(r.y) - z * SLALOM_VZ * S;
    const seedR = side === "RED" ? 21 : 22;
    const amt = look.sprayAmount;
    // once the replay stops the spray fades out (settle), then is gone
    const sprayOn = amt > 0.01 && settle > 0;
    // The board's own heading at this race time. The speed lines and the
    // scrub's fan go by it rather than by the pose's blend over a change of
    // state, which runs from the screen frame that first showed the change,
    // so a replay or a jump in time draws them the same.
    const pathHeading = look.heading;
    // speed lines behind a rider riding fast along their path: long on the
    // drive out of a turn, gone in the scrub. They fade out over the last
    // metres to the finish line by position, so two riders reaching it
    // together lose theirs together.
    if (time !== undefined && (r.state === "carve" || r.state === "tuck" || r.state === "wobble")) {
      const along = (r.speed ?? 0) / Math.max(Math.cos(r.heading), 0.8);
      const fast = smooth(SPEED_FROM, SPEED_FULL, along) * settle * (1 - smooth(FINISH_Y - 14, FINISH_Y - 3, r.y));
      if (fast > 0.02) drawSpeedLines(ctx, r, bx, by, pathHeading, fast);
    }
    if (sprayOn && look.spray === SPRAY_CARVE) {
      // braking round a pole (the scrub, where the engine's skid rises) fans
      // a sheet of snow off the outside edge and throws the grains wider
      const scrub = smooth(SCRUB_FROM, SCRUB_FULL, r.skid || 0);
      if (scrub > 0.01) {
        drawScrubFan(
          ctx,
          bx - Math.sin(pathHeading) * 0.25 * S,
          by - Math.cos(pathHeading) * 0.25 * S,
          pathHeading,
          look.turn,
          scrub,
          settle,
        );
      }
      // thrown out and back (the camera rides with the rider)
      drawSlalomSpray(ctx, bx - Math.sin(heading) * 0.55 * S, by - Math.cos(heading) * 0.55 * S, {
        angle: outsideAngle(heading, look.turn) + look.turn * 0.62 * (1 - 0.4 * scrub),
        amount: Math.max(amt, scrub),
        spread: 0.75 + 0.45 * scrub,
        scale: S,
        seed: seedR,
        flow: time,
        opacity: settle,
      });
    } else if (sprayOn && look.spray === SPRAY_UP) {
      // a fall throws a burst up round the rider
      drawSlalomSpray(ctx, bx, by, {
        up: true,
        amount: amt,
        scale: S,
        seed: seedR + 20,
        flow: time,
        opacity: settle,
      });
    }
    const res = drawSlalomRider(ctx, bx, by, {
      side,
      pose: look.pose,
      blendPose: look.blendPose,
      blend: look.blend,
      heading,
      lean: look.lean,
      stance: st,
      t: look.t,
      turn: look.turn,
      skid: look.skid,
      from: fw > 0 ? fromMix : undefined,
      fromWeight: fw,
      scale: S,
      persp,
    });
    if (sprayOn && look.spray === SPRAY_WOBBLE) {
      // the caught edge throws snow forward and out, the way the board slews
      const out = r.x - getSlalomIdealLine(side, r.y).x < 0 ? 1 : -1;
      drawSlalomSpray(ctx, bx + Math.sin(heading) * 0.4 * S, by + Math.cos(heading) * 0.4 * S, {
        angle: dirAngle(heading) + out * 0.32,
        amount: amt,
        spread: 0.8,
        scale: S,
        seed: seedR + 10,
        flow: time,
        opacity: settle,
      });
    } else if (sprayOn && look.spray === SPRAY_STOP) {
      // a board (or a body) sliding across throws snow on down the hill
      drawSlalomSpray(ctx, bx, by + 0.2 * S, {
        angle: Math.PI / 2,
        amount: amt,
        spread: 1,
        scale: S,
        seed: seedR + 40,
        flow: time,
        opacity: settle,
      });
    }
    const ri = riderInfo[side];
    ri.onScreen = true;
    ri.x = bx;
    ri.y = by;
    ri.calloutX = res.callout[0];
    ri.calloutY = res.callout[1];
    ri.headX = res.head[0];
    ri.headY = res.head[1];
    ri.bounds = res.bounds;
    ri.pose = look.blendPose && look.blend >= 0.5 ? look.blendPose : look.pose;
  }

  // The rider's trail: a carved groove, with scrape marks where the board
  // (or the rider) slid.
  function drawTrail(ctx: CanvasRenderingContext2D, r: SlalomDrawRider) {
    if (r.state === "ready") return;
    const V = view;
    const y0 = Math.max(r.y - TRAIL_M, V.top - 2, RAMP);
    if (!(r.y > y0)) return;
    let n = 0;
    const pts = r.trail;
    if (pts && pts.length > 0) {
      let s = pts.length;
      while (s > 0 && pts[s - 1].y >= y0) s -= 1;
      const stride = Math.max(1, Math.ceil((pts.length - s) / (MAX_POINTS - 2)));
      for (let i = s; i < pts.length; i += stride) {
        const p = pts[i];
        trailXY[n * 2] = V.sx(p.x);
        trailXY[n * 2 + 1] = V.sy(p.y);
        trailSkid[n] = p.skid >= SKID_ON ? 1 : 0;
        n += 1;
      }
      const last = pts[pts.length - 1];
      if (n > 0 && (pts.length - 1 - s) % stride !== 0) {
        trailXY[n * 2] = V.sx(last.x);
        trailXY[n * 2 + 1] = V.sy(last.y);
        trailSkid[n] = last.skid >= SKID_ON ? 1 : 0;
        n += 1;
      }
      // the trail ends under the board
      if (n === 0 || Math.abs(r.x - last.x) + Math.abs(r.y - last.y) > 0.05) {
        trailXY[n * 2] = V.sx(r.x);
        trailXY[n * 2 + 1] = V.sy(r.y);
        trailSkid[n] = (r.skid || 0) >= SKID_ON ? 1 : 0;
        n += 1;
      }
    } else {
      // the ideal line, easing onto the rider's own offset over the last 3 m
      const dx = r.x - getSlalomIdealLine(r.side, r.y).x;
      for (let y = y0; y < r.y && n < MAX_POINTS - 1; y += 0.25) {
        const e = smooth(r.y - 3, r.y, y);
        trailXY[n * 2] = V.sx(getSlalomIdealLine(r.side, y).x + dx * e);
        trailXY[n * 2 + 1] = V.sy(y);
        trailSkid[n] = 0;
        n += 1;
      }
      trailXY[n * 2] = V.sx(r.x);
      trailXY[n * 2 + 1] = V.sy(r.y);
      trailSkid[n] = 0;
      n += 1;
    }
    if (n < 2) return;
    // a segment is a skid when the point it ends at is
    let anySkid = false;
    let anyCarve = false;
    for (let i = 1; i < n; i += 1) {
      if (trailSkid[i]) anySkid = true;
      else anyCarve = true;
    }
    // the groove fades from its old end to its newest carved point
    let newest = n - 1;
    while (newest > 0 && trailSkid[newest]) newest -= 1;
    const fy0 = trailXY[1];
    const fy1 = trailXY[newest * 2 + 1];
    if (anyCarve) {
      drawSlalomCarveTrail(ctx, trailXY, n, {
        scale: S,
        fadeFrom: fy0,
        fadeTo: fy1,
        gaps: anySkid ? trailSkid : undefined,
      });
    }
    if (!anySkid) return;
    const seedS = r.side === "RED" ? 15 : 5;
    let i = 1;
    while (i < n) {
      if (!trailSkid[i]) {
        i += 1;
        continue;
      }
      const a = i - 1;
      while (i < n && trailSkid[i]) i += 1;
      const b = i - 1;
      const span = fy1 - fy0;
      const fade = Math.abs(span) < 1 ? 1 : getSlalomTrailFade((trailXY[b * 2 + 1] - fy0) / span);
      const sub = trailXY.subarray(a * 2, (b + 1) * 2);
      // a broad scraped smear plus the sharp streaks of the edge; alpha
      // past 1 is how strong a fresh skid reads beside a groove
      drawSlalomSkid(ctx, sub, b - a + 1, { scale: S, width: 0.85, alpha: 1.7 * fade, seed: seedS, streaks: 4 });
      drawSlalomSkid(ctx, sub, b - a + 1, {
        scale: S,
        width: 0.6,
        alpha: 1.8 * fade,
        seed: seedS + 3,
        band: false,
        streaks: 5,
      });
    }
  }

  function draw(ctx: CanvasRenderingContext2D, frame: SlalomFrame): SlalomFrameInfo {
    const W = Math.max(1, frame.size.width);
    const H = Math.max(1, frame.size.height);
    const dpr = frame.size.dpr > 0 ? frame.size.dpr : 1;
    const devW = ctx.canvas.width;
    const devH = ctx.canvas.height;
    const cam = frame.camera ?? {};
    S = cam.scale && cam.scale > 0 ? cam.scale : W / 24;
    if (devW !== tileDevW || W !== tileCssW || S !== tileS || dpr !== tileDpr) resetTiles(devW, W, S, dpr);
    const pxPerM = S * dpr;
    const wantTop = cam.top ?? getSlalomFollowTop(frame.riders, cam, H / S);
    const topDev = Math.round(wantTop * pxPerM);
    const top = topDev / pxPerM;
    updateSlalomView(view, { x: 0, y: 0, w: W, h: H }, { scale: S, top });
    frameTime = frame.time;
    frameStopped = frame.stopped;
    frameRiders = frame.riders;
    frameHits = frame.hits;
    framePasses = frame.passes;
    raceTime = (frame.time ?? 0) - Math.max(0, frame.stopped ?? 0);
    settle = frame.stopped === undefined ? 1 : 1 - smooth(0, SPRAY_SETTLE, frame.stopped);
    const blur = frame.time === undefined ? 0 : (cam.blur ?? 0);
    // who celebrates: the board's winner, or as the board reads two times
    const board = frame.board;
    frameWinner = board?.winner;
    if (frameWinner === undefined && typeof board?.redTime === "number" && typeof board.blueTime === "number") {
      frameWinner = board.redTime <= board.blueTime ? "RED" : "BLUE";
    }
    open = clamp(frame.gatesOpen ?? 0, 0, 1);

    // ---- the still slope
    const k0 = Math.floor(topDev / tileH);
    const k1 = Math.floor((topDev + devH - 1) / tileH);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    if (!cacheOff) {
      for (let k = k0; k <= k1; k += 1) {
        const t = tileFor(k);
        if (!t) {
          cacheOff = true;
          break;
        }
        ctx.drawImage(t.canvas, 0, k * tileH - topDev);
      }
    }
    ctx.restore();

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    if (cacheOff) paintStill(ctx, view, S);
    drawGrains(ctx, blur);

    const startOn = view.sy(-7) < H + 4 && view.sy(RAMP + 1) > -4;
    const lights = open > 0 ? 4 : clamp(Math.floor(frame.lights ?? 0), 0, 3);
    if (startOn && lights > 0) drawSlalomStartLights(ctx, view.sx(0), view.sy(0), { scale: S, lights, camX: view.camX });

    for (const r of frame.riders) drawTrail(ctx, r);

    // ---- everything with height, back to front
    items.length = 0;
    itemCount = 0;
    if (startOn) addItem(0.001, KIND_HOUSE, "RED", 0, 0, null);
    for (let n = 1; n <= SLALOM_GATE_COUNT; n += 1) {
      const gy = getSlalomGateY(n);
      if (gy < view.top - 3 || gy > view.bottom + 3) continue;
      addItem(gy, KIND_GATE, "RED", n, getSlalomGateX("RED", n), null);
      addItem(gy, KIND_GATE, "BLUE", n, getSlalomGateX("BLUE", n), null);
    }
    for (const n of SLALOM_SPLIT_GATES) {
      const py = view.sy(getSlalomGateY(n));
      if (py >= -30 && py <= H + 30) addItem(getSlalomGateY(n) + 0.01, KIND_POST, "RED", n, 0, null);
    }
    for (const side of slalomSides) {
      riderInfo[side].onScreen = false;
      info.riders[side] = null;
    }
    for (const r of frame.riders) {
      const ri = riderInfo[r.side];
      info.riders[r.side] = ri;
      ri.x = view.sx(r.x);
      ri.y = view.sy(r.y);
      ri.calloutX = ri.x;
      ri.calloutY = ri.y - 2.4 * S;
      ri.headX = ri.x;
      ri.headY = ri.y - 1.5 * S;
      const py = ri.y;
      if (py > -4 * S && py < H + 3 * S && ri.x > -3 * S && ri.x < W + 3 * S) {
        addItem(r.y, KIND_RIDER, r.side, 0, r.x, r);
      }
      if (r.state === "dsq") {
        let gate = r.missedGate ?? 0;
        if (!(gate >= 1)) {
          for (let n = SLALOM_GATE_COUNT; n >= 1; n -= 1) {
            if (getSlalomGateY(n) <= r.y) {
              gate = n;
              break;
            }
          }
        }
        if (gate >= 1 && gate <= SLALOM_GATE_COUNT) {
          const gy = getSlalomGateY(gate);
          if (gy > view.top - 3 && gy < view.bottom + 3) {
            const jx = getSlalomLaneX(r.side) + (r.side === "RED" ? -4.6 : 4.6);
            addItem(gy + 0.02, KIND_JUDGE, r.side, gate, jx, r);
          }
        }
      }
    }
    items.sort(byY);

    const fpx = view.sy(FINISH_Y);
    const finishOn = fpx > -20 && fpx < H + 9 * S * 0.6 + 20;
    // past the line is nearer the camera than the gantry
    const lateY = finishOn ? FINISH_Y + 0.6 : Infinity;
    for (const it of items) if (it.y <= lateY) drawItem(ctx, it);
    if (finishOn) {
      const b = frame.board;
      drawSlalomFinish(ctx, view.sx(0), fpx, {
        scale: S,
        layer: "front",
        redTime: b?.redTime,
        blueTime: b?.blueTime,
        digits: b?.digits,
        winner: b?.winner,
      });
    }
    for (const it of items) if (it.y > lateY) drawItem(ctx, it);
    // nearest the camera, and kept off the start house with its lights
    drawAirSnow(ctx, blur, startOn ? view.sy(RAMP + 0.5) : -Infinity);
    ctx.restore();

    // ---- keep the strips near the view, and paint the next one down
    if (!cacheOff) {
      for (const [k, t] of tiles) {
        if (k < k0 - 1 || k > k1 + 2) {
          tiles.delete(k);
          spare.push(t);
        }
      }
      while (spare.length > 3) {
        const t = spare.pop();
        if (t) {
          t.canvas.width = 0;
          t.canvas.height = 0;
        }
      }
      if (!tiles.has(k1 + 1)) tileFor(k1 + 1);
    }

    info.top = top;
    info.scale = S;
    info.width = W;
    info.height = H;
    info.laneX.RED = view.sx(getSlalomLaneX("RED"));
    info.laneX.BLUE = view.sx(getSlalomLaneX("BLUE"));
    if (startOn) {
      startPos.x = view.sx(0);
      startPos.y = view.sy(0);
      info.start = startPos;
    } else {
      info.start = null;
    }
    if (finishOn) {
      finishPos.x = view.sx(0);
      finishPos.y = fpx;
      info.finish = finishPos;
    } else {
      info.finish = null;
    }
    return info;
  }

  function dispose() {
    disposed = true;
    if (fonts) fonts.removeEventListener("loadingdone", onFonts);
    invalidate();
    for (const t of spare) {
      t.canvas.width = 0;
      t.canvas.height = 0;
    }
    spare.length = 0;
  }

  return { draw, invalidate, dispose };
}

function newMemory(): Memory {
  return {
    state: null,
    winner: undefined,
    changedAt: -Infinity,
    fade: FADE_S,
    lastTime: 0,
    last: newLook(),
    from: newLook(),
  };
}

function blankRiderInfo(side: SlalomSide): SlalomRiderInfo {
  return {
    side,
    onScreen: false,
    x: 0,
    y: 0,
    calloutX: 0,
    calloutY: 0,
    headX: 0,
    headY: 0,
    bounds: { x: 0, y: 0, w: 0, h: 0 },
    pose: "tuck",
  };
}
