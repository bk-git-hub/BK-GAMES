import {
  SLALOM_FENCE_X,
  SLALOM_LANE_GAP,
  SLALOM_START_RAMP,
  SLALOM_START_Y,
  slalomRolls,
  type SlalomSide,
} from "@bk-games/shared/src/slalom-local";

// BK Slalom's canvas art kit: riders in nine poses, gates whose stubby
// turning pole flexes when brushed, carve trails, skid marks, spray, the
// start house, the finish gantry with its timing board, fences, trees,
// spectators, split posts, gate judges, and the groomed slope. Flat two-tone
// vector style (a dark silhouette outline, light from the upper left), no
// image files, no Math.random: the same inputs always paint the same pixels.
//
// World units are metres: X across the slope (+ = screen right), Y down the
// fall line (+ = downhill = screen bottom), Z up. The course geometry (lanes,
// fences, gates, rolls) comes from the course module. A high oblique camera
// downhill of the action looks up the course:
//   screenX = x + (X + Z * persp) * S
//   screenY = y + (Y - Z * SLALOM_VZ) * S
// S is the scale in pixels per metre (15 on a phone shows both lanes; below
// 32 px/m lines and parts thicken a little to stay readable). persp is the
// lean of tall things away from the camera's centre line: pass
// view.persp(worldX). Paint back to front by Y; every function paints its own
// cast shadow first (sun from the upper left) in "darken" mode, so shadows
// never stack. Headings are radians: 0 = straight downhill, + = toward screen
// right. turn is +1 while the heading increases (curving toward screen
// right), -1 while it decreases.

type Vec3 = [number, number, number];
type Pt = [number, number];

export type SlalomPose =
  | "ready"
  | "carveToe"
  | "carveHeel"
  | "tuck"
  | "wobble"
  | "fall"
  | "getUp"
  | "celebrate"
  | "dsq";

export const slalomPoses: readonly SlalomPose[] = [
  "ready",
  "carveToe",
  "carveHeel",
  "tuck",
  "wobble",
  "fall",
  "getUp",
  "celebrate",
  "dsq",
];

const TAU = Math.PI * 2;
// Screen-up metres per metre of height (the camera looks about 59 degrees
// down; ground metres are not foreshortened).
export const SLALOM_VZ = 0.6;
// Painter's order key: Y + Z * SLALOM_DEPTH_Z (bigger = nearer the camera).
export const SLALOM_DEPTH_Z = 1.65;
// Tall things lean away from the camera's centre line by (worldX * this)
// screen metres per metre of height.
export const SLALOM_PERSP = 0.02;
const VZ = SLALOM_VZ;
const DEPTH_Z = SLALOM_DEPTH_Z;
// Sun from the upper left: ground shadow offset per metre of height.
const SUN = { x: 0.42, y: 0.3 };
// Unit vector from the snow toward the camera (world X, Y, Z).
const CAM: Vec3 = [0, 0.515, 0.857];
const OUTLINE = "#141b2d";
// The red and blue dye lines either side of the dotted centre line.
const DYE_X = 1;

// ---------------------------------------------------------------- helpers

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

const rgbCache = new Map<string, Vec3>();
function hexRgb(hex: string): Vec3 {
  let c = rgbCache.get(hex);
  if (!c) {
    const n = parseInt(hex.slice(1), 16);
    c = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    rgbCache.set(hex, c);
  }
  return c;
}
function rgb(hex: string): string {
  const c = hexRgb(hex);
  return "rgb(" + c[0] + "," + c[1] + "," + c[2] + ")";
}
function rgba(hex: string, a: number): string {
  const c = hexRgb(hex);
  return "rgba(" + c[0] + "," + c[1] + "," + c[2] + "," + a + ")";
}
const shadeCache = new Map<string, string>();
// k < 0 darkens toward black, k > 0 lightens toward white.
function shade(hex: string, k: number): string {
  const key = hex + k;
  let out = shadeCache.get(key);
  if (!out) {
    const c = hexRgb(hex);
    const f = (v: number) => Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k);
    out = "rgb(" + f(c[0]) + "," + f(c[1]) + "," + f(c[2]) + ")";
    shadeCache.set(key, out);
  }
  return out;
}

// Seeded RNG (mulberry32): rng(seed)() -> [0, 1).
function rng(seed: number): () => number {
  let a = (Math.floor(seed) >>> 0) ^ 0x9e3779b9;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Position-stable hash of up to three integers -> [0, 1).
export function slalomHash(a: number, b: number, c: number): number {
  let h = Math.imul((a | 0) ^ 0x27d4eb2d, 0x85ebca6b);
  h ^= Math.imul(((b | 0) + 0x165667b1) | 0, 0xc2b2ae35);
  h ^= Math.imul(((c | 0) + 0x9e3779b9) | 0, 0x27d4eb2f);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}
const hash = slalomHash;

// ----------------------------------------------------------------- colours

export type SlalomSideColors = {
  id: SlalomSide;
  main: string;
  tint: string;
  dark: string;
  pale: string;
  letter: string;
  name: string;
  // The limbs on the far side of the body, a shade darker.
  farMain: string;
  farDark: string;
};

function sideTone(
  id: SlalomSide,
  main: string,
  tint: string,
  dark: string,
  pale: string,
): SlalomSideColors {
  return {
    id,
    main,
    tint,
    dark,
    pale,
    letter: id === "RED" ? "R" : "B",
    name: id,
    farMain: shade(main, -0.2),
    farDark: shade(dark, -0.18),
  };
}

export const slalomColors = {
  ink: "#111827",
  sub: "#4b5874",
  cream: "#f7efe2",
  bkRed: "#c8272e",
  navy: "#0b3b73",
  gold: "#f2c230",
  red: sideTone("RED", "#c8272e", "#e4555c", "#8e1a20", "#f8dcdd"),
  blue: sideTone("BLUE", "#1f5fd1", "#5b8ff0", "#123d8f", "#dbe6fb"),
  snow: "#f4f7fb",
  snowShade: "#d7e1ee",
  shadow: "#c8d4e4",
  outline: OUTLINE,
  pine: { dark: "#163f35", mid: "#1f5a49", light: "#2e7a60", snow: "#f4f8fc", trunk: "#5b4030" },
  steel: "#c5cdd9",
  steelDark: "#8792a5",
  post: "#2c3447",
  glove: "#1a1e29",
  boot: "#252b3a",
  lens: "#131925",
  lensHi: "#6f93cf",
  led: "#ffd257",
  board: "#121725",
  crowd: [
    "#c8272e",
    "#0b3b73",
    "#f2c230",
    "#0f7a4c",
    "#e8edf5",
    "#1f5fd1",
    "#b45309",
    "#6b4ea8",
    "#111827",
    "#e4555c",
  ] as readonly string[],
};
const colors = slalomColors;

export function getSlalomSideColors(side: SlalomSide | undefined): SlalomSideColors {
  return side === "BLUE" ? colors.blue : colors.red;
}
const sideColors = getSlalomSideColors;

// ------------------------------------------------------------------- fonts

// The condensed display face for numbers and signs; set it to the app's
// next/font stack before drawing.
let displayFont = '"Barlow Condensed", "Arial Narrow", sans-serif';

export function setSlalomArtFont(stack: string) {
  displayFont = stack;
}

function font(weight: number, px: number, italic: boolean): string {
  return (italic ? "italic " : "") + weight + " " + Math.max(1, px).toFixed(2) + "px " + displayFont;
}

// Sets a font no wider than maxW; returns the size used.
function fitFont(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxW: number,
  px: number,
  weight: number,
  italic: boolean,
): number {
  ctx.font = font(weight, px, italic);
  const w = ctx.measureText(text).width;
  if (w > maxW && w > 0) {
    px = (px * maxW) / w;
    ctx.font = font(weight, px, italic);
  }
  return px;
}

// Small readability boost for small scales (1 at >= 32 px/m, up to 1.45).
function boostFor(S: number) {
  return clamp(1 + (32 - S) / 40, 1, 1.45);
}

// ------------------------------------------------- path helpers (pixels)

type Paint = string | CanvasGradient;

function pathPoly(ctx: CanvasRenderingContext2D, pts: readonly Pt[]) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
}
function fillPoly(ctx: CanvasRenderingContext2D, pts: readonly Pt[], fill: Paint) {
  pathPoly(ctx, pts);
  ctx.fillStyle = fill;
  ctx.fill();
}
function strokeLine(
  ctx: CanvasRenderingContext2D,
  pts: readonly Pt[],
  w: number,
  col: Paint,
  ox = 0,
  oy = 0,
) {
  ctx.strokeStyle = col;
  ctx.lineWidth = w;
  ctx.beginPath();
  ctx.moveTo(pts[0][0] + ox, pts[0][1] + oy);
  for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i][0] + ox, pts[i][1] + oy);
  ctx.stroke();
}
function circle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, fill: Paint) {
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0.1, r), 0, TAU);
  ctx.fillStyle = fill;
  ctx.fill();
}
// Flat two-tone stroke: the darker shade full width, the main colour narrower
// and nudged toward the light (upper left).
function rimStroke(
  ctx: CanvasRenderingContext2D,
  pts: readonly Pt[],
  w: number,
  main: string,
  dark: string,
) {
  if (w < 3.4) {
    strokeLine(ctx, pts, w, main);
    return;
  }
  strokeLine(ctx, pts, w, dark);
  const o = w * 0.1;
  strokeLine(ctx, pts, w * 0.7, main, -o, -o);
}
function rimCircle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  main: string,
  dark: string,
) {
  if (r < 2.2) {
    circle(ctx, x, y, r, main);
    return;
  }
  circle(ctx, x, y, r, dark);
  circle(ctx, x - r * 0.12, y - r * 0.12, r * 0.8, main);
}
// Shadows draw in "darken" mode so overlapping shapes never stack up.
function shadowBegin(ctx: CanvasRenderingContext2D) {
  ctx.save();
  ctx.globalCompositeOperation = "darken";
  ctx.fillStyle = colors.shadow;
  ctx.strokeStyle = colors.shadow;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
}
function shadowEnd(ctx: CanvasRenderingContext2D) {
  ctx.restore();
}

type Projector = (X: number, Y: number, Z: number) => Pt;

// Projector for structures whose local origin sits on the course centre
// line (camX = the origin's world x): (X, Y, Z) metres -> pixels.
function projector(x: number, y: number, S: number, pk: number, camX: number): Projector {
  return (X, Y, Z) => [x + (X + Z * (X + camX) * pk) * S, y + (Y - Z * VZ) * S];
}
function shadowProjector(x: number, y: number, S: number): Projector {
  return (X, Y, Z) => [x + (X + Z * SUN.x) * S, y + (Y + Z * SUN.y) * S];
}

// ---- 3D vectors ----
function vadd(p: Vec3, q: Vec3): Vec3 {
  return [p[0] + q[0], p[1] + q[1], p[2] + q[2]];
}
function vsub(p: Vec3, q: Vec3): Vec3 {
  return [p[0] - q[0], p[1] - q[1], p[2] - q[2]];
}
function vmul(p: Vec3, k: number): Vec3 {
  return [p[0] * k, p[1] * k, p[2] * k];
}
function vdot(p: Vec3, q: Vec3) {
  return p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
}
function vcross(p: Vec3, q: Vec3): Vec3 {
  return [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
}
function vlen(p: Vec3) {
  return Math.sqrt(p[0] * p[0] + p[1] * p[1] + p[2] * p[2]);
}
function vnorm(p: Vec3): Vec3 {
  const l = vlen(p);
  return l > 1e-9 ? [p[0] / l, p[1] / l, p[2] / l] : [0, 0, 1];
}
function vmix(p: Vec3, q: Vec3, k: number): Vec3 {
  return [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, p[2] + (q[2] - p[2]) * k];
}

// Two-bone IK in 3D: root A, target C, bone lengths, pole = bend side.
function ik3(A: Vec3, C: Vec3, l1: number, l2: number, pole: Vec3): { joint: Vec3; end: Vec3 } {
  const d = vsub(C, A);
  const dist = vlen(d);
  const dl = clamp(dist, Math.abs(l1 - l2) + 1e-4, l1 + l2 - 1e-4);
  const u: Vec3 = dist > 1e-6 ? vmul(d, 1 / dist) : [0, 0, -1];
  const xx = (l1 * l1 - l2 * l2 + dl * dl) / (2 * dl);
  const hh = Math.sqrt(Math.max(0, l1 * l1 - xx * xx));
  let p = vsub(pole, vmul(u, vdot(pole, u)));
  if (vlen(p) < 1e-6) p = Math.abs(u[2]) < 0.9 ? vsub([0, 0, 1], vmul(u, u[2])) : [1, 0, 0];
  p = vnorm(p);
  return { joint: vadd(A, vadd(vmul(u, xx), vmul(p, hh))), end: vadd(A, vmul(u, dl)) };
}

// =========================================================================
// Rider: a 3D puppet (metres) posed, inclined, turned by heading, projected
// by the oblique camera, and painted back to front. Local frame: a = along
// the board toward the nose, b = across the board toward the toe edge,
// z = up. Board centre on the snow = 0.
// =========================================================================

const RD = {
  footA: 0.25,
  ankleZ: 0.12,
  shin: 0.45,
  thigh: 0.46,
  torso: 0.5,
  neck: 0.09,
  shoulder: 0.19,
  hipHalf: 0.105,
  upperArm: 0.31,
  foreArm: 0.32,
  wThigh: 0.17,
  wShin: 0.14,
  wUpper: 0.12,
  wFore: 0.105,
  wTorso: 0.31,
  wShoulder: 0.18,
  wHip: 0.23,
  glove: 0.066,
  helmet: 0.138,
  boardHalfW: 0.125,
};

// Poses whose natural heading is across the slope: +1 toes downhill, -1
// toes uphill (the kneeling rider faces up the hill).
const ACROSS: Partial<Record<SlalomPose, number>> = { getUp: -1, celebrate: 1, dsq: 1 };

// Board outline in local (a, b): rounded nose at +a, squarer tail at -a.
const BOARD_A = [
  -0.85, -0.842, -0.825, -0.8, -0.765, -0.72, -0.6, -0.3, 0, 0.3, 0.56, 0.64, 0.7, 0.75, 0.79,
  0.82, 0.84, 0.85,
];
function boardHalf(a: number) {
  if (a > 0.6) {
    const u = (a - 0.6) / 0.25;
    return 0.125 * Math.sqrt(Math.max(0.03, 1 - u * u * 0.93));
  }
  if (a < -0.72) {
    const v = (-a - 0.72) / 0.13;
    return 0.125 * Math.sqrt(Math.max(0.12, 1 - v * v * 0.82));
  }
  const k = a / 0.66;
  return 0.125 - 0.013 * Math.max(0, 1 - k * k);
}
const BOARD_OUT: Pt[] = (() => {
  const p: Pt[] = [];
  for (let i = 0; i < BOARD_A.length; i += 1) p.push([BOARD_A[i], boardHalf(BOARD_A[i])]);
  for (let i = BOARD_A.length - 1; i >= 0; i -= 1) p.push([BOARD_A[i], -boardHalf(BOARD_A[i])]);
  return p;
})();
const BOARD_NOSE: Pt[] = (() => {
  const p: Pt[] = [[0.62, boardHalf(0.62)]];
  for (let i = 0; i < BOARD_A.length; i += 1) {
    if (BOARD_A[i] > 0.62) p.push([BOARD_A[i], boardHalf(BOARD_A[i])]);
  }
  for (let i = BOARD_A.length - 1; i >= 0; i -= 1) {
    if (BOARD_A[i] > 0.62) p.push([BOARD_A[i], -boardHalf(BOARD_A[i])]);
  }
  p.push([0.62, -boardHalf(0.62)]);
  return p;
})();

type Pose = {
  yaw: number;
  // Carve inclination: s = which edge (+1 toe, -1 heel), phi = angle.
  s: number;
  phi: number;
  twist: number;
  hipTwist: number;
  shoulderAxis: Vec3 | null;
  hipAxis: Vec3 | null;
  hip: Vec3;
  chestDir: Vec3;
  face: Vec3;
  hands: { F: Vec3; B: Vec3 };
  elbow: { F: Vec3; B: Vec3 };
  knee: { F: Vec3; B: Vec3 };
  board: { c: Vec3; ax: Vec3; nm: Vec3 } | null;
  kneeFix: Vec3 | null;
  snowHand: { arm: "F" | "B"; at: Vec3; k: number } | null;
  headDown: number;
  boardBias: number;
  contactBody: number;
};

// Pose targets in the local frame, before the carve inclination.
function buildPose(
  name: SlalomPose,
  lean: number,
  t: number,
  turn: number | undefined,
  skid: number | undefined,
  stance: number,
): Pose {
  const w = Math.sin(t * TAU);
  const w2 = Math.cos(t * TAU);
  const P: Pose = {
    yaw: 0,
    s: 0,
    phi: 0,
    twist: 0.95,
    hipTwist: 0.7,
    shoulderAxis: null,
    hipAxis: null,
    hip: [-0.05, 0.03, 0.72],
    chestDir: [0.4, 0.15, 0.9],
    face: [1, 0.3, 0],
    hands: { F: [0.45, -0.25, 0.8], B: [0.1, 0.35, 0.65] },
    elbow: { F: [0, -0.4, -0.9], B: [0, 0.4, -0.9] },
    knee: { F: [0.62, 0.78, 0.05], B: [0.55, 0.83, 0.05] },
    board: null,
    kneeFix: null,
    snowHand: null,
    headDown: 0,
    boardBias: -0.35,
    contactBody: 0,
  };
  switch (name) {
    case "ready": {
      const rock = w * 0.035;
      P.hip = [-0.2 + rock, 0.0, 0.72];
      P.chestDir = [0.7, 0.02, 0.72];
      P.twist = 1.25;
      P.hipTwist = 0.95;
      P.hands = { F: [0.6 + rock, -0.42, 0.8], B: [0.6 + rock, 0.42, 0.8] };
      P.elbow = { F: [-0.3, -0.8, 0.3], B: [-0.3, 0.8, 0.3] };
      P.face = [1, 0, 0.1];
      break;
    }
    case "tuck": {
      P.hip = [-0.08, 0.03, 0.56];
      P.chestDir = [0.8, 0.12, 0.5];
      P.twist = 1.18;
      P.hipTwist = 0.9;
      P.hands = { F: [0.68, -0.03, 0.6], B: [0.64, 0.1, 0.56] };
      P.elbow = { F: [0, -0.6, -0.7], B: [0, 0.6, -0.7] };
      P.face = [1, 0.05, 0.25];
      if (turn) {
        P.s = turn > 0 ? -stance : stance;
        P.phi = lean * 0.55;
      }
      break;
    }
    case "carveToe": {
      P.s = 1;
      P.phi = lean * 1.08;
      P.hip = [-0.03, 0.06, 0.64];
      P.chestDir = [0.42, -0.22 + 0.25 * (1 - lean), 0.88];
      P.twist = 0.92;
      P.hipTwist = 0.7;
      P.knee = { F: [0.45, 0.89, 0], B: [0.4, 0.92, 0] };
      P.hands = { F: [0.9, 0.08, 0.9], B: [0.22, 0.5, 0.52] };
      P.elbow = { F: [0, -0.3, -1], B: [-0.3, 0.6, -0.6] };
      P.face = [0.78, 0.55, -0.05];
      P.snowHand = { arm: "B", at: [0.02, 0.15 + 0.85 * Math.sin(P.phi), 0.03], k: smooth(0.3, 0.8, lean) };
      break;
    }
    case "carveHeel": {
      P.s = -1;
      P.phi = lean * 1.0;
      P.hip = [-0.1, -0.06, 0.6];
      P.chestDir = [0.3, 0.3, 0.9];
      P.twist = 0.85;
      P.hipTwist = 0.65;
      P.knee = { F: [0.6, 0.8, 0.1], B: [0.55, 0.83, 0.1] };
      P.hands = { F: [0.95, 0.2, 0.84], B: [-0.36, -0.34, 0.56] };
      P.elbow = { F: [0, 0.2, -1], B: [0.2, -0.6, -0.6] };
      P.face = [0.85, -0.35, 0];
      P.snowHand = {
        arm: "B",
        at: [-0.32, -(0.15 + 0.8 * Math.sin(P.phi)), 0.03],
        k: smooth(0.3, 0.8, lean),
      };
      break;
    }
    case "wobble": {
      P.yaw = skid ?? 0.62;
      P.s = -1;
      P.phi = 0.2;
      P.hip = [0.0, -0.05, 0.86];
      P.chestDir = [-0.12, -0.18, 0.98];
      P.twist = 0.75 + w * 0.15;
      P.hipTwist = 0.6;
      P.hands = {
        F: [0.64 + 0.1 * w2, -0.52, 1.36 + 0.2 * w],
        B: [-0.64 - 0.08 * w2, 0.42, 1.22 - 0.2 * w],
      };
      P.elbow = { F: [0.2, -0.3, -0.9], B: [-0.2, 0.3, -0.9] };
      P.face = [0.5, 0.55, 0.45];
      break;
    }
    case "fall": {
      P.board = { c: [0.08, -0.82, 0.5], ax: vnorm([1, 0, 0.12]), nm: vnorm([0, 0.8, -0.6]) };
      P.hip = [0.0, -0.2, 0.15];
      P.chestDir = [0.12, 1, 0.02];
      P.shoulderAxis = [1, -0.12, 0.25];
      P.hipAxis = [1, 0, 0.2];
      P.knee = { F: [0.3, 0.2, 1], B: [0.1, 0.2, 1] };
      P.hands = { F: [0.62, 0.38, 0.42 + 0.12 * w], B: [-0.5, 0.55, 0.04] };
      P.elbow = { F: [0, 0, 1], B: [-0.2, 0.3, 0.5] };
      P.face = [0.25, 0.35, 0.9];
      P.boardBias = 0.25;
      P.contactBody = 1;
      break;
    }
    case "getUp": {
      P.board = { c: [0, 0, 0], ax: [1, 0, 0], nm: vnorm([0, 0.4, 0.92]) };
      P.hip = [-0.06, 0.34, 0.38 + 0.05 * w];
      P.chestDir = [0.25, 0.85, 0.45];
      P.twist = 0.35;
      P.hipTwist = 0.3;
      P.knee = { F: [0.4, 0.5, 0.9], B: [0, 1, 0] };
      P.kneeFix = [-0.26, 0.5, 0.07];
      P.hands = { F: [0.4, 0.88, 0.03], B: [-0.15, 0.6, 0.4] };
      P.elbow = { F: [0, 0.3, 1], B: [-0.4, 0.4, -0.3] };
      P.face = [0.3, 0.9, 0.25];
      P.contactBody = 0.6;
      break;
    }
    case "celebrate": {
      const pump = 0.5 + 0.5 * w;
      P.hip = [0.0, 0.02, 0.92];
      P.chestDir = [0.04, 0.1, 1];
      P.twist = 0.42;
      P.hipTwist = 0.35;
      P.hands = { F: [0.4, 0.12, 1.95], B: [-0.4, 0.16, 1.62 + 0.3 * pump] };
      P.elbow = { F: [0.6, 0, -0.4], B: [-0.6, 0, -0.4] };
      P.face = [0.25, 0.75, 0.6];
      break;
    }
    case "dsq": {
      P.hip = [0.0, 0.0, 0.9];
      P.chestDir = [0.04, 0.3, 0.95];
      P.twist = 0.4;
      P.hipTwist = 0.35;
      P.hands = { F: [0.24, 0.18, 0.8], B: [-0.22, 0.22, 0.8] };
      P.elbow = { F: [0.3, -0.2, 0], B: [-0.3, -0.2, 0] };
      P.face = [0.05, 0.45, -0.89];
      P.headDown = 1;
      break;
    }
  }
  return P;
}

// Blends two poses (k = 0 gives a, 1 gives b), for the smooth tuck <-> carve
// change through each turn and the moves after the finish. Parts only one
// pose has (a fallen board, a knee on the snow) switch over at the halfway
// point.
function mixPose(a: Pose, b: Pose, k: number): Pose {
  if (k <= 0) return a;
  if (k >= 1) return b;
  const hand =
    a.snowHand && b.snowHand
      ? { arm: b.snowHand.arm, at: vmix(a.snowHand.at, b.snowHand.at, k), k: lerp(a.snowHand.k, b.snowHand.k, k) }
      : a.snowHand
        ? { ...a.snowHand, k: a.snowHand.k * (1 - k) }
        : b.snowHand
          ? { ...b.snowHand, k: b.snowHand.k * k }
          : null;
  const pick = k < 0.5 ? a : b;
  return {
    yaw: lerp(a.yaw, b.yaw, k),
    s: a.s && b.s ? pick.s : a.s || b.s,
    phi: lerp(a.phi, b.phi, k),
    twist: lerp(a.twist, b.twist, k),
    hipTwist: lerp(a.hipTwist, b.hipTwist, k),
    shoulderAxis: pick.shoulderAxis,
    hipAxis: pick.hipAxis,
    hip: vmix(a.hip, b.hip, k),
    chestDir: vmix(a.chestDir, b.chestDir, k),
    face: vmix(a.face, b.face, k),
    hands: { F: vmix(a.hands.F, b.hands.F, k), B: vmix(a.hands.B, b.hands.B, k) },
    elbow: { F: vmix(a.elbow.F, b.elbow.F, k), B: vmix(a.elbow.B, b.elbow.B, k) },
    knee: { F: vmix(a.knee.F, b.knee.F, k), B: vmix(a.knee.B, b.knee.B, k) },
    board: pick.board,
    kneeFix: pick.kneeFix,
    snowHand: hand,
    headDown: lerp(a.headDown, b.headDown, k),
    boardBias: lerp(a.boardBias, b.boardBias, k),
    contactBody: lerp(a.contactBody, b.contactBody, k),
  };
}

type Joints = {
  bc: Vec3;
  bax: Vec3;
  bnm: Vec3;
  bac: Vec3;
  face: Vec3;
  ankleF: Vec3;
  ankleB: Vec3;
  hip: Vec3;
  chest: Vec3;
  hipF: Vec3;
  hipB: Vec3;
  shF: Vec3;
  shB: Vec3;
  kneeF: Vec3;
  kneeB: Vec3;
  neck: Vec3;
  head: Vec3;
  elbowF: Vec3;
  handF: Vec3;
  elbowB: Vec3;
  handB: Vec3;
};

type BodyJoint =
  | "ankleF"
  | "ankleB"
  | "hip"
  | "chest"
  | "hipF"
  | "hipB"
  | "shF"
  | "shB"
  | "kneeF"
  | "kneeB"
  | "neck"
  | "head"
  | "elbowF"
  | "elbowB"
  | "handF"
  | "handB";

const BODY_JOINTS: readonly BodyJoint[] = [
  "ankleF",
  "ankleB",
  "hip",
  "chest",
  "hipF",
  "hipB",
  "shF",
  "shB",
  "kneeF",
  "kneeB",
  "neck",
  "head",
  "elbowF",
  "elbowB",
  "handF",
  "handB",
];

// Joint positions (local, after inclination) for a pose.
function solvePose(P: Pose): Joints {
  const bd = P.board ?? { c: [0, 0, 0] as Vec3, ax: [1, 0, 0] as Vec3, nm: [0, 0, 1] as Vec3 };
  const ac = vnorm(vcross(bd.nm, bd.ax));
  let bc = bd.c;
  let bax = bd.ax;
  let bnm = bd.nm;
  let bac = ac;
  let ankleF = vadd(vadd(bd.c, vmul(bd.ax, RD.footA)), vmul(bd.nm, RD.ankleZ));
  let ankleB = vadd(vadd(bd.c, vmul(bd.ax, -RD.footA)), vmul(bd.nm, RD.ankleZ));
  let hip: Vec3 = [P.hip[0], P.hip[1], P.hip[2]];
  const tu = vnorm(P.chestDir);
  let chest = vadd(hip, vmul(tu, RD.torso));
  let sa = P.shoulderAxis ? vnorm(P.shoulderAxis) : ([Math.cos(P.twist), -Math.sin(P.twist), 0] as Vec3);
  sa = vnorm(vsub(sa, vmul(tu, vdot(sa, tu))));
  let ha = P.hipAxis ? vnorm(P.hipAxis) : ([Math.cos(P.hipTwist), -Math.sin(P.hipTwist), 0] as Vec3);
  ha = vnorm(vsub(ha, vmul(tu, vdot(ha, tu))));
  let hipF = vadd(hip, vmul(ha, RD.hipHalf));
  let hipB = vadd(hip, vmul(ha, -RD.hipHalf));
  let shF = vadd(chest, vmul(sa, RD.shoulder));
  let shB = vadd(chest, vmul(sa, -RD.shoulder));
  let kneeF = ik3(hipF, ankleF, RD.thigh, RD.shin, P.knee.F).joint;
  let kneeB: Vec3 = P.kneeFix
    ? [P.kneeFix[0], P.kneeFix[1], P.kneeFix[2]]
    : ik3(hipB, ankleB, RD.thigh, RD.shin, P.knee.B).joint;
  let face = vnorm(P.face);
  let neck = vadd(chest, vmul(tu, RD.neck));
  let head = vadd(neck, vadd(vmul(tu, 0.11 - P.headDown * 0.05), vmul(face, 0.03 + P.headDown * 0.07)));
  let handF = P.hands.F;
  let handB = P.hands.B;
  let elF = P.elbow.F;
  let elB = P.elbow.B;
  if (P.phi) {
    // Incline about the edge in contact: b = s * half the board width.
    const c = Math.cos(P.phi);
    const sn = Math.sin(P.phi);
    const s = P.s;
    const pb = s * RD.boardHalfW;
    const rp = (q: Vec3): Vec3 => {
      const rb = q[1] - pb;
      const rz = q[2];
      return [q[0], pb + rb * c + rz * s * sn, -rb * s * sn + rz * c];
    };
    const rd = (q: Vec3): Vec3 => [q[0], q[1] * c + q[2] * s * sn, -q[1] * s * sn + q[2] * c];
    ankleF = rp(ankleF);
    ankleB = rp(ankleB);
    hip = rp(hip);
    chest = rp(chest);
    hipF = rp(hipF);
    hipB = rp(hipB);
    shF = rp(shF);
    shB = rp(shB);
    kneeF = rp(kneeF);
    kneeB = rp(kneeB);
    neck = rp(neck);
    head = rp(head);
    bc = rp(bc);
    bax = rd(bax);
    bnm = rd(bnm);
    bac = rd(bac);
    face = rd(face);
    handF = rp(handF);
    handB = rp(handB);
    elF = rd(elF);
    elB = rd(elB);
  }
  if (P.snowHand) {
    if (P.snowHand.arm === "B") handB = vmix(handB, P.snowHand.at, P.snowHand.k);
    else handF = vmix(handF, P.snowHand.at, P.snowHand.k);
  }
  const aF = ik3(shF, handF, RD.upperArm, RD.foreArm, elF);
  const aB = ik3(shB, handB, RD.upperArm, RD.foreArm, elB);
  const J: Joints = {
    bc,
    bax,
    bnm,
    bac,
    face,
    ankleF,
    ankleB,
    hip,
    chest,
    hipF,
    hipB,
    shF,
    shB,
    kneeF,
    kneeB,
    neck,
    head,
    elbowF: aF.joint,
    handF: aF.end,
    elbowB: aB.joint,
    handB: aB.end,
  };
  // keep everything on or above the snow
  for (const k of BODY_JOINTS) {
    const p = J[k];
    p[2] = Math.max(p[2], k === "handF" || k === "handB" ? 0.035 : 0.02);
  }
  return J;
}

// Which carve pose a turn needs: turn = +1 when the heading is increasing
// (a turn to the rider's left), -1 when decreasing.
export function getSlalomCarvePose(turn: number, stance?: "regular" | "goofy"): SlalomPose {
  const st = stance === "goofy" ? -1 : 1;
  return turn * st > 0 ? "carveHeel" : "carveToe";
}

export type SlalomRiderOptions = {
  side?: SlalomSide;
  pose?: SlalomPose;
  // Mixes a second pose in by `blend` (0..1).
  blendPose?: SlalomPose;
  blend?: number;
  // Default 0, except getUp, celebrate, and dsq, across the slope.
  heading?: number;
  // 0..1 carve inclination toward the inside of the turn (default 0.75 for
  // the carves, 0 otherwise); the inside hand reaches the snow from 0.3.
  lean?: number;
  stance?: "regular" | "goofy";
  // 0..1 loop phase: ready rocking, wobble arms, fall arm, getUp push,
  // celebrate arm pump.
  t?: number;
  // tuck only: lean the tuck a little into a turn of this sign.
  turn?: number;
  // wobble only: board yaw in radians (default 0.62).
  skid?: number;
  // Fades in from another look: `from` weighs `fromWeight` (0..1) against
  // the look above, for a smooth change of state.
  from?: SlalomPoseMix;
  fromWeight?: number;
  persp?: number;
  scale?: number;
  shadow?: boolean;
  outline?: boolean;
};

// A rider's look without a place: one pose, or two mixed.
export type SlalomPoseMix = {
  pose: SlalomPose;
  blendPose?: SlalomPose;
  blend?: number;
  lean?: number;
  t?: number;
  turn?: number;
  skid?: number;
};

export type SlalomBounds = { x: number; y: number; w: number; h: number };

export type SlalomRiderAnchors = {
  head: Pt;
  headTop: Pt;
  // Just above the rider, for a tag or a callout.
  callout: Pt;
  nose: Pt;
  tail: Pt;
  hands: [Pt, Pt];
  bounds: SlalomBounds;
};

type RiderItem = { d: number; draw: (outline: boolean) => void };

// One radial gradient of radius 1 per context, scaled for every soft rider
// shadow.
const softShadows = new WeakMap<CanvasRenderingContext2D, CanvasGradient>();
function softShadow(ctx: CanvasRenderingContext2D): CanvasGradient {
  let g = softShadows.get(ctx);
  if (!g) {
    g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, "rgba(52,78,122,0.30)");
    g.addColorStop(0.6, "rgba(52,78,122,0.12)");
    g.addColorStop(1, "rgba(52,78,122,0)");
    softShadows.set(ctx, g);
  }
  return g;
}

// A rider's pose solved and turned to its heading, in metres about the
// board's centre on the snow (x across, y down the slope, z up): the joints,
// the board's frame, and a point on the board by its own (a, b, z).
type RiderRig = {
  S: number;
  P: Pose;
  J: Joints;
  W: (p: Vec3) => Vec3;
  bst: number;
  bwk: number;
  bc: Vec3;
  bax: Vec3;
  bnm: Vec3;
  bac: Vec3;
  bpt: (a: number, b: number, z: number) => Vec3;
};

function rigRider(opts: SlalomRiderOptions): RiderRig {
  const S = opts.scale || 15;
  const pose: SlalomPose = opts.pose ?? "tuck";
  const stance = opts.stance === "goofy" ? -1 : 1;
  const across = ACROSS[pose];
  const heading = opts.heading ?? (across ? (across * stance * Math.PI) / 2 : 0);
  const carve = pose === "carveToe" || pose === "carveHeel";
  const lean = clamp(opts.lean ?? (carve ? 0.75 : 0), 0, 1);
  const t = opts.t || 0;
  let P = buildPose(pose, lean, t, opts.turn, opts.skid, stance);
  if (opts.blendPose && opts.blend && opts.blend > 0) {
    P = mixPose(P, buildPose(opts.blendPose, lean, t, opts.turn, opts.skid, stance), opts.blend);
  }
  const from = opts.from;
  const fw = clamp(opts.fromWeight || 0, 0, 1);
  if (from && fw > 0) {
    const fCarve = from.pose === "carveToe" || from.pose === "carveHeel";
    const fLean = clamp(from.lean ?? (fCarve ? 0.75 : 0), 0, 1);
    const ft = from.t || 0;
    let F = buildPose(from.pose, fLean, ft, from.turn, from.skid, stance);
    if (from.blendPose && from.blend && from.blend > 0) {
      F = mixPose(F, buildPose(from.blendPose, fLean, ft, from.turn, from.skid, stance), from.blend);
    }
    P = mixPose(F, P, 1 - fw);
  }
  const J = solvePose(P);
  const H = heading + P.yaw;
  const sH = Math.sin(H);
  const cH = Math.cos(H);
  const Tx = -cH * stance;
  const Ty = sH * stance;
  const W = (p: Vec3): Vec3 => [p[0] * sH + p[1] * Tx, p[0] * cH + p[1] * Ty, p[2]];
  const bst = boostFor(S);
  const bc = W(J.bc);
  const bax = W(J.bax);
  const bnm = W(J.bnm);
  const bac = W(J.bac);
  const bwk = 1 + (bst - 1) * 0.55;
  // bc + bax·a + bac·(b·bwk) + bnm·z, summed in that order, in one array
  const bpt = (a: number, b: number, z: number): Vec3 => {
    const bb = b * bwk;
    return [
      bc[0] + bax[0] * a + bac[0] * bb + bnm[0] * z,
      bc[1] + bax[1] * a + bac[1] * bb + bnm[1] * z,
      bc[2] + bax[2] * a + bac[2] * bb + bnm[2] * z,
    ];
  };
  return { S, P, J, W, bst, bwk, bc, bax, bnm, bac, bpt };
}

// How far below the board's centre on the snow (px, at opts.scale) the
// board's lowest painted point lies, its outline included: where its leading
// tip reaches down the slope on screen, as drawSlalomRider draws it.
export function getSlalomBoardLead(opts: SlalomRiderOptions = {}): number {
  const { S, bpt } = rigRider(opts);
  let low = -Infinity;
  for (const p of BOARD_OUT) {
    const q = bpt(p[0], p[1], 0);
    low = Math.max(low, (q[1] - q[2] * VZ) * S);
  }
  const edge = Math.max(0.7, S * 0.013);
  const ol = Math.max(0.85, S * 0.026);
  return low + (opts.outline === false ? edge : edge + ol * 2) / 2;
}

// Draws a rider whose board centre on the snow is at (x, y) px.
export function drawSlalomRider(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  opts: SlalomRiderOptions = {},
): SlalomRiderAnchors {
  const C = sideColors(opts.side);
  const { S, P, J, W, bst, bwk, bc, bax, bnm, bac, bpt } = rigRider(opts);
  const persp = opts.persp || 0;
  const scr = (q: Vec3): Pt => [x + (q[0] + q[2] * persp) * S, y + (q[1] - q[2] * VZ) * S];
  const gnd = (q: Vec3): Pt => [x + (q[0] + q[2] * SUN.x) * S, y + (q[1] + q[2] * SUN.y) * S];
  const dep = (q: Vec3) => q[1] + q[2] * DEPTH_Z;
  const ol = Math.max(0.85, S * 0.026);
  const pw = (m: number) => m * S * bst;
  const w = {} as Record<BodyJoint, Vec3>;
  for (const k of BODY_JOINTS) w[k] = W(J[k]);
  const face = W(J.face);
  const boardW = BOARD_OUT.map((p) => bpt(p[0], p[1], 0));
  const boardS = boardW.map(scr);
  const topVis = vdot(bnm, CAM) >= 0;
  const suit = { main: C.main, dark: C.dark };
  const suitFar = { main: C.farMain, dark: C.farDark };
  const helmetR = pw(RD.helmet) * (1 + (bst - 1) * 0.25);

  // ---- items to paint, back to front ----
  const items: RiderItem[] = [];
  const boots: Vec3[][] = [];
  for (const [fa, fr] of [
    [RD.footA, 0.95],
    [-RD.footA, 0.82],
  ]) {
    const tb = vnorm(vadd(vmul(bac, Math.cos(fr)), vmul(bax, Math.sin(fr))));
    const sbv = vnorm(vcross(bnm, tb));
    const c0 = bpt(fa, 0, 0.06);
    const pts: Vec3[] = [];
    for (let k = 0; k < 10; k += 1) {
      const an = (k / 10) * TAU;
      pts.push(vadd(c0, vadd(vmul(tb, Math.cos(an) * 0.16 + 0.03), vmul(sbv, Math.sin(an) * 0.068 * bwk))));
    }
    boots.push(pts);
  }
  items.push({
    d: dep(bc) + P.boardBias,
    draw(outline) {
      const edge = Math.max(0.7, S * 0.013);
      if (outline) {
        ctx.lineJoin = "round";
        pathPoly(ctx, boardS);
        ctx.lineWidth = edge + ol * 2;
        ctx.strokeStyle = OUTLINE;
        ctx.stroke();
        return;
      }
      fillPoly(ctx, boardS, topVis ? "#fbfcfe" : "#1d2434");
      if (topVis) {
        fillPoly(
          ctx,
          [bpt(-0.64, -0.026, 0.002), bpt(0.62, -0.026, 0.002), bpt(0.62, 0.026, 0.002), bpt(-0.64, 0.026, 0.002)].map(scr),
          C.main,
        );
        fillPoly(
          ctx,
          BOARD_NOSE.map((p) => scr(bpt(p[0], p[1], 0.002))),
          C.main,
        );
        if (S >= 30) {
          fillPoly(
            ctx,
            [bpt(-0.84, -0.06, 0.002), bpt(-0.74, -0.06, 0.002), bpt(-0.74, 0.06, 0.002), bpt(-0.84, 0.06, 0.002)].map(scr),
            C.dark,
          );
        }
      } else {
        fillPoly(
          ctx,
          [bpt(-0.7, -0.05, -0.002), bpt(0.6, -0.05, -0.002), bpt(0.6, 0.05, -0.002), bpt(-0.7, 0.05, -0.002)].map(scr),
          C.main,
        );
      }
      pathPoly(ctx, boardS);
      ctx.lineWidth = edge;
      ctx.strokeStyle = "#1f2636";
      ctx.lineJoin = "round";
      ctx.stroke();
      if (topVis) {
        for (const boot of boots) {
          fillPoly(ctx, boot.map(scr), colors.boot);
          if (S >= 24) {
            const mid = scr(vmix(boot[2], boot[7], 0.5));
            const m2 = scr(vmix(boot[3], boot[6], 0.5));
            strokeLine(ctx, [mid, m2], Math.max(1, S * 0.02), C.tint);
          }
        }
      }
    },
  });
  const legF = [w.hipF, w.kneeF, w.ankleF];
  const legB = [w.hipB, w.kneeB, w.ankleB];
  const dLF = (dep(w.hipF) + dep(w.kneeF) + dep(w.ankleF)) / 3;
  const dLB = (dep(w.hipB) + dep(w.kneeB) + dep(w.ankleB)) / 3;
  for (const [q, d, far] of [
    [legF, dLF, dLF < dLB],
    [legB, dLB, dLB <= dLF],
  ] as [Vec3[], number, boolean][]) {
    const sp = q.map(scr);
    items.push({
      d,
      draw(outline) {
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        if (outline) {
          strokeLine(ctx, sp, pw(RD.wThigh) + ol * 2, OUTLINE);
          return;
        }
        const cl = far ? suitFar : suit;
        rimStroke(ctx, [sp[1], sp[2]], pw(RD.wShin), cl.main, cl.dark);
        rimStroke(ctx, [sp[0], sp[1]], pw(RD.wThigh), cl.main, cl.dark);
      },
    });
  }
  const armF = [w.shF, w.elbowF, w.handF];
  const armB = [w.shB, w.elbowB, w.handB];
  const dAF = (dep(w.shF) + dep(w.elbowF) + dep(w.handF)) / 3;
  const dAB = (dep(w.shB) + dep(w.elbowB) + dep(w.handB)) / 3;
  for (const [q, d, far] of [
    [armF, dAF, dAF < dAB],
    [armB, dAB, dAB <= dAF],
  ] as [Vec3[], number, boolean][]) {
    const sp = q.map(scr);
    items.push({
      d: d + 0.02,
      draw(outline) {
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        const gr = pw(RD.glove);
        if (outline) {
          strokeLine(ctx, sp, pw(RD.wUpper) + ol * 2, OUTLINE);
          circle(ctx, sp[2][0], sp[2][1], gr + ol, OUTLINE);
          return;
        }
        const cl = far ? suitFar : suit;
        rimStroke(ctx, [sp[1], sp[2]], pw(RD.wFore), cl.main, cl.dark);
        rimStroke(ctx, [sp[0], sp[1]], pw(RD.wUpper), cl.main, cl.dark);
        circle(ctx, sp[2][0], sp[2][1], gr, colors.glove);
      },
    });
  }
  items.push({
    d: (dep(w.hip) + dep(w.chest)) / 2,
    draw(outline) {
      const h = scr(w.hip);
      const c = scr(w.chest);
      const hf = scr(w.hipF);
      const hb = scr(w.hipB);
      const sf = scr(w.shF);
      const sb = scr(w.shB);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      if (outline) {
        strokeLine(ctx, [hb, hf], pw(RD.wHip) + ol * 2, OUTLINE);
        strokeLine(ctx, [h, c], pw(RD.wTorso) + ol * 2, OUTLINE);
        strokeLine(ctx, [sb, sf], pw(RD.wShoulder) + ol * 2, OUTLINE);
        return;
      }
      rimStroke(ctx, [hb, hf], pw(RD.wHip), suit.main, suit.dark);
      rimStroke(ctx, [h, c], pw(RD.wTorso), suit.main, suit.dark);
      rimStroke(ctx, [sb, sf], pw(RD.wShoulder), suit.main, suit.dark);
      // race bib: front and back, always shown
      const bm = scr(vmix(w.hip, w.chest, 0.6));
      const ax = c[0] - h[0];
      const ay = c[1] - h[1];
      const al = Math.hypot(ax, ay);
      const ang = al > 0.5 ? Math.atan2(ay, ax) + Math.PI / 2 : 0;
      const bl = Math.min(pw(0.3), Math.max(pw(0.17), al * 0.62));
      const bw = pw(0.25);
      ctx.save();
      ctx.translate(bm[0], bm[1]);
      ctx.rotate(ang);
      ctx.beginPath();
      if (typeof ctx.roundRect === "function") {
        ctx.roundRect(-bw / 2, -bl / 2, bw, bl, Math.min(bw, bl) * 0.22);
      } else {
        ctx.rect(-bw / 2, -bl / 2, bw, bl);
      }
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      if (bw >= 3) {
        ctx.lineWidth = Math.max(0.6, bw * 0.06);
        ctx.strokeStyle = C.dark;
        ctx.stroke();
      }
      const fs = Math.min(bl, bw * 1.15) * 0.92;
      if (fs >= 6.5) {
        let ra = ang;
        while (ra > Math.PI) ra -= TAU;
        while (ra < -Math.PI) ra += TAU;
        if (ra > Math.PI / 2 || ra < -Math.PI / 2) ctx.rotate(Math.PI);
        ctx.font = font(800, fs, false);
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = C.main;
        ctx.fillText(C.letter, 0, fs * 0.04);
      } else if (bw >= 2.2) {
        ctx.fillStyle = C.main;
        ctx.fillRect(-bw * 0.16, -bl * 0.22, bw * 0.32, bl * 0.44);
      }
      ctx.restore();
    },
  });
  const hc = scr(w.head);
  items.push({
    d: dep(w.head) + 0.05,
    draw(outline) {
      const n0 = scr(w.chest);
      const n1 = scr(w.neck);
      ctx.lineCap = "round";
      if (outline) {
        strokeLine(ctx, [n0, n1], pw(0.12) + ol * 2, OUTLINE);
        circle(ctx, hc[0], hc[1], helmetR + ol, OUTLINE);
        return;
      }
      strokeLine(ctx, [n0, n1], pw(0.12), suit.dark);
      rimCircle(ctx, hc[0], hc[1], helmetR, C.main, C.dark);
      // goggles on the side the face points to (hidden when facing away)
      const fv = vdot(face, CAM);
      const fdx = face[0] + face[2] * persp;
      const fdy = face[1] - face[2] * VZ;
      const fl = Math.hypot(fdx, fdy);
      if (fv > -0.28 && helmetR > 1.6) {
        const ux = fl > 1e-3 ? fdx / fl : 0;
        const uy = fl > 1e-3 ? fdy / fl : 1;
        const off = helmetR * (0.18 + 0.42 * Math.min(1, fl));
        ctx.save();
        ctx.beginPath();
        ctx.arc(hc[0], hc[1], helmetR, 0, TAU);
        ctx.clip();
        ctx.translate(hc[0] + ux * off, hc[1] + uy * off);
        ctx.rotate(Math.atan2(uy, ux) + Math.PI / 2);
        const gw = helmetR * 1.05;
        const gh = helmetR * 0.42 * (0.55 + 0.45 * clamp(fv + 0.3, 0, 1));
        ctx.beginPath();
        ctx.ellipse(0, 0, gw, Math.max(0.6, gh), 0, 0, TAU);
        ctx.fillStyle = colors.lens;
        ctx.fill();
        if (helmetR > 4) {
          ctx.beginPath();
          ctx.ellipse(-gw * 0.3, -gh * 0.2, gw * 0.32, Math.max(0.4, gh * 0.32), -0.25, 0, TAU);
          ctx.fillStyle = colors.lensHi;
          ctx.fill();
        }
        ctx.restore();
      }
      if (helmetR > 4) {
        ctx.beginPath();
        ctx.arc(hc[0] - helmetR * 0.1, hc[1] - helmetR * 0.1, helmetR * 0.62, Math.PI * 1.08, Math.PI * 1.42);
        ctx.lineWidth = Math.max(1, helmetR * 0.16);
        ctx.strokeStyle = "rgba(255,255,255,0.75)";
        ctx.stroke();
      }
    },
  });
  items.sort((p, q) => p.d - q.d);

  ctx.save();
  // ---- shadows on the snow ----
  if (opts.shadow !== false) {
    const cb = P.contactBody;
    const cc = gnd(vmix(bc, [w.hip[0], w.hip[1], 0], cb * 0.6));
    const rr = S * (1.0 + cb * 0.2);
    ctx.save();
    ctx.translate(cc[0], cc[1]);
    ctx.rotate(Math.atan2(bax[1], bax[0]));
    ctx.scale(rr, rr * (0.36 + cb * 0.3));
    ctx.fillStyle = softShadow(ctx);
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, TAU);
    ctx.fill();
    ctx.restore();
    shadowBegin(ctx);
    fillPoly(ctx, boardW.map(gnd), colors.shadow);
    strokeLine(ctx, [w.hipF, w.kneeF, w.ankleF].map(gnd), pw(RD.wThigh), colors.shadow);
    strokeLine(ctx, [w.hipB, w.kneeB, w.ankleB].map(gnd), pw(RD.wThigh), colors.shadow);
    strokeLine(ctx, [w.hip, w.chest].map(gnd), pw(RD.wTorso), colors.shadow);
    strokeLine(ctx, [w.shB, w.shF].map(gnd), pw(RD.wShoulder), colors.shadow);
    strokeLine(ctx, [w.shF, w.elbowF, w.handF].map(gnd), pw(RD.wUpper), colors.shadow);
    strokeLine(ctx, [w.shB, w.elbowB, w.handB].map(gnd), pw(RD.wUpper), colors.shadow);
    const hg = gnd(w.head);
    circle(ctx, hg[0], hg[1], helmetR, colors.shadow);
    shadowEnd(ctx);
  }
  // ---- silhouette outline, then the figure ----
  if (opts.outline !== false) for (const item of items) item.draw(true);
  for (const item of items) item.draw(false);
  ctx.restore();

  // anchors for callouts and badges
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  const hands: [Pt, Pt] = [scr(w.handF), scr(w.handB)];
  const extra = [hc, hands[0], hands[1], scr(w.elbowF), scr(w.elbowB)];
  for (const p of boardS.concat(extra)) {
    x0 = Math.min(x0, p[0]);
    x1 = Math.max(x1, p[0]);
    y0 = Math.min(y0, p[1]);
    y1 = Math.max(y1, p[1]);
  }
  y0 = Math.min(y0, hc[1] - helmetR);
  return {
    head: hc,
    headTop: [hc[0], hc[1] - helmetR],
    callout: [hc[0], Math.min(y0, hc[1] - helmetR) - Math.max(4, S * 0.25)],
    nose: scr(bpt(0.85, 0, 0)),
    tail: scr(bpt(-0.85, 0, 0)),
    hands,
    bounds: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 },
  };
}

// =========================================================================
// Gates, carve trails, skid marks, spray
// =========================================================================

// A gate as a parallel snowboard course sets it (FIS parallel giant
// slalom): a short flexible turning pole (a stubby) on the rider's line, a
// tall rigid outer pole on the inside of the turn, and the gate flag between
// them, fastened at the bottom of the gate. The flag's base runs along the
// snow, its short side up the stubby in a sleeve, and its long side up the
// outer pole, which stands well above it: the flag is low at the stubby and
// high at the outer pole. The rider goes round the outside of the stubby,
// the flag on the inside of the turn, and a close pass knocks the stubby
// over toward the flag. In metres: the stubby (`turn`) and the outer pole
// (`outer`), the flag's width, its base above the snow, and where its sides
// end on the stubby (`sleeve`) and on the outer pole (`top`).
export const SLALOM_GATE_ART = {
  turn: 0.5,
  outer: 1.8,
  width: 1.15,
  base: 0.05,
  sleeve: 0.47,
  top: 1.1,
};
const GATE = SLALOM_GATE_ART;

// Is a gate on the right of its lane's centre line? (use as flip: the flag
// points toward the lane centre, the inside of the turn round the gate.)
export function getSlalomGateFlip(gateX: number, laneX: number): boolean {
  return gateX > laneX;
}

export type SlalomGateOptions = {
  side?: SlalomSide;
  // false = flag to screen right, true = to the left.
  flip?: boolean;
  // -1..1: the stubby flexes toward the flag, the flag's top edge going
  // slack (+), or springs back past upright (-), held short by the flag
  // pulled taut.
  hit?: number;
  persp?: number;
  scale?: number;
};

// Draws a gate whose turning pole (the stubby) stands at (x, y) px.
export function drawSlalomGate(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  opts: SlalomGateOptions = {},
) {
  const S = opts.scale || 15;
  const C = sideColors(opts.side);
  const dir = opts.flip ? -1 : 1;
  const flex = clamp(opts.hit || 0, -1, 1);
  // swinging back away from the flag, the stubby soon pulls it taut
  const hit = flex < 0 ? flex * 0.6 : flex;
  const persp = opts.persp || 0;
  const bst = boostFor(S);
  const HT = GATE.turn;
  const HO = GATE.outer;
  const PW = GATE.width;
  // A brushed stubby bends from its base toward the flag and a little
  // downhill (the rider's push), and back the other way as it springs back:
  // at full flex about 50 degrees, which a short pole shows plainly. With
  // the curve's control point at half height, the unbent stubby's bez(u)
  // stands u * HT up the pole.
  const beta = hit * 0.9;
  const sb = HT * Math.sin(beta);
  const tip: Vec3 = [dir * 0.95 * sb, 0.31 * sb, HT * Math.cos(beta)];
  const ctl: Vec3 = [tip[0] * 0.1, tip[1] * 0.1, HT * 0.5];
  const bez = (u: number): Vec3 => {
    const b = 2 * u * (1 - u);
    const c = u * u;
    return [b * ctl[0] + c * tip[0], b * ctl[1] + c * tip[1], b * ctl[2] + c * tip[2]];
  };
  const P3 = (q: Vec3): Pt => [x + (q[0] + q[2] * persp) * S, y + (q[1] - q[2] * VZ) * S];
  const G3 = (q: Vec3): Pt => [x + (q[0] + q[2] * SUN.x) * S, y + (q[1] + q[2] * SUN.y) * S];
  // The flag: down the outer pole from `top` (A) to its base (B), along the
  // snow to the stubby, and up the stubby's sleeve, bending with it, from
  // uB to uT.
  const uB = GATE.base / HT;
  const uT = GATE.sleeve / HT;
  const A: Vec3 = [dir * PW, 0, GATE.top];
  const B: Vec3 = [dir * PW, 0, GATE.base];
  const Ct = bez(uT);
  // The flag's free top edge goes slack (and droops) as the stubby bends
  // in. Its length at rest is to the sleeve's top on the unbent stubby, the
  // same point bez(uT) gives there, so a gate at rest is taut.
  const L0 = vlen(vsub(A, [0, 0, GATE.sleeve]));
  const Lc = vlen(vsub(A, Ct));
  const sag = Math.min(0.2, 0.55 * Math.sqrt(Math.max(0, (3 * Lc * (L0 - Lc)) / 8)));
  const Mmid = vmix(A, Ct, 0.5);
  const Mq: Vec3 = [Mmid[0], Mmid[1], Mmid[2] - 2 * sag];
  const sleeve = (proj: (q: Vec3) => Pt) => {
    const p: Pt[] = [];
    for (let i = 0; i <= 4; i += 1) p.push(proj(bez(lerp(uB, uT, i / 4))));
    return p;
  };
  const flagPath = (proj: (q: Vec3) => Pt) => {
    const a = proj(A);
    const b = proj(B);
    const m = proj(Mq);
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1]);
    for (const p of sleeve(proj)) ctx.lineTo(p[0], p[1]);
    ctx.quadraticCurveTo(m[0], m[1], a[0], a[1]);
    ctx.closePath();
  };
  const poleW = Math.max(1.2, 0.055 * S * bst);
  const curve = (proj: (q: Vec3) => Pt, n: number) => {
    const p: Pt[] = [];
    for (let i = 0; i <= n; i += 1) p.push(proj(bez(i / n)));
    return p;
  };
  const outerBase: Vec3 = [dir * PW, 0, 0];
  const outerTop: Vec3 = [dir * PW, 0, HO];

  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  // cast shadow
  shadowBegin(ctx);
  flagPath(G3);
  ctx.fill();
  strokeLine(ctx, curve(G3, 8), poleW, colors.shadow);
  strokeLine(ctx, [G3(outerBase), G3(outerTop)], poleW, colors.shadow);
  shadowEnd(ctx);
  // snow mounds at the pole bases
  const mound = (q: Vec3) => {
    const p = P3(q);
    const r = Math.max(1.4, 0.1 * S * bst);
    ctx.beginPath();
    ctx.ellipse(p[0] + r * 0.15, p[1] + r * 0.2, r * 1.15, r * 0.6, 0, 0, TAU);
    ctx.fillStyle = colors.snowShade;
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(p[0] - r * 0.1, p[1] - r * 0.05, r * 0.85, r * 0.42, 0, 0, TAU);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
  };
  mound([0, 0, 0]);
  mound(outerBase);
  // brushed-stubby motion arcs: where its tip swung from, for the push
  // (not the spring back)
  const t1 = P3(bez(1));
  if (hit > 0.05) {
    const base = P3([0, 0, 0]);
    const up0 = P3([0, 0, HT]);
    const a0 = Math.atan2(up0[1] - base[1], up0[0] - base[0]);
    const a1 = Math.atan2(t1[1] - base[1], t1[0] - base[0]);
    const r0 = Math.hypot(up0[0] - base[0], up0[1] - base[1]);
    const r1 = Math.hypot(t1[0] - base[0], t1[1] - base[1]);
    ctx.lineWidth = Math.max(0.8, S * 0.022);
    for (let k = 0; k < 3; k += 1) {
      const f = 1.12 - k * 0.16;
      ctx.strokeStyle = rgba("#1c2a44", (0.34 - k * 0.08) * (0.5 + 0.5 * hit));
      ctx.beginPath();
      for (let m = 0; m <= 12; m += 1) {
        const u = -0.05 + (0.75 * m) / 12;
        const aa = lerp(a0, a1, u);
        const rr = lerp(r0, r1, u) * f;
        const px = base[0] + Math.cos(aa) * rr;
        const py = base[1] + Math.sin(aa) * rr;
        if (m === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
  }
  // flag
  const pa = P3(A);
  const pb = P3(B);
  const pct = P3(Ct);
  const pcb = P3(bez(uB));
  const pcm = P3(bez((uB + uT) / 2));
  flagPath(P3);
  ctx.fillStyle = C.main;
  ctx.fill();
  // lighter fold along the outer pole for a flat two-tone flag
  ctx.save();
  flagPath(P3);
  ctx.clip();
  const pm = P3(vmix(B, A, 0.5));
  fillPoly(ctx, [pa, pb, [lerp(pm[0], pcm[0], 0.16), lerp(pm[1], pcm[1], 0.16)]], C.tint);
  if (sag > 0.02) {
    // a crease from the slack top edge down to the base, at the outer pole
    const pq = P3(Mq);
    const mid: Pt = [0.25 * pa[0] + 0.5 * pq[0] + 0.25 * pct[0], 0.25 * pa[1] + 0.5 * pq[1] + 0.25 * pct[1]];
    fillPoly(ctx, [mid, pb, [lerp(pb[0], pcb[0], 0.5), lerp(pb[1], pcb[1], 0.5)]], rgba(C.dark, 0.32));
  }
  ctx.restore();
  flagPath(P3);
  ctx.lineWidth = Math.max(0.7, S * 0.016);
  ctx.strokeStyle = C.dark;
  ctx.stroke();
  // white "BK" mark, painted in the flag's own plane (across the slope, and
  // up the outer pole), centred 60% of the way out to the outer pole, where
  // the flag is tall enough for it
  const cx = dir * PW * 0.6;
  const cz = (GATE.base + GATE.sleeve + 0.6 * (GATE.top - GATE.sleeve)) / 2;
  const org = P3([cx, 0, cz]);
  const vx = persp * S;
  const vy = -VZ * S;
  const textH = (0.3 * Math.hypot(vx, vy)) / S;
  if (sag < 0.05 && textH * S >= 4.5) {
    ctx.save();
    ctx.transform(1, 0, -vx / S, -vy / S, org[0], org[1]);
    ctx.font = font(800, 0.3 * S, true);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#ffffff";
    ctx.fillText("BK", 0, 0.02 * S);
    ctx.restore();
  } else if (sag < 0.05 && S >= 8) {
    ctx.fillStyle = "rgba(255,255,255,0.95)";
    ctx.fillRect(org[0] - S * 0.12, org[1] - S * 0.05, S * 0.24, Math.max(1, S * 0.08));
  }
  // outer pole (rigid) standing above the flag, white tip, then the stubby
  // (flexible) over the flag's sleeve
  strokeLine(ctx, [P3(outerBase), P3(outerTop)], poleW, C.dark);
  strokeLine(ctx, [P3([dir * PW, 0, HO * 0.93]), P3(outerTop)], poleW, "#ffffff");
  strokeLine(ctx, curve(P3, 8), poleW, C.dark);
  ctx.restore();
}

export type SlalomTrailOptions = {
  scale?: number;
  // metres
  width?: number;
  alpha?: number;
};

export type SlalomCarveTrailOptions = SlalomTrailOptions & {
  // Fade along the screen instead of point by point: clear at y = fadeFrom
  // px, full at y = fadeTo px, painted in one stroke per pass (cheaper, and
  // steady while points come and go at the ends of a live trail).
  fadeFrom?: number;
  fadeTo?: number;
  // With the fade above: per point, nonzero leaves out the segment that
  // ends at that point (a skid run drawn by drawSlalomSkid instead).
  gaps?: ArrayLike<number>;
};

// The carve fade: 0..1 along the trail (old end first) -> opacity, the
// smooth form of the 14 fading chunks of a still trail.
const TRAIL_STOPS = [0, 0.25, 0.5, 0.75, 1];
export function getSlalomTrailFade(t: number): number {
  return Math.pow(clamp(t + 1 / 14, 0, 1), 0.85);
}
const trailFade = getSlalomTrailFade;

// Thin carved groove with a bright lip. xy = [x0, y0, x1, y1, ...] px,
// oldest first, n points; the old end fades out.
export function drawSlalomCarveTrail(
  ctx: CanvasRenderingContext2D,
  xy: ArrayLike<number>,
  n: number,
  opts: SlalomCarveTrailOptions = {},
) {
  if (n < 2) return;
  const S = opts.scale || 15;
  const alpha = opts.alpha ?? 1;
  const w = Math.max(0.8, (opts.width || 0.06) * S);
  const last = n - 1;
  if (opts.fadeFrom !== undefined && opts.fadeTo !== undefined) {
    const y0 = opts.fadeFrom;
    const y1 = opts.fadeTo;
    const gaps = opts.gaps;
    ctx.save();
    ctx.lineCap = "butt";
    ctx.lineJoin = "round";
    for (let pass = 0; pass < 2; pass += 1) {
      const o = pass === 0 ? -Math.max(0.5, w * 0.45) : 0;
      const rgbText = pass === 0 ? "rgba(255,255,255," : "rgba(104,128,166,";
      const peak = (pass === 0 ? 0.95 : 0.62) * alpha;
      let paint: string | CanvasGradient;
      if (Math.abs(y1 - y0) < 1) {
        paint = rgbText + Math.min(1, peak).toFixed(3) + ")";
      } else {
        const g = ctx.createLinearGradient(0, y0 + o, 0, y1 + o);
        for (const t of TRAIL_STOPS) g.addColorStop(t, rgbText + Math.min(1, peak * trailFade(t)).toFixed(3) + ")");
        paint = g;
      }
      ctx.strokeStyle = paint;
      ctx.lineWidth = pass === 0 ? w * 1.5 : w;
      ctx.beginPath();
      let pen = false;
      for (let i = 1; i <= last; i += 1) {
        if (gaps && gaps[i]) {
          pen = false;
          continue;
        }
        if (!pen) {
          ctx.moveTo(xy[i * 2 - 2] + o, xy[i * 2 - 1] + o);
          pen = true;
        }
        ctx.lineTo(xy[i * 2] + o, xy[i * 2 + 1] + o);
      }
      ctx.stroke();
    }
    ctx.restore();
    return;
  }
  const chunks = Math.min(14, last);
  const base = ctx.globalAlpha;
  ctx.save();
  ctx.lineCap = "butt";
  ctx.lineJoin = "round";
  for (let pass = 0; pass < 2; pass += 1) {
    const o = pass === 0 ? -Math.max(0.5, w * 0.45) : 0;
    ctx.strokeStyle = pass === 0 ? "rgb(255,255,255)" : "rgb(104,128,166)";
    ctx.lineWidth = pass === 0 ? w * 1.5 : w;
    for (let c = 0; c < chunks; c += 1) {
      const i0 = Math.floor((c * last) / chunks);
      const i1 = Math.floor(((c + 1) * last) / chunks);
      const a = alpha * Math.pow((c + 1) / chunks, 0.85);
      ctx.globalAlpha = base * Math.min(1, (pass === 0 ? 0.95 : 0.62) * a);
      ctx.beginPath();
      ctx.moveTo(xy[i0 * 2] + o, xy[i0 * 2 + 1] + o);
      for (let i = i0 + 1; i <= i1; i += 1) ctx.lineTo(xy[i * 2] + o, xy[i * 2 + 1] + o);
      ctx.stroke();
    }
  }
  ctx.restore();
}

export type SlalomSkidOptions = SlalomTrailOptions & {
  seed?: number;
  // false keeps only the thin scrape streaks (a side-slip stop).
  band?: boolean;
  streaks?: number;
  // the little pile of snow pushed up ahead of the newest point
  berm?: boolean;
};

// Scrape marks left by a skidding board or a sliding body, newest end (the
// last point) strongest. xy as for drawSlalomCarveTrail.
export function drawSlalomSkid(
  ctx: CanvasRenderingContext2D,
  xy: ArrayLike<number>,
  n: number,
  opts: SlalomSkidOptions = {},
) {
  if (n < 2) return;
  const S = opts.scale || 15;
  const alpha = opts.alpha ?? 1;
  const wd = (opts.width || 0.9) * S;
  const last = n - 1;
  const R = rng((opts.seed || 3) * 31 + 5);
  const chunks = Math.min(10, last);
  const base = ctx.globalAlpha;
  const band = opts.band !== false;
  ctx.save();
  ctx.lineJoin = "round";
  if (band) {
    ctx.strokeStyle = "rgb(178,195,220)";
    ctx.lineWidth = wd;
    for (let c = 0; c < chunks; c += 1) {
      const i0 = Math.floor((c * last) / chunks);
      const i1 = Math.floor(((c + 1) * last) / chunks);
      const a = alpha * Math.pow((c + 1) / chunks, 1.3);
      ctx.lineCap = c === chunks - 1 ? "round" : "butt";
      ctx.globalAlpha = base * Math.min(1, 0.2 * a);
      ctx.beginPath();
      ctx.moveTo(xy[i0 * 2], xy[i0 * 2 + 1]);
      for (let i = i0 + 1; i <= i1; i += 1) ctx.lineTo(xy[i * 2], xy[i * 2 + 1]);
      ctx.stroke();
    }
  }
  // scrape streaks along the path, fading out toward the oldest end
  const ns = opts.streaks || (band ? 4 : 7);
  ctx.lineCap = "round";
  ctx.lineWidth = Math.max(0.6, S * 0.025);
  ctx.strokeStyle = "rgb(132,152,184)";
  for (let s = 0; s < ns; s += 1) {
    const off = ((s + 0.5) / ns - 0.5 + (R() - 0.5) * 0.12) * wd * 0.9;
    const j0 = Math.floor(last * (0.15 + R() * 0.4));
    const sa = (band ? 0.16 : 0.3) * alpha * (0.6 + 0.4 * R());
    for (let c2 = 0; c2 < 3; c2 += 1) {
      const k0 = j0 + Math.floor(((last - j0) * c2) / 3);
      const k1 = j0 + Math.floor(((last - j0) * (c2 + 1)) / 3);
      if (k1 <= k0) continue;
      ctx.beginPath();
      for (let j = k0; j <= k1; j += 1) {
        const qi = Math.min(last, j + 1) * 2;
        const ri = Math.max(0, j - 1) * 2;
        const dx = xy[qi] - xy[ri];
        const dy = xy[qi + 1] - xy[ri + 1];
        const l = Math.hypot(dx, dy) || 1;
        const px = xy[j * 2] + (-dy / l) * off;
        const py = xy[j * 2 + 1] + (dx / l) * off;
        if (j === k0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.globalAlpha = base * Math.min(1, (sa * (c2 + 1)) / 3);
      ctx.stroke();
    }
  }
  if (opts.berm) {
    const pNx = xy[last * 2];
    const pNy = xy[last * 2 + 1];
    const mi = Math.max(0, last - 2) * 2;
    const bdx = pNx - xy[mi];
    const bdy = pNy - xy[mi + 1];
    const bl = Math.hypot(bdx, bdy) || 1;
    ctx.globalAlpha = base;
    ctx.translate(pNx + (bdx / bl) * wd * 0.2, pNy + (bdy / bl) * wd * 0.2);
    ctx.rotate(Math.atan2(bdy, bdx));
    ctx.beginPath();
    ctx.ellipse(wd * 0.03, wd * 0.02, wd * 0.13, wd * 0.56, 0, 0, TAU);
    ctx.fillStyle = rgba(colors.snowShade, Math.min(1, 0.9 * alpha));
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(-wd * 0.02, -wd * 0.01, wd * 0.09, wd * 0.5, 0, 0, TAU);
    ctx.fillStyle = "rgba(255,255,255," + Math.min(1, 0.95 * alpha).toFixed(3) + ")";
    ctx.fill();
  }
  ctx.restore();
}

export type SlalomSprayOptions = {
  scale?: number;
  // Canvas radians the snow flies toward: 0 = screen right, PI/2 = down.
  angle?: number;
  // 0..1
  amount?: number;
  spread?: number;
  // A vertical burst, for a fall.
  up?: boolean;
  seed?: number;
  // Seconds. When set the snow streams out of the burst over time, the same
  // look at every moment but alive; when left out the burst is a still.
  flow?: number;
  // 0..1 over the whole burst, for snow dying away; default 1.
  opacity?: number;
};

// Scratch space for spray particles (no allocation per frame).
const SPRAY_MAX = 48;
const sprayGx = new Float64Array(SPRAY_MAX);
const sprayGy = new Float64Array(SPRAY_MAX);
const sprayZ = new Float64Array(SPRAY_MAX);
const sprayR = new Float64Array(SPRAY_MAX);
const sprayOrder = new Int32Array(SPRAY_MAX);

function frac(v: number) {
  return v - Math.floor(v);
}

// Snow spray burst from (x, y) px.
export function drawSlalomSpray(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  opts: SlalomSprayOptions = {},
) {
  const opacity = clamp(opts.opacity ?? 1, 0, 1);
  if (!(opacity > 0)) return;
  const S = opts.scale || 15;
  const amount = clamp(opts.amount ?? 0.6, 0, 1);
  const ang = opts.angle || 0;
  const up = !!opts.up;
  const seed = opts.seed || 1;
  const flow = opts.flow;
  const flowing = flow !== undefined;
  const R = rng(seed * 7919 + 13);
  // Flowing snow gets its own streams for speeds and crystals, so a change
  // in the amount never reshuffles the particles already in the air.
  const Rv = rng(seed * 104729 + 71);
  const spread = opts.spread ?? (up ? 2.7 : 0.9);
  const L = up ? 0.55 + 1.0 * amount : 0.55 + 1.8 * amount;
  const nf = (up ? 16 : 9) + 26 * amount;
  const n = flowing ? Math.min(SPRAY_MAX, Math.ceil((up ? 16 : 9) + 26)) : Math.round(nf);
  const ca = Math.cos(ang);
  const sa = Math.sin(ang);
  let count = 0;
  for (let i = 0; i < n; i += 1) {
    let u: number;
    let vis = 1;
    if (flowing) {
      const speed = 2.1 + Rv() * 1.4;
      u = Math.pow(frac(R() + flow * speed), 0.8);
      // fade in at the board, out at the far end, and by the amount
      vis = clamp(nf - i, 0, 1) * smooth(0, 0.12, u) * (1 - smooth(0.82, 1, u));
    } else {
      u = Math.pow(R(), 0.8);
    }
    const dist = 0.12 + u * L;
    const a = (R() - 0.5) * spread * (1 - 0.3 * u);
    const dx = Math.cos(a) * dist;
    const dy = Math.sin(a) * dist;
    const z = up
      ? (0.25 + R() * 1.25) * (0.45 + amount * 0.7) * (1 - u * 0.35)
      : (0.08 + R() * 0.5) * (0.4 + amount) * Math.sin(Math.PI * Math.min(1, 0.15 + u * 0.95));
    const r = (0.06 + R() * 0.11) * (0.6 + amount * 0.75) * (1 - u * 0.5) * (up ? 1.25 : 1) * vis;
    if (r <= 0.004) continue;
    sprayGx[count] = dx * ca - dy * sa;
    sprayGy[count] = dx * sa + dy * ca;
    sprayZ[count] = z;
    sprayR[count] = r;
    sprayOrder[count] = count;
    count += 1;
  }
  // back to front (insertion sort: a few dozen particles)
  for (let i = 1; i < count; i += 1) {
    const k = sprayOrder[i];
    const dk = sprayGy[k] + sprayZ[k] * DEPTH_Z;
    let j = i - 1;
    while (j >= 0 && sprayGy[sprayOrder[j]] + sprayZ[sprayOrder[j]] * DEPTH_Z > dk) {
      sprayOrder[j + 1] = sprayOrder[j];
      j -= 1;
    }
    sprayOrder[j + 1] = k;
  }
  ctx.save();
  ctx.globalAlpha *= opacity;
  shadowBegin(ctx);
  for (let i = 0; i < count; i += 1) {
    const p = sprayOrder[i];
    circle(
      ctx,
      x + (sprayGx[p] + sprayZ[p] * SUN.x) * S,
      y + (sprayGy[p] + sprayZ[p] * SUN.y) * S,
      sprayR[p] * S * 0.85,
      colors.shadow,
    );
  }
  shadowEnd(ctx);
  // speed streaks
  ctx.lineCap = "round";
  ctx.strokeStyle = "rgba(150,176,214," + (0.35 * amount).toFixed(3) + ")";
  ctx.lineWidth = Math.max(0.7, S * 0.025);
  for (let k = 0; k < 3; k += 1) {
    const a2 = ang + (k - 1) * spread * 0.28;
    const d0 = 0.25 * L;
    const d1 = (0.75 + 0.2 * k) * L;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a2) * d0 * S, y + Math.sin(a2) * d0 * S - (up ? 0.3 * S : 0));
    ctx.lineTo(x + Math.cos(a2) * d1 * S, y + Math.sin(a2) * d1 * S - (up ? 0.6 * S : 0.1 * S));
    ctx.stroke();
  }
  for (let i = 0; i < count; i += 1) {
    const q = sprayOrder[i];
    const cx = x + sprayGx[q] * S;
    const cy = y + (sprayGy[q] - sprayZ[q] * VZ) * S;
    const rr = Math.max(0.7, sprayR[q] * S);
    circle(ctx, cx + rr * 0.08, cy + rr * 0.1, rr, "#c3d4ea");
    circle(ctx, cx - rr * 0.12, cy - rr * 0.14, rr * 0.8, "#ffffff");
  }
  // fine crystals at the tip
  const Rc = flowing ? rng(seed * 6007 + 29) : R;
  const crystals = flowing ? 16 : 6 + 10 * amount;
  const cr = Math.max(0.5, S * 0.025);
  for (let m = 0; m < crystals; m += 1) {
    let u2 = 0.6 + Rc() * 0.55;
    let vis = 1;
    if (flowing) {
      vis = clamp(6 + 10 * amount - m, 0, 1);
      u2 = 0.6 + frac(u2 + flow * (1.3 + (m % 5) * 0.17)) * 0.55;
      if (vis <= 0) {
        Rc();
        Rc();
        continue;
      }
    }
    const a3 = ang + (Rc() - 0.5) * spread * 1.1;
    const d = u2 * L;
    const zz = up ? Rc() * 1.4 * amount : Rc() * 0.3;
    circle(ctx, x + Math.cos(a3) * d * S, y + (Math.sin(a3) * d - zz * VZ) * S, cr * vis, "#b9cbe3");
  }
  ctx.restore();
}

// =========================================================================
// Props: pine tree, B-net fence, split marker, spectator, gate judge
// =========================================================================

export type SlalomTreeOptions = {
  scale?: number;
  // metres
  h?: number;
  // 0..1
  snow?: number;
  seed?: number;
  persp?: number;
};

// Pine seen from the high camera: stacked jagged crowns rising up-screen.
export function drawSlalomTree(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  opts: SlalomTreeOptions = {},
) {
  const S = opts.scale || 15;
  const h = opts.h || 8;
  const persp = opts.persp || 0;
  const snow = opts.snow ?? 0.7;
  const R = rng((opts.seed || 1) * 104729 + 7);
  const P = (X: number, Y: number, Z: number): Pt => [x + (X + Z * persp) * S, y + (Y - Z * VZ) * S];
  const tiers = 5;
  ctx.save();
  // shadow: the base disc plus a wedge toward the sun-cast apex
  shadowBegin(ctx);
  const rb = 0.26 * h;
  const tipx = x + h * 0.85 * SUN.x * S;
  const tipy = y + h * 0.85 * SUN.y * S;
  const ang = Math.atan2(tipy - y, tipx - x);
  ctx.beginPath();
  ctx.arc(x, y, rb * S * 0.8, ang + Math.PI / 2, ang - Math.PI / 2);
  ctx.lineTo(tipx, tipy);
  ctx.closePath();
  ctx.fill();
  shadowEnd(ctx);
  // trunk stub
  strokeLine(ctx, [P(0, 0, 0), P(0, 0, 0.16 * h)], Math.max(1.2, 0.05 * h * S), colors.pine.trunk);
  const star = (cx: number, cy: number, r: number, n: number, jag: number, rot: number, fill: string) => {
    ctx.beginPath();
    for (let i = 0; i < n * 2; i += 1) {
      const a = rot + (i / (n * 2)) * TAU;
      const rr = i % 2 ? r * (1 - jag) : r;
      const px = cx + Math.cos(a) * rr;
      const py = cy + Math.sin(a) * rr * 0.92;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  };
  for (let k = 0; k < tiers; k += 1) {
    const f = k / (tiers - 1);
    const z = h * (0.14 + 0.62 * f);
    const r = h * (0.27 - 0.2 * f) * S;
    const c = P(0, 0, z);
    const n = 9 - Math.floor(k / 2);
    const rot = R() * TAU;
    star(c[0] + r * 0.06, c[1] + r * 0.08, r, n, 0.2, rot, colors.pine.dark);
    star(c[0] - r * 0.1, c[1] - r * 0.12, r * 0.8, n, 0.22, rot + 0.2, colors.pine.mid);
    star(c[0] - r * 0.22, c[1] - r * 0.26, r * 0.48, n, 0.25, rot + 0.4, colors.pine.light);
    if (snow > 0) star(c[0] - r * 0.18, c[1] - r * 0.3, r * (0.2 + 0.32 * snow), n, 0.32, rot + 0.1, colors.pine.snow);
  }
  const top = P(0, 0, h * 0.95);
  circle(ctx, top[0], top[1], Math.max(0.8, h * 0.035 * S), snow > 0 ? colors.pine.snow : colors.pine.light);
  ctx.restore();
}

export type SlalomFenceOptions = {
  scale?: number;
  // metres
  height?: number;
  // screen metres per metre of height, [dx, dy] (default straight up)
  lean?: Pt;
  // World metres at A along the fence, so panels, posts, and net stay put
  // while the view scrolls.
  phase?: number;
  // metres per banner panel
  panel?: number;
};

// B-net safety fence along a base line A -> B (pixels on the snow).
export function drawSlalomFence(
  ctx: CanvasRenderingContext2D,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  opts: SlalomFenceOptions = {},
) {
  const S = opts.scale || 15;
  const H = opts.height || 2.3;
  const lean = opts.lean ?? [0, -VZ];
  const vx = lean[0] * S;
  const vy = lean[1] * S;
  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.hypot(dx, dy);
  if (len < 1) return;
  const ux = dx / len;
  const uy = dy / len;
  const Lm = len / S;
  const phase = opts.phase || 0;
  const seg = opts.panel || 3.6;
  const F = (u: number, z: number): Pt => [ax + ux * u * S + vx * z, ay + uy * u * S + vy * z];
  const G = (u: number, z: number): Pt => [ax + ux * u * S + z * SUN.x * S, ay + uy * u * S + z * SUN.y * S];
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  shadowBegin(ctx);
  fillPoly(ctx, [G(0, 0), G(Lm, 0), G(Lm, H * 0.85), G(0, H * 0.85)], colors.shadow);
  shadowEnd(ctx);
  // net above the banners
  const z0 = 1.08;
  const z1 = H;
  const net = [F(0, z0), F(Lm, z0), F(Lm, z1), F(0, z1)];
  fillPoly(ctx, net, "rgba(214,226,242,0.55)");
  const mesh = 0.3;
  const upLen = Math.hypot(vx, vy);
  if (mesh * Math.min(S, upLen) >= 2.4) {
    ctx.save();
    pathPoly(ctx, net);
    ctx.clip();
    ctx.beginPath();
    const span = z1 - z0;
    // diagonal strands at fixed world positions
    for (let m = Math.floor((phase - span) / mesh) - 1; m * mesh - phase < Lm + span; m += 1) {
      const u0 = m * mesh - phase;
      const p0 = F(u0, z0);
      const p1 = F(u0 + span, z1);
      const q0 = F(u0 + span, z0);
      const q1 = F(u0, z1);
      ctx.moveTo(p0[0], p0[1]);
      ctx.lineTo(p1[0], p1[1]);
      ctx.moveTo(q0[0], q0[1]);
      ctx.lineTo(q1[0], q1[1]);
    }
    ctx.strokeStyle = "rgba(11,59,115,0.16)";
    ctx.lineWidth = Math.max(0.5, S * 0.012);
    ctx.stroke();
    ctx.restore();
  }
  // banner panels with BK GAMES prints
  const upNx = vx / (upLen || 1);
  const upNy = vy / (upLen || 1);
  let rx = ux;
  let ry = uy;
  if (rx * upNy - ry * upNx > 0) {
    rx = -rx;
    ry = -ry;
  }
  const k0 = Math.floor(phase / seg) - 1;
  const k1 = Math.ceil((phase + Lm) / seg) + 1;
  for (let k = k0; k <= k1; k += 1) {
    const ua = k * seg - phase + 0.08;
    const ub = (k + 1) * seg - phase - 0.08;
    if (ub < 0 || ua > Lm) continue;
    const ca = Math.max(0, ua);
    const cb = Math.min(Lm, ub);
    const pal = ((k % 3) + 3) % 3;
    const bg = pal === 1 ? colors.bkRed : colors.navy;
    const quad = [F(ca, 0.1), F(cb, 0.1), F(cb, 1.02), F(ca, 1.02)];
    fillPoly(ctx, quad, bg);
    fillPoly(ctx, [F(ca, 0.9), F(cb, 0.9), F(cb, 1.02), F(ca, 1.02)], pal === 1 ? "#f7efe2" : colors.bkRed);
    let fsPx = 0.5 * upLen;
    if (fsPx >= 5) {
      const mid = F((ua + ub) / 2, 0.5);
      ctx.save();
      pathPoly(ctx, quad);
      ctx.clip();
      ctx.translate(mid[0], mid[1]);
      ctx.transform(rx, ry, -upNx, -upNy, 0, 0);
      ctx.font = font(800, fsPx, true);
      const tw = ctx.measureText("BK GAMES").width;
      const maxW = (ub - ua) * S * 0.82;
      if (tw > maxW) {
        fsPx *= maxW / tw;
        ctx.font = font(800, fsPx, true);
      }
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#ffffff";
      ctx.fillText("BK GAMES", 0, fsPx * 0.05);
      ctx.restore();
    }
  }
  // posts and top rope
  const pw = Math.max(1, 0.06 * S);
  for (let j = Math.ceil(phase / seg); j * seg <= phase + Lm; j += 1) {
    const up = j * seg - phase;
    strokeLine(ctx, [F(up, 0), F(up, H + 0.08)], pw, colors.post);
  }
  strokeLine(ctx, [F(0, H), F(Lm, H)], Math.max(0.8, 0.035 * S), colors.post);
  strokeLine(ctx, [F(0, 0.06), F(Lm, 0.06)], Math.max(0.8, 0.03 * S), "rgba(44,52,71,0.55)");
  ctx.restore();
}

export type SlalomSplitMarkerOptions = {
  scale?: number;
  // 1..3
  n?: number;
  label?: string;
  // true = sign centred on the post, false = beside it
  center?: boolean;
  flip?: boolean;
  // metres of dotted timing line (+ = right)
  line?: number;
  persp?: number;
};

// Split timing post (SPLIT 1/2/3) with a sign.
export function drawSlalomSplitMarker(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  opts: SlalomSplitMarkerOptions = {},
) {
  const S = opts.scale || 15;
  const n = opts.n || 1;
  const dir = opts.flip ? -1 : 1;
  const persp = opts.persp || 0;
  const label = opts.label || "SPLIT " + n;
  const H = 2.05;
  const bw = 1.25;
  const bh = 0.62;
  const P = (X: number, Y: number, Z: number): Pt => [x + (X + Z * persp) * S, y + (Y - Z * VZ) * S];
  const G = (X: number, Y: number, Z: number): Pt => [x + (X + Z * SUN.x) * S, y + (Y + Z * SUN.y) * S];
  const bx0 = opts.center ? -bw / 2 : dir > 0 ? -0.08 : -bw + 0.08;
  const bx1 = bx0 + bw;
  ctx.save();
  ctx.lineCap = "round";
  if (opts.line) {
    ctx.setLineDash([Math.max(2, S * 0.35), Math.max(2, S * 0.3)]);
    strokeLine(ctx, [P(0, 0, 0), P(opts.line, 0, 0)], Math.max(1, S * 0.07), "rgba(11,59,115,0.28)");
    ctx.setLineDash([]);
  }
  shadowBegin(ctx);
  strokeLine(ctx, [G(0, 0, 0), G(0, 0, H)], Math.max(1.2, 0.07 * S), colors.shadow);
  fillPoly(ctx, [G(bx0, 0, H - bh), G(bx1, 0, H - bh), G(bx1, 0, H), G(bx0, 0, H)], colors.shadow);
  shadowEnd(ctx);
  strokeLine(ctx, [P(0, 0, 0), P(0, 0, H)], Math.max(1.2, 0.07 * S), colors.post);
  // photocell eye
  const e = P(0, 0, 0.8);
  const es = Math.max(1.5, 0.11 * S);
  ctx.fillStyle = "#10151f";
  ctx.fillRect(e[0] - es, e[1] - es * 0.8, es * 2, es * 1.6);
  circle(ctx, e[0] + dir * es * 0.35, e[1], Math.max(0.6, es * 0.38), "#ff4b3e");
  // sign board facing the camera
  const q = [P(bx0, 0, H - bh), P(bx1, 0, H - bh), P(bx1, 0, H), P(bx0, 0, H)];
  fillPoly(ctx, q, colors.navy);
  pathPoly(ctx, q);
  ctx.lineWidth = Math.max(0.8, S * 0.03);
  ctx.strokeStyle = "#ffffff";
  ctx.stroke();
  fillPoly(ctx, [P(bx0, 0, H - bh), P(bx1, 0, H - bh), P(bx1, 0, H - bh + 0.1), P(bx0, 0, H - bh + 0.1)], colors.bkRed);
  const tl = P(bx0, 0, H);
  const br = P(bx1, 0, H - bh + 0.1);
  const fh = (br[1] - tl[1]) * 0.78;
  if (fh >= 4) {
    fitFont(ctx, label, (br[0] - tl[0]) * 0.84, fh, 800, true);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#ffffff";
    ctx.fillText(label, (tl[0] + br[0]) / 2, (tl[1] + br[1]) / 2 + fh * 0.04);
  }
  ctx.restore();
}

// Split photocell on a short post inside the fence; dir = the side it faces.
export function drawSlalomTimingPost(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  S: number,
  dir: number,
  persp: number,
) {
  const H = 1.05;
  const w = Math.max(1.1, 0.07 * S);
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineWidth = w;
  ctx.globalCompositeOperation = "darken";
  ctx.strokeStyle = colors.shadow;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + H * SUN.x * S, y + H * SUN.y * S);
  ctx.stroke();
  ctx.globalCompositeOperation = "source-over";
  ctx.strokeStyle = colors.post;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + H * persp * S, y - H * VZ * S);
  ctx.stroke();
  const ex = x + 0.72 * persp * S;
  const ey = y - 0.72 * VZ * S;
  const es = Math.max(1.6, 0.13 * S);
  ctx.fillStyle = "#10151f";
  ctx.fillRect(ex - es, ey - es * 0.75, es * 2, es * 1.5);
  circle(ctx, ex + dir * es * 0.55, ey, Math.max(0.6, es * 0.36), "#ff4b3e");
  circle(ctx, x + H * persp * S, y - H * VZ * S, Math.max(1, 0.06 * S), colors.gold);
  ctx.restore();
}

export type SlalomPersonOptions = {
  scale?: number;
  persp?: number;
  seed?: number;
  coat?: string;
  hat?: string;
  pants?: string;
  vest?: string;
  glove?: string;
  arms?: "down" | "cheer" | "wave" | "up" | "clap";
  t?: number;
};

type PersonPart =
  | { line: true; pts: Pt[]; w: number; col: string }
  | { line: false; at: Pt; r: number; col: string };

type PersonResult = { head: Pt; P: (X: number, Z: number) => Pt };

// Generic person standing on the snow (spectators, officials), with the
// same dark silhouette outline as the riders.
function drawPerson(ctx: CanvasRenderingContext2D, x: number, y: number, o: SlalomPersonOptions): PersonResult {
  const S = o.scale || 15;
  // people are short: cap the edge-of-view lean so nobody looks fallen
  const persp = clamp(o.persp || 0, -0.14, 0.14);
  const R = rng((o.seed || 1) * 977 + 3);
  const coat = o.coat || colors.crowd[Math.floor(R() * colors.crowd.length)];
  const hat = o.hat || colors.crowd[Math.floor(R() * colors.crowd.length)];
  const pants = o.pants || (R() > 0.5 ? "#1f2433" : "#3a4256");
  const skin = ["#f1c9a8", "#e0b08a", "#c98e66", "#f5d6bd"][Math.floor(R() * 4)];
  const bst = boostFor(S);
  const P = (X: number, Z: number): Pt => [x + (X + Z * persp) * S, y - Z * VZ * S];
  const G = (X: number, Z: number): Pt => [x + (X + Z * SUN.x) * S, y + Z * SUN.y * S];
  const t = o.t || 0;
  const arms = o.arms || "down";
  const wave = Math.sin(t * TAU);
  const lw = (m: number) => Math.max(0.8, m * S * bst);
  const ol = S >= 9 ? Math.max(0.9, Math.min(2.2, S * 0.04)) : 0;
  const hand = (sd: number): Pt => {
    if (arms === "up" || (arms === "wave" && sd > 0) || arms === "cheer") {
      return [sd * (0.34 + 0.06 * wave), 1.98 + (arms === "wave" ? 0.08 * wave : 0)];
    }
    if (arms === "clap") return [sd * 0.07, 1.3];
    return [sd * 0.3, 0.9];
  };
  const hl = hand(-1);
  const hr = hand(1);
  const coatDk = shade(coat, -0.2);
  const glove = o.glove || "#1d2230";
  const parts: PersonPart[] = [
    { line: true, pts: [P(-0.1, 0.05), P(-0.09, 0.86)], w: lw(0.15), col: pants },
    { line: true, pts: [P(0.1, 0.05), P(0.09, 0.86)], w: lw(0.15), col: pants },
    { line: true, pts: [P(-0.13, 0.04), P(-0.05, 0.04)], w: lw(0.13), col: "#1d2230" },
    { line: true, pts: [P(0.05, 0.04), P(0.13, 0.04)], w: lw(0.13), col: "#1d2230" },
    { line: true, pts: [P(0, 0.9), P(0, 1.36)], w: lw(0.4), col: coat },
    { line: true, pts: [P(-0.21, 1.36), P(hl[0], hl[1])], w: lw(0.12), col: coatDk },
    { line: true, pts: [P(0.21, 1.36), P(hr[0], hr[1])], w: lw(0.12), col: coatDk },
    { line: false, at: P(hl[0], hl[1]), r: lw(0.055), col: glove },
    { line: false, at: P(hr[0], hr[1]), r: lw(0.055), col: glove },
    { line: false, at: P(0, 1.58), r: Math.max(1, 0.125 * S * bst), col: skin },
  ];
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  shadowBegin(ctx);
  strokeLine(ctx, [G(0, 0), G(0, 1.55)], lw(0.38), colors.shadow);
  shadowEnd(ctx);
  if (ol) {
    for (const q of parts) {
      if (q.line) strokeLine(ctx, q.pts, q.w + ol * 2, OUTLINE);
      else circle(ctx, q.at[0], q.at[1], q.r + ol, OUTLINE);
    }
  }
  for (const q of parts) {
    if (q.line) strokeLine(ctx, q.pts, q.w, q.col);
    else circle(ctx, q.at[0], q.at[1], q.r, q.col);
  }
  // coat shading, vest
  strokeLine(ctx, [P(0.06, 0.94), P(0.06, 1.33)], lw(0.18), shade(coat, 0.12));
  if (o.vest) strokeLine(ctx, [P(0, 0.97), P(0, 1.3)], lw(0.26), o.vest);
  // beanie with a fold and a bobble
  const hd = P(0, 1.58);
  const hr2 = Math.max(1, 0.125 * S * bst);
  ctx.beginPath();
  ctx.arc(hd[0], hd[1] - hr2 * 0.1, hr2 * 1.02, Math.PI, TAU);
  ctx.closePath();
  ctx.fillStyle = hat;
  ctx.fill();
  if (hr2 >= 3) {
    ctx.fillStyle = shade(hat, -0.22);
    ctx.fillRect(hd[0] - hr2 * 1.02, hd[1] - hr2 * 0.32, hr2 * 2.04, hr2 * 0.26);
    circle(ctx, hd[0], hd[1] - hr2 * 1.12, hr2 * 0.3, "#ffffff");
  }
  ctx.restore();
  return { head: hd, P };
}

export function drawSlalomSpectator(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  opts: SlalomPersonOptions = {},
) {
  drawPerson(ctx, x, y, opts);
}

export type SlalomGateJudgeOptions = {
  scale?: number;
  persp?: number;
  seed?: number;
  // "up" signals a disqualification.
  flag?: "up" | "down";
  flagColor?: string;
  t?: number;
};

// Gate judge in an official jacket with a hi-vis vest.
export function drawSlalomGateJudge(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  opts: SlalomGateJudgeOptions = {},
) {
  const S = opts.scale || 15;
  const up = opts.flag === "up";
  const t = opts.t || 0;
  const r = drawPerson(ctx, x, y, {
    scale: S,
    persp: opts.persp,
    seed: opts.seed || 5,
    coat: colors.navy,
    hat: colors.bkRed,
    pants: "#1f2433",
    vest: "#d8f542",
    arms: up ? "wave" : "down",
    t: up ? 0.25 : 0,
  });
  const P = r.P;
  const fc = opts.flagColor || colors.gold;
  const hx = up ? 0.36 : 0.3;
  const hz = up ? 2.03 : 0.88;
  const top: Pt = up ? [hx + 0.05, hz + 0.75] : [hx + 0.25, hz - 0.62];
  ctx.save();
  ctx.lineCap = "round";
  strokeLine(ctx, [P(hx, hz - (up ? 0.1 : 0)), P(top[0], top[1])], Math.max(0.8, 0.03 * S), "#3b3f4a");
  const wv = Math.sin(t * TAU) * 0.08;
  const f0 = P(top[0], top[1]);
  let f1 = P(top[0] + 0.62, top[1] - 0.05 + wv);
  let f2 = P(top[0] + 0.6, top[1] - 0.45 + wv);
  let f3 = P(top[0], top[1] - 0.42);
  if (!up) {
    f1 = P(top[0] + 0.12, top[1] + 0.05);
    f2 = P(top[0] + 0.3, top[1] + 0.32);
    f3 = P(top[0] + 0.03, top[1] + 0.4);
  }
  fillPoly(ctx, [f0, f1, f2, f3], fc);
  pathPoly(ctx, [f0, f1, f2, f3]);
  ctx.lineWidth = Math.max(0.6, S * 0.015);
  ctx.strokeStyle = shade(fc, -0.35);
  ctx.stroke();
  ctx.restore();
}

// =========================================================================
// Start house and finish gantry
// =========================================================================

// The start platform: deck height, how far behind the start line riders
// stand in the gates (spotY), the deck's back edge, and the banner heights.
export const SLALOM_START_ART = {
  deckH: 0.9,
  rampLen: SLALOM_START_RAMP,
  spotY: SLALOM_START_Y,
  back: -3.6,
  sideMargin: 2.6,
  bannerZ: [2.45, 3.45] as const,
};
const START = SLALOM_START_ART;

// Seconds as the timing board shows them, truncated to hundredths (or to
// thousandths, digits 3).
export function formatSlalomBoardTime(v: number | string | null | undefined, digits: 2 | 3 = 2): string {
  if (v == null) return "--.--";
  if (typeof v === "string") return v;
  const scale = digits === 3 ? 1000 : 100;
  return (Math.floor(v * scale + 1e-6) / scale).toFixed(digits);
}

export type SlalomLayer = "all" | "back" | "front";

export type SlalomStartGateOptions = {
  side?: SlalomSide;
  scale?: number;
  // 0..1 gate flap
  open?: number;
  layer?: SlalomLayer;
  persp?: number;
};

// One lane's start gate. (x, y) = the lane centre on the start line, on the
// deck surface (pixels). layer "back" = mat and line (under the rider),
// "front" = posts, handles, and the gate flap (over the rider).
export function drawSlalomStartGate(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  opts: SlalomStartGateOptions = {},
) {
  const S = opts.scale || 15;
  const C = sideColors(opts.side);
  const open = clamp(opts.open || 0, 0, 1);
  const layer = opts.layer || "all";
  const persp = opts.persp || 0;
  const P = (X: number, Y: number, Z: number): Pt => [x + (X + Z * persp) * S, y + (Y - Z * VZ) * S];
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (layer !== "front") {
    const mat = [P(-0.95, -2.5, 0), P(0.95, -2.5, 0), P(0.95, 0, 0), P(-0.95, 0, 0)];
    fillPoly(ctx, mat, C.pale);
    pathPoly(ctx, mat);
    ctx.lineWidth = Math.max(0.8, S * 0.03);
    ctx.strokeStyle = C.main;
    ctx.stroke();
    fillPoly(ctx, [P(-0.95, -0.12, 0), P(0.95, -0.12, 0), P(0.95, 0, 0), P(-0.95, 0, 0)], "#ffffff");
    if (S >= 18) {
      const tp = P(0, -1.95, 0);
      ctx.font = font(800, 0.42 * S, true);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = rgba(C.main, 0.55);
      ctx.fillText(C.name, tp[0], tp[1]);
    }
  }
  if (layer !== "back") {
    const pw = Math.max(1.2, 0.075 * S);
    // posts and handles
    for (const sd of [-1, 1]) {
      strokeLine(ctx, [P(sd * 0.64, -0.02, 0), P(sd * 0.64, -0.02, 0.95)], pw, C.dark);
      strokeLine(ctx, [P(sd * 0.64, -0.02, 0.88), P(sd * 0.64, -0.02, 0.95)], pw, "#ffffff");
      strokeLine(ctx, [P(sd * 0.64, -0.02, 0.74), P(sd * 0.36, -0.3, 0.74)], Math.max(1, 0.045 * S), colors.steelDark);
      strokeLine(ctx, [P(sd * 0.44, -0.22, 0.74), P(sd * 0.34, -0.32, 0.74)], Math.max(1.2, 0.06 * S), "#151a24");
    }
    // the gate flap, hinged at the bottom, falls forward as it opens
    const o = open * (Math.PI / 2 + 0.12);
    const hy = Math.sin(o) * 0.52;
    const hz = 0.03 + Math.cos(o) * 0.52;
    const q = [P(-0.57, 0, 0.03), P(0.57, 0, 0.03), P(0.57, hy, hz), P(-0.57, hy, hz)];
    fillPoly(ctx, q, C.main);
    const sy = hy * 0.82;
    const sz = 0.03 + (hz - 0.03) * 0.82;
    fillPoly(ctx, [P(-0.57, sy, sz), P(0.57, sy, sz), P(0.57, hy, hz), P(-0.57, hy, hz)], "#ffffff");
    pathPoly(ctx, q);
    ctx.lineWidth = Math.max(0.7, S * 0.02);
    ctx.strokeStyle = C.dark;
    ctx.stroke();
    const mid = P(0, hy * 0.42, 0.03 + (hz - 0.03) * 0.42);
    const fh = Math.abs(P(0, 0, 0.03)[1] - P(0, hy, hz)[1]) * 0.42;
    if (fh >= 5) {
      ctx.save();
      ctx.translate(mid[0], mid[1]);
      ctx.scale(1, Math.max(0.25, fh / (0.24 * S)));
      ctx.font = font(800, 0.24 * S, true);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#ffffff";
      ctx.fillText("BK", 0, 0);
      ctx.restore();
    }
  }
  ctx.restore();
}

export type SlalomStartHouseOptions = {
  scale?: number;
  layer?: SlalomLayer;
  // 1-3 amber lights on, 4 = green (go)
  lights?: number;
  // 0..1 gate flaps
  open?: number;
  starter?: boolean;
  persp?: number;
  camX?: number;
};

// Board centres (pixels) of the riders standing in the start gates, for a
// start house anchored at (x, y).
export function getSlalomStartSpots(
  x: number,
  y: number,
  scale: number,
  opts: { persp?: number; camX?: number } = {},
): Record<SlalomSide, { x: number; y: number; persp: number }> {
  const S = scale || 15;
  const half = SLALOM_LANE_GAP / 2;
  const pk = opts.persp ?? SLALOM_PERSP;
  const camX = opts.camX || 0;
  const P = projector(x, y, S, pk, camX);
  const r = P(-half, START.spotY, START.deckH);
  const b = P(half, START.spotY, START.deckH);
  return {
    RED: { x: r[0], y: r[1], persp: (camX - half) * pk },
    BLUE: { x: b[0], y: b[1], persp: (camX + half) * pk },
  };
}

// The four start lights (three amber, then green) on their post at the front
// of the deck; drawn by drawSlalomStartHouse, and on their own over a cached
// start house when only the lights change.
export function drawSlalomStartLights(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  opts: { scale?: number; lights?: number; persp?: number; camX?: number } = {},
) {
  const S = opts.scale || 15;
  const P = projector(x, y, S, opts.persp ?? SLALOM_PERSP, opts.camX || 0);
  const lights = opts.lights || 0;
  const rr = Math.max(1, 0.1 * S);
  for (let li = 0; li < 4; li += 1) {
    const lp = P(-0.43 + li * 0.287, -0.35, START.deckH + 1.49);
    const on = li < 3 ? lights > li && lights < 4 : lights >= 4;
    const lc = li < 3 ? "#ffb020" : "#2fd36b";
    if (on) circle(ctx, lp[0], lp[1], rr * 1.9, rgba(lc, 0.28));
    circle(ctx, lp[0], lp[1], rr, on ? lc : "#2b3140");
  }
}

// Start platform for both lanes. (x, y) = the course centre line on the
// start line at snow level (pixels); the deck front edge is the start line.
// layer "back" = everything behind the riders (deck, ramps, mats, banner
// arch, starter hut, lights), "front" = start-gate posts, handles, flaps.
export function drawSlalomStartHouse(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  opts: SlalomStartHouseOptions = {},
) {
  const S = opts.scale || 15;
  const half = SLALOM_LANE_GAP / 2;
  const HW = half + START.sideMargin;
  const pk = opts.persp ?? SLALOM_PERSP;
  const camX = opts.camX || 0;
  const layer = opts.layer || "all";
  const DH = START.deckH;
  const RL = START.rampLen;
  const BK = START.back;
  const BZ0 = DH + START.bannerZ[0];
  const BZ1 = DH + START.bannerZ[1];
  const BY = BK + 0.3;
  const P = projector(x, y, S, pk, camX);
  const G = shadowProjector(x, y, S);
  // shadow cast onto the deck top (height DH)
  const Gd = (X: number, Y: number, Z: number): Pt => [
    x + (X + (Z - DH) * SUN.x) * S,
    y + (Y + (Z - DH) * SUN.y - DH * VZ) * S,
  ];
  const lanes: [number, SlalomSide][] = [
    [-half, "RED"],
    [half, "BLUE"],
  ];
  const gateAt = (lx: number) => {
    const p = P(lx, 0, DH);
    return { x: p[0], y: p[1], persp: (lx + camX) * pk };
  };
  const edge = (pts: Pt[], w: number, col: string) => {
    pathPoly(ctx, pts);
    ctx.lineWidth = w;
    ctx.strokeStyle = col;
    ctx.stroke();
  };
  const thin = Math.max(0.6, S * 0.028);
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (layer !== "front") {
    // shadows of the deck and the ramps on the snow
    shadowBegin(ctx);
    fillPoly(ctx, [G(-HW, BK, DH), G(HW, BK, DH), G(HW, 0, DH), G(-HW, 0, DH)], colors.shadow);
    for (const [lx] of lanes) {
      fillPoly(
        ctx,
        [G(lx - 1.15, 0, DH + 0.35), G(lx + 1.15, 0, DH + 0.35), G(lx + 1.4, RL, 0.35), G(lx - 1.4, RL, 0.35)],
        colors.shadow,
      );
    }
    shadowEnd(ctx);
    // deck front face (faces the camera, downhill)
    const face = [P(-HW, 0, 0), P(HW, 0, 0), P(HW, 0, DH), P(-HW, 0, DH)];
    fillPoly(ctx, face, colors.navy);
    fillPoly(ctx, [P(-HW, 0, DH - 0.13), P(HW, 0, DH - 0.13), P(HW, 0, DH), P(-HW, 0, DH)], colors.bkRed);
    fillPoly(ctx, [P(-HW, 0, DH - 0.17), P(HW, 0, DH - 0.17), P(HW, 0, DH - 0.13), P(-HW, 0, DH - 0.13)], colors.cream);
    edge(face, thin, "#08284f");
    const fp = P(0, 0, (DH - 0.17) / 2);
    const fh = (DH - 0.17) * VZ * S * 0.62;
    if (fh >= 4) {
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#ffffff";
      fitFont(ctx, "BK GAMES  ·  SLALOM", (half - 1.6) * 2 * S * 0.8, fh, 800, true);
      ctx.fillText("BK GAMES  ·  SLALOM", fp[0], fp[1] + fh * 0.04);
      for (const sd of [-1, 1]) {
        const sp = P(sd * (HW - 0.75), 0, (DH - 0.17) / 2);
        fitFont(ctx, "BK", 1.0 * S, fh, 800, true);
        ctx.fillText("BK", sp[0], sp[1] + fh * 0.04);
      }
    }
    // deck top (planks)
    const top = [P(-HW, BK, DH), P(HW, BK, DH), P(HW, 0, DH), P(-HW, 0, DH)];
    fillPoly(ctx, top, "#e2e8f1");
    ctx.strokeStyle = "rgba(120,138,166,0.32)";
    ctx.lineWidth = Math.max(0.5, S * 0.02);
    ctx.beginPath();
    for (let yy = -0.45; yy > BK; yy -= 0.45) {
      const a = P(-HW, yy, DH);
      const b = P(HW, yy, DH);
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
    }
    ctx.stroke();
    edge(top, thin, "rgba(17,24,39,0.4)");
    // shadows on the deck: banner arch and starter hut
    shadowBegin(ctx);
    pathPoly(ctx, top);
    ctx.clip();
    fillPoly(ctx, [Gd(-HW + 0.1, BY, BZ0), Gd(HW - 0.1, BY, BZ0), Gd(HW - 0.1, BY, BZ1), Gd(-HW + 0.1, BY, BZ1)], colors.shadow);
    for (const sd of [-1, 1]) {
      strokeLine(ctx, [Gd(sd * (HW - 0.25), BY, DH), Gd(sd * (HW - 0.25), BY, BZ1)], Math.max(1, 0.14 * S), colors.shadow);
    }
    fillPoly(
      ctx,
      [Gd(-1.7, BK + 0.55, DH + 2.25), Gd(1.7, BK + 0.55, DH + 2.25), Gd(1.7, BK + 2.25, DH + 2.25), Gd(-1.7, BK + 2.25, DH + 2.25)],
      colors.shadow,
    );
    fillPoly(
      ctx,
      [Gd(-1.7, BK + 2.25, DH), Gd(1.7, BK + 2.25, DH), Gd(1.7, BK + 2.25, DH + 2.25), Gd(-1.7, BK + 2.25, DH + 2.25)],
      colors.shadow,
    );
    shadowEnd(ctx);
    // ramps down to the snow, with lane-coloured side walls
    for (const [lx, side] of lanes) {
      const C = sideColors(side);
      const rp = [P(lx - 1.0, 0, DH), P(lx + 1.0, 0, DH), P(lx + 1.25, RL, 0), P(lx - 1.25, RL, 0)];
      const gr = ctx.createLinearGradient(0, rp[0][1], 0, rp[2][1]);
      gr.addColorStop(0, "#ffffff");
      gr.addColorStop(1, "#eaf0f7");
      fillPoly(ctx, rp, gr);
      ctx.strokeStyle = "rgba(120,146,184,0.2)";
      ctx.lineWidth = Math.max(0.5, S * 0.02);
      ctx.beginPath();
      for (let k = 1; k < 8; k += 1) {
        const f = k / 8;
        const p0 = P(lx - 1.0 + 2.0 * f, 0, DH);
        const p1 = P(lx - 1.25 + 2.5 * f, RL, 0);
        ctx.moveTo(p0[0], p0[1]);
        ctx.lineTo(p1[0], p1[1]);
      }
      ctx.stroke();
      for (const sd of [-1, 1]) {
        const e0 = sd * 1.0;
        const e1 = sd * 1.25;
        const wh = 0.38;
        const tk = sd * 0.16;
        // wall body (a strip standing on the ramp edge), white cap, end face
        const wall = [P(lx + e0, 0, DH), P(lx + e1, RL, 0), P(lx + e1, RL, wh), P(lx + e0, 0, DH + wh)];
        fillPoly(ctx, wall, C.main);
        fillPoly(ctx, [P(lx + e0, 0, DH + wh), P(lx + e1, RL, wh), P(lx + e1 + tk, RL, wh), P(lx + e0 + tk, 0, DH + wh)], "#ffffff");
        fillPoly(ctx, [P(lx + e1, RL, 0), P(lx + e1 + tk, RL, 0), P(lx + e1 + tk, RL, wh), P(lx + e1, RL, wh)], C.dark);
        edge(wall, Math.max(0.5, S * 0.018), C.dark);
      }
    }
    // lane mats and start lines on the deck
    for (const [lx, side] of lanes) {
      const g = gateAt(lx);
      drawSlalomStartGate(ctx, g.x, g.y, { side, scale: S, layer: "back", persp: g.persp });
    }
    // banner arch at the back of the deck: RED | START | BLUE
    for (const sd of [-1, 1]) {
      strokeLine(ctx, [P(sd * (HW - 0.25), BY, DH), P(sd * (HW - 0.25), BY, BZ1 + 0.1)], Math.max(1.4, 0.14 * S), colors.steelDark);
      strokeLine(
        ctx,
        [P(sd * (HW - 0.25) - 0.04, BY, DH), P(sd * (HW - 0.25) - 0.04, BY, BZ1 + 0.1)],
        Math.max(0.6, 0.04 * S),
        colors.steel,
      );
    }
    const bx0 = -HW + 0.05;
    const bx1 = HW - 0.05;
    const sx = half - 2.2;
    fillPoly(ctx, [P(bx0, BY - 0.18, BZ1), P(bx1, BY - 0.18, BZ1), P(bx1, BY, BZ1), P(bx0, BY, BZ1)], "#1a528f");
    const panels: [number, number, string, string][] = [
      [bx0, -sx, colors.red.main, colors.red.name],
      [-sx, sx, colors.navy, "START"],
      [sx, bx1, colors.blue.main, colors.blue.name],
    ];
    for (const [pa, pb, col] of panels) {
      fillPoly(ctx, [P(pa, BY, BZ0), P(pb, BY, BZ0), P(pb, BY, BZ1), P(pa, BY, BZ1)], col);
    }
    fillPoly(ctx, [P(bx0, BY, BZ0), P(bx1, BY, BZ0), P(bx1, BY, BZ0 + 0.12), P(bx0, BY, BZ0 + 0.12)], colors.cream);
    edge([P(bx0, BY, BZ0), P(bx1, BY, BZ0), P(bx1, BY, BZ1), P(bx0, BY, BZ1)], Math.max(0.8, S * 0.03), "#08284f");
    for (const bxs of [-sx, sx]) {
      strokeLine(ctx, [P(bxs, BY, BZ0), P(bxs, BY, BZ1)], Math.max(0.8, S * 0.03), "#ffffff");
    }
    const th = (BZ1 - BZ0 - 0.12) * VZ * S;
    if (th >= 4) {
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#ffffff";
      panels.forEach(([pa, pb, , label], i) => {
        const tc = P((pa + pb) / 2, BY, (BZ0 + 0.12 + BZ1) / 2);
        fitFont(ctx, label, (pb - pa) * S * 0.7, th * (i === 1 ? 0.86 : 0.72), 800, true);
        ctx.fillText(label, tc[0], tc[1] + th * 0.05);
      });
    }
    // starter's hut between the lanes
    const hx = 1.7;
    const hy0 = BK + 0.55;
    const hy1 = BK + 2.25;
    const hz = DH + 2.25;
    const hf = [P(-hx, hy1, DH), P(hx, hy1, DH), P(hx, hy1, hz), P(-hx, hy1, hz)];
    fillPoly(ctx, hf, "#eef1f6");
    fillPoly(ctx, [P(-hx + 0.3, hy1, DH + 1.0), P(hx - 0.3, hy1, DH + 1.0), P(hx - 0.3, hy1, DH + 1.85), P(-hx + 0.3, hy1, DH + 1.85)], "#1d2538");
    fillPoly(
      ctx,
      [P(-hx + 0.3, hy1, DH + 1.85), P(-hx + 0.75, hy1, DH + 1.85), P(-hx + 0.45, hy1, DH + 1.0), P(-hx + 0.3, hy1, DH + 1.0)],
      "rgba(255,255,255,0.14)",
    );
    for (const dx of [-0.55, 0.55]) {
      const d0 = P(dx - 0.42, hy1, DH + 1.25);
      const d1 = P(dx + 0.42, hy1, DH + 1.6);
      ctx.fillStyle = "#2a1d10";
      ctx.fillRect(d0[0], d1[1], d1[0] - d0[0], d0[1] - d1[1]);
      if (d0[1] - d1[1] >= 4) {
        fitFont(ctx, "0.00", (d1[0] - d0[0]) * 0.86, (d0[1] - d1[1]) * 0.8, 800, false);
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = colors.led;
        ctx.fillText("0.00", (d0[0] + d1[0]) / 2, (d0[1] + d1[1]) / 2 + 0.5);
      }
    }
    edge(hf, thin, "rgba(17,24,39,0.45)");
    const roof = [P(-hx - 0.22, hy0 - 0.2, hz), P(hx + 0.22, hy0 - 0.2, hz), P(hx + 0.22, hy1 + 0.25, hz), P(-hx - 0.22, hy1 + 0.25, hz)];
    fillPoly(ctx, roof, colors.navy);
    fillPoly(ctx, [P(-hx - 0.22, hy0 - 0.2, hz), P(hx + 0.22, hy0 - 0.2, hz), P(hx + 0.22, hy0 + 0.25, hz), P(-hx - 0.22, hy0 + 0.25, hz)], "#164b8a");
    fillPoly(
      ctx,
      [P(-hx - 0.22, hy1 + 0.25, hz - 0.2), P(hx + 0.22, hy1 + 0.25, hz - 0.2), P(hx + 0.22, hy1 + 0.25, hz), P(-hx - 0.22, hy1 + 0.25, hz)],
      colors.bkRed,
    );
    edge(roof, thin, "#08284f");
    const rc = P(0, (hy0 + hy1) / 2, hz);
    const rh = (hy1 - hy0) * S * 0.62;
    if (rh >= 6) {
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      fitFont(ctx, "BK", 2.4 * S, rh, 800, true);
      ctx.fillStyle = "rgba(255,255,255,0.94)";
      ctx.fillText("BK", rc[0], rc[1] + rh * 0.04);
    }
    if (opts.starter !== false) {
      const sp2 = P(2.55, BK + 2.0, DH);
      drawPerson(ctx, sp2[0], sp2[1], {
        scale: S,
        persp: (2.55 + camX) * pk,
        seed: 11,
        coat: colors.navy,
        hat: colors.bkRed,
        vest: colors.gold,
        arms: "down",
      });
    }
    // start lights on a post at the front of the deck: 3 amber, then green
    strokeLine(ctx, [P(0, -0.35, DH), P(0, -0.35, DH + 1.35)], Math.max(1.2, 0.09 * S), colors.steelDark);
    const lb = [P(-0.62, -0.35, DH + 1.3), P(0.62, -0.35, DH + 1.3), P(0.62, -0.35, DH + 1.68), P(-0.62, -0.35, DH + 1.68)];
    fillPoly(ctx, lb, "#121725");
    edge(lb, Math.max(0.6, S * 0.02), "#3a4459");
    drawSlalomStartLights(ctx, x, y, { scale: S, lights: opts.lights, persp: pk, camX });
  }
  if (layer !== "back") {
    for (const [lx, side] of lanes) {
      const g = gateAt(lx);
      drawSlalomStartGate(ctx, g.x, g.y, { side, scale: S, layer: "front", open: opts.open, persp: g.persp });
    }
  }
  ctx.restore();
}

export type SlalomFinishOptions = {
  scale?: number;
  layer?: SlalomLayer;
  // Seconds (truncated to `digits` decimals) or text such as "DSQ"; null =
  // --.--
  redTime?: number | string | null;
  blueTime?: number | string | null;
  // Decimals the times and the gap read to: 2 (the default), or 3 when the
  // hundredths alone would tie the two.
  digits?: 2 | 3;
  // The gold "1" badge; the other side shows the gap. Left out: the lower of
  // two times. null: no badge and no gap.
  winner?: SlalomSide | null;
  // metres; default the fence to fence width
  width?: number;
  persp?: number;
  camX?: number;
};

// Finish line, photocells, gantry, and timing board. (x, y) = the course
// centre on the finish line, px.
export function drawSlalomFinish(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  opts: SlalomFinishOptions = {},
) {
  const S = opts.scale || 15;
  const hw = (opts.width || 2 * SLALOM_FENCE_X) / 2;
  const pk = opts.persp ?? SLALOM_PERSP;
  const camX = opts.camX || 0;
  const layer = opts.layer || "all";
  const P = projector(x, y, S, pk, camX);
  const G = shadowProjector(x, y, S);
  const lx = hw + 0.6;
  const BZ0 = 3.9;
  const BZ1 = 5.0;
  const TZ0 = 5.25;
  const TZ1 = 7.65;
  const TW = 5.2;
  const rt = opts.redTime ?? null;
  const btv = opts.blueTime ?? null;
  const digits = opts.digits ?? 2;
  let winner = opts.winner;
  if (winner === undefined && typeof rt === "number" && typeof btv === "number") {
    winner = rt <= btv ? "RED" : "BLUE";
  }
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (layer !== "front") {
    shadowBegin(ctx);
    fillPoly(ctx, [G(-hw - 0.95, 0, BZ0), G(hw + 0.95, 0, BZ0), G(hw + 0.95, 0, BZ1), G(-hw - 0.95, 0, BZ1)], colors.shadow);
    fillPoly(ctx, [G(-TW, -0.15, TZ0), G(TW, -0.15, TZ0), G(TW, -0.15, TZ1), G(-TW, -0.15, TZ1)], colors.shadow);
    for (const sd of [-1, 1]) strokeLine(ctx, [G(sd * lx, 0, 0), G(sd * lx, 0, BZ1)], 0.5 * S, colors.shadow);
    shadowEnd(ctx);
    // lane tints before the line
    fillPoly(ctx, [P(-hw + 0.4, -2.2, 0), P(-1.0, -2.2, 0), P(-1.0, 0, 0), P(-hw + 0.4, 0, 0)], rgba(colors.red.main, 0.09));
    fillPoly(ctx, [P(1.0, -2.2, 0), P(hw - 0.4, -2.2, 0), P(hw - 0.4, 0, 0), P(1.0, 0, 0)], rgba(colors.blue.main, 0.09));
    // checkered finish line
    const sq = 0.27;
    const rows = 2;
    fillPoly(ctx, [P(-hw, 0, 0), P(hw, 0, 0), P(hw, sq * rows, 0), P(-hw, sq * rows, 0)], "#ffffff");
    ctx.fillStyle = colors.ink;
    for (let r = 0; r < rows; r += 1) {
      for (let c = Math.floor(-hw / sq); c * sq < hw; c += 1) {
        if ((c + r) % 2 === 0) continue;
        const x0 = Math.max(-hw, c * sq);
        const x1 = Math.min(hw, (c + 1) * sq);
        pathPoly(ctx, [P(x0, r * sq, 0), P(x1, r * sq, 0), P(x1, (r + 1) * sq, 0), P(x0, (r + 1) * sq, 0)]);
        ctx.fill();
      }
    }
    // lane colour bars just before the checkers
    fillPoly(ctx, [P(-hw + 0.4, -0.14, 0), P(-1.0, -0.14, 0), P(-1.0, 0, 0), P(-hw + 0.4, 0, 0)], colors.red.main);
    fillPoly(ctx, [P(1.0, -0.14, 0), P(hw - 0.4, -0.14, 0), P(hw - 0.4, 0, 0), P(1.0, 0, 0)], colors.blue.main);
    // photocells and their beams
    for (const [ca, cb] of [
      [-hw + 0.4, -1.0],
      [1.0, hw - 0.4],
    ]) {
      ctx.setLineDash([Math.max(2, 0.25 * S), Math.max(2, 0.18 * S)]);
      strokeLine(ctx, [P(ca, -0.05, 0.62), P(cb, -0.05, 0.62)], Math.max(0.8, 0.03 * S), "rgba(255,60,50,0.55)");
      ctx.setLineDash([]);
      [ca, cb].forEach((px, i) => {
        const d = i === 0 ? 1 : -1;
        strokeLine(ctx, [P(px, -0.05, 0), P(px, -0.05, 1.0)], Math.max(1, 0.06 * S), colors.post);
        const bp = P(px, -0.05, 0.62);
        const bs = Math.max(1.6, 0.13 * S);
        ctx.fillStyle = "#10151f";
        ctx.fillRect(bp[0] - bs, bp[1] - bs * 0.75, bs * 2, bs * 1.5);
        circle(ctx, bp[0] + d * bs * 0.55, bp[1], Math.max(0.6, bs * 0.35), "#ff4b3e");
      });
    }
  }
  if (layer !== "back") {
    // truss legs
    for (const sd of [-1, 1]) {
      const cx = sd * lx;
      const bp = P(cx, 0, 0);
      ctx.beginPath();
      ctx.ellipse(bp[0], bp[1], 0.55 * S, 0.22 * S, 0, 0, TAU);
      ctx.fillStyle = "#9aa6b8";
      ctx.fill();
      const rw = Math.max(1, 0.07 * S);
      ctx.strokeStyle = colors.steelDark;
      ctx.lineWidth = Math.max(0.7, 0.035 * S);
      ctx.beginPath();
      for (let z = 0, k = 0; z < BZ1 - 0.05; z += 0.5, k += 1) {
        const a = P(cx + (k % 2 ? 0.24 : -0.24), 0, z);
        const b = P(cx + (k % 2 ? -0.24 : 0.24), 0, Math.min(BZ1, z + 0.5));
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(b[0], b[1]);
      }
      ctx.stroke();
      strokeLine(ctx, [P(cx - 0.24, 0, 0), P(cx - 0.24, 0, BZ1)], rw, colors.steel);
      strokeLine(ctx, [P(cx + 0.24, 0, 0), P(cx + 0.24, 0, BZ1)], rw, colors.steel);
    }
    // beam
    fillPoly(ctx, [P(-lx - 0.35, -0.5, BZ1), P(lx + 0.35, -0.5, BZ1), P(lx + 0.35, 0, BZ1), P(-lx - 0.35, 0, BZ1)], "#1a528f");
    const beam = [P(-lx - 0.35, 0, BZ0), P(lx + 0.35, 0, BZ0), P(lx + 0.35, 0, BZ1), P(-lx - 0.35, 0, BZ1)];
    fillPoly(ctx, beam, colors.navy);
    fillPoly(ctx, [P(-lx - 0.35, 0, BZ0), P(0, 0, BZ0), P(0, 0, BZ0 + 0.16), P(-lx - 0.35, 0, BZ0 + 0.16)], colors.red.main);
    fillPoly(ctx, [P(0, 0, BZ0), P(lx + 0.35, 0, BZ0), P(lx + 0.35, 0, BZ0 + 0.16), P(0, 0, BZ0 + 0.16)], colors.blue.main);
    fillPoly(
      ctx,
      [P(-lx - 0.35, 0, BZ0 + 0.16), P(lx + 0.35, 0, BZ0 + 0.16), P(lx + 0.35, 0, BZ0 + 0.21), P(-lx - 0.35, 0, BZ0 + 0.21)],
      colors.cream,
    );
    pathPoly(ctx, beam);
    ctx.lineWidth = Math.max(0.8, S * 0.03);
    ctx.strokeStyle = "#08284f";
    ctx.stroke();
    const fh = (BZ1 - BZ0 - 0.21) * VZ * S;
    const fcY = (BZ0 + 0.21 + BZ1) / 2;
    if (fh >= 4) {
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#ffffff";
      const c0 = P(0, 0, fcY);
      fitFont(ctx, "FINISH", 6 * S, fh * 0.9, 800, true);
      ctx.fillText("FINISH", c0[0], c0[1] + fh * 0.05);
      for (const sd of [-1, 1]) {
        const cp = P((sd * (lx + 3.2)) / 2, 0, fcY);
        fitFont(ctx, "BK GAMES · SLALOM", (lx - 3.4) * S * 0.92, fh * 0.5, 800, true);
        ctx.fillStyle = "rgba(255,255,255,0.88)";
        ctx.fillText("BK GAMES · SLALOM", cp[0], cp[1] + fh * 0.03);
      }
    }
    // timing board on top
    for (const sd of [-1, 1]) {
      strokeLine(ctx, [P(sd * 3.6, -0.15, BZ1), P(sd * 3.6, -0.15, TZ0)], Math.max(1.2, 0.1 * S), colors.steelDark);
    }
    const tb = [P(-TW, -0.15, TZ0), P(TW, -0.15, TZ0), P(TW, -0.15, TZ1), P(-TW, -0.15, TZ1)];
    fillPoly(ctx, tb, colors.board);
    pathPoly(ctx, tb);
    ctx.lineWidth = Math.max(1, S * 0.06);
    ctx.strokeStyle = "#3a4459";
    ctx.stroke();
    const hz0 = TZ1 - 0.42;
    fillPoly(ctx, [P(-TW, -0.15, hz0), P(TW, -0.15, hz0), P(TW, -0.15, TZ1), P(-TW, -0.15, TZ1)], "#1d2538");
    const hp = P(0, -0.15, (hz0 + TZ1) / 2);
    const hh = (TZ1 - hz0) * VZ * S;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    if (hh >= 4) {
      fitFont(ctx, "OFFICIAL TIME", 4 * S, hh * 0.72, 700, true);
      ctx.fillStyle = "#9fb0cc";
      ctx.fillText("OFFICIAL TIME", hp[0], hp[1] + hh * 0.04);
    }
    strokeLine(ctx, [P(0, -0.15, TZ0 + 0.15), P(0, -0.15, hz0 - 0.12)], Math.max(0.7, S * 0.025), "#2c3549");
    const rows: [SlalomSide, number | string | null, number][] = [
      ["RED", rt, -1],
      ["BLUE", btv, 1],
    ];
    for (const [side, time, sd] of rows) {
      const C = sideColors(side);
      const xa = sd < 0 ? -TW + 0.3 : 0.3;
      const xb = sd < 0 ? -0.3 : TW - 0.3;
      const win = winner === side;
      const chipZ0 = hz0 - 0.62;
      const chipZ1 = hz0 - 0.16;
      fillPoly(ctx, [P(xa, -0.15, chipZ0), P(xa + 1.75, -0.15, chipZ0), P(xa + 1.75, -0.15, chipZ1), P(xa, -0.15, chipZ1)], C.main);
      const chc = P(xa + 0.875, -0.15, (chipZ0 + chipZ1) / 2);
      const chh = (chipZ1 - chipZ0) * VZ * S;
      if (chh >= 3.5) {
        fitFont(ctx, C.name, 1.5 * S, chh * 0.86, 800, true);
        ctx.fillStyle = "#ffffff";
        ctx.fillText(C.name, chc[0], chc[1] + chh * 0.05);
      }
      if (win) {
        const bx = xb - 0.5;
        fillPoly(ctx, [P(bx, -0.15, chipZ0), P(bx + 0.5, -0.15, chipZ0), P(bx + 0.5, -0.15, chipZ1), P(bx, -0.15, chipZ1)], colors.gold);
        const bc = P(bx + 0.25, -0.15, (chipZ0 + chipZ1) / 2);
        if (chh >= 3.5) {
          fitFont(ctx, "1", 0.45 * S, chh * 0.86, 800, true);
          ctx.fillStyle = colors.ink;
          ctx.fillText("1", bc[0], bc[1] + chh * 0.05);
        }
      } else if (winner && typeof rt === "number" && typeof btv === "number") {
        const scale = digits === 3 ? 1000 : 100;
        const diff =
          "+" + (Math.abs(Math.floor(rt * scale + 1e-6) - Math.floor(btv * scale + 1e-6)) / scale).toFixed(digits);
        const dc = P(xb - 0.62, -0.15, (chipZ0 + chipZ1) / 2);
        if (chh >= 3.5) {
          fitFont(ctx, diff, 1.3 * S, chh * 0.86, 800, true);
          ctx.fillStyle = C.tint;
          ctx.fillText(diff, dc[0], dc[1] + chh * 0.05);
        }
      }
      const tz0 = TZ0 + 0.2;
      const tz1 = chipZ0 - 0.12;
      const tc = P((xa + xb) / 2, -0.15, (tz0 + tz1) / 2);
      const th = (tz1 - tz0) * VZ * S;
      if (th >= 4) {
        const txt = formatSlalomBoardTime(time, digits);
        fitFont(ctx, txt, (xb - xa) * S * 0.92, th * 1.0, 800, true);
        ctx.fillStyle = win ? "#ffffff" : colors.led;
        ctx.fillText(txt, tc[0], tc[1] + th * 0.05);
      }
    }
  }
  ctx.restore();
}

// Sponsor-style dye logo painted on the snow at (cx, cy) px.
export function drawSlalomSnowLogo(ctx: CanvasRenderingContext2D, cx: number, cy: number, S: number) {
  const px = 3.1 * S;
  ctx.save();
  ctx.font = font(800, px, true);
  ctx.textBaseline = "middle";
  const w1 = ctx.measureText("BK").width;
  const gap = px * 0.28;
  const w2 = ctx.measureText("GAMES").width;
  const x0 = cx - (w1 + gap + w2) / 2;
  ctx.textAlign = "left";
  ctx.globalAlpha = 0.2;
  ctx.fillStyle = colors.bkRed;
  ctx.fillText("BK", x0, cy);
  ctx.fillStyle = colors.navy;
  ctx.fillText("GAMES", x0 + w1 + gap, cy);
  ctx.globalAlpha = 0.14;
  ctx.fillRect(x0, cy + px * 0.46, w1 + gap + w2, Math.max(1, 0.12 * S));
  ctx.restore();
}

// =========================================================================
// Slope window and view mapping
// =========================================================================

export type SlalomView = {
  // the canvas rectangle, px
  x: number;
  y: number;
  w: number;
  h: number;
  // px per metre
  scale: number;
  // world metres at the rectangle's edges
  left: number;
  top: number;
  right: number;
  bottom: number;
  // world x of the camera's centre line, and the lean per metre from it
  camX: number;
  pk: number;
  sx(worldX: number): number;
  sy(worldY: number): number;
  persp(worldX: number): number;
};

export type SlalomViewOptions = {
  scale?: number;
  // world Y at the rectangle's top (default 0)
  top?: number;
  // world X at the left edge (default: X = 0 centred)
  left?: number;
  camX?: number;
  persp?: number;
};

export type SlalomRect = { x?: number; y?: number; w: number; h: number };

// Maps world metres to pixels for a canvas rectangle. The returned view can
// be moved with updateSlalomView without making a new one.
export function makeSlalomView(rect: SlalomRect, opts: SlalomViewOptions = {}): SlalomView {
  const view: SlalomView = {
    x: 0,
    y: 0,
    w: 0,
    h: 0,
    scale: 15,
    left: 0,
    top: 0,
    right: 0,
    bottom: 0,
    camX: 0,
    pk: SLALOM_PERSP,
    sx: (wx) => view.x + (wx - view.left) * view.scale,
    sy: (wy) => view.y + (wy - view.top) * view.scale,
    persp: (wx) => (wx - view.camX) * view.pk,
  };
  return updateSlalomView(view, rect, opts);
}

export function updateSlalomView(view: SlalomView, rect: SlalomRect, opts: SlalomViewOptions = {}): SlalomView {
  const S = opts.scale || 15;
  view.x = rect.x || 0;
  view.y = rect.y || 0;
  view.w = rect.w;
  view.h = rect.h;
  view.scale = S;
  view.left = opts.left ?? -rect.w / S / 2;
  view.top = opts.top ?? 0;
  view.right = view.left + rect.w / S;
  view.bottom = view.top + rect.h / S;
  view.camX = opts.camX || 0;
  view.pk = opts.persp ?? SLALOM_PERSP;
  return view;
}

export type SlalomSlopeOptions = {
  seed?: number;
  // Spectator density beyond the fences, 0..1, or by world Y.
  crowd?: number | ((worldY: number) => number);
  lanes?: boolean;
  trees?: boolean;
  fences?: boolean;
  offPiste?: boolean;
  texture?: boolean;
};

// Groomer bands (4.4 m) and fine corduroy ribs running down the fall line,
// between world X = xmin and xmax.
function corduroy(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  w: number,
  h: number,
  S: number,
  left: number,
  xmin: number,
  xmax: number,
) {
  const band = 4.4;
  const wl = left;
  const wr = left + w / S;
  const b0 = Math.floor(Math.max(wl, xmin) / band);
  const b1 = Math.floor(Math.min(wr, xmax) / band);
  for (let b = b0; b <= b1; b += 1) {
    const bx0 = Math.max(b * band, xmin);
    const bx1 = Math.min((b + 1) * band, xmax);
    if (bx1 <= bx0) continue;
    const sx0 = x0 + (bx0 - left) * S;
    const sx1 = x0 + (bx1 - left) * S;
    const tone = hash(b, 7, 11);
    ctx.fillStyle = tone > 0.5 ? "rgba(170,190,220,0.07)" : "rgba(255,255,255,0.45)";
    ctx.fillRect(sx0, y0, sx1 - sx0, h);
    const sp = 0.3;
    if (sp * S >= 2.6) {
      ctx.strokeStyle = "rgba(120,146,184," + (0.055 + 0.035 * tone).toFixed(3) + ")";
      ctx.lineWidth = Math.max(0.5, S * 0.03);
      ctx.beginPath();
      for (let k = Math.ceil(bx0 / sp); k * sp < bx1; k += 1) {
        const lx = x0 + (k * sp - left) * S;
        ctx.moveTo(lx, y0);
        ctx.lineTo(lx, y0 + h);
      }
      ctx.stroke();
    }
    // band seam
    ctx.fillStyle = "rgba(140,162,196,0.10)";
    ctx.fillRect(sx0, y0, Math.max(0.6, S * 0.05), h);
  }
}

// Broad terrain shading down the slope (world-anchored, so it stays put as
// the camera moves).
function terrainShade(wy: number, seed: number) {
  const v = 0.5 * Math.sin(wy * 0.043 + seed) + 0.3 * Math.sin(wy * 0.117 + seed * 2.1) + 0.2 * Math.sin(wy * 0.29 + seed * 3.7);
  return "rgba(150,172,206," + Math.max(0, (v - 0.1) * 0.09).toFixed(3) + ")";
}

type SlopeThing = { tree: boolean; x: number; y: number; h: number; sd: number };

// Everything under the action, clipped to the view: snow and off-piste,
// groomer bands and corduroy, rolls, dye lines and the centre dots, trees
// and spectators beyond the fences, and both B-net fences.
export function drawSlalomSlope(ctx: CanvasRenderingContext2D, V: SlalomView, opts: SlalomSlopeOptions = {}) {
  const S = V.scale;
  const fx = SLALOM_FENCE_X;
  const seed = opts.seed || 1;
  const crowdOpt = opts.crowd ?? 0.4;
  const crowdAt = typeof crowdOpt === "function" ? crowdOpt : () => crowdOpt;
  const top = V.top;
  const bottom = V.bottom;
  ctx.save();
  ctx.beginPath();
  ctx.rect(V.x, V.y, V.w, V.h);
  ctx.clip();
  // base snow, a touch darker toward the trees
  const g = ctx.createLinearGradient(V.sx(-fx - 10), 0, V.sx(fx + 10), 0);
  g.addColorStop(0, "#dfe7f1");
  g.addColorStop(0.3, "#f1f5fa");
  g.addColorStop(0.5, "#f8fafd");
  g.addColorStop(0.7, "#f1f5fa");
  g.addColorStop(1, "#dfe7f1");
  ctx.fillStyle = g;
  ctx.fillRect(V.x, V.y, V.w, V.h);
  // off-piste: ungroomed, soft wind-blown bumps
  if (opts.offPiste !== false) {
    for (const sd of [-1, 1]) {
      const xa = sd < 0 ? V.left : fx;
      const xb = sd < 0 ? -fx : V.right;
      if (xb <= xa) continue;
      ctx.fillStyle = "rgba(214,226,240,0.45)";
      ctx.fillRect(V.sx(xa), V.y, (xb - xa) * S, V.h);
      for (let j = Math.floor((top - 3) / 3); j <= Math.ceil((bottom + 3) / 3); j += 1) {
        for (let i = 0; i < 2; i += 1) {
          const hx = hash(j, i + (sd > 0 ? 50 : 10), seed);
          const bx = sd * (fx + 1.2 + hx * 14);
          const by = j * 3 + hash(j, i + 3, seed + 9) * 3;
          const br = 0.8 + hash(i, j, seed + 4) * 1.6;
          const px = V.sx(bx);
          const py = V.sy(by);
          ctx.beginPath();
          ctx.ellipse(px + br * S * 0.12, py + br * S * 0.1, br * S, br * S * 0.55, 0, 0, TAU);
          ctx.fillStyle = "rgba(176,194,220,0.22)";
          ctx.fill();
          ctx.beginPath();
          ctx.ellipse(px - br * S * 0.1, py - br * S * 0.08, br * S * 0.8, br * S * 0.42, 0, 0, TAU);
          ctx.fillStyle = "rgba(255,255,255,0.7)";
          ctx.fill();
        }
      }
    }
  }
  // groomed piste between the fences
  if (opts.texture !== false) corduroy(ctx, V.x, V.y, V.w, V.h, S, V.left, -fx, fx);
  // broad terrain shading down the slope, sampled every 1.45 m of world Y
  const sg = ctx.createLinearGradient(0, V.y, 0, V.y + V.h);
  const span = bottom - top;
  sg.addColorStop(0, terrainShade(top, seed));
  for (let k = Math.floor(top / 1.45) + 1; k * 1.45 < bottom; k += 1) {
    sg.addColorStop((k * 1.45 - top) / span, terrainShade(k * 1.45, seed));
  }
  sg.addColorStop(1, terrainShade(bottom, seed));
  ctx.fillStyle = sg;
  ctx.fillRect(V.sx(-fx), V.y, 2 * fx * S, V.h);
  // rolls: lit uphill face, shaded downhill face
  for (const roll of slalomRolls) {
    const y0 = roll.y - roll.length / 2;
    const y1 = roll.y + roll.length / 2;
    if (y1 < top || y0 > bottom) continue;
    const a = ctx.createLinearGradient(0, V.sy(y0), 0, V.sy(roll.y));
    a.addColorStop(0, "rgba(255,255,255,0)");
    a.addColorStop(1, "rgba(255,255,255,0.75)");
    ctx.fillStyle = a;
    ctx.fillRect(V.sx(-fx), V.sy(y0), 2 * fx * S, (roll.y - y0) * S);
    const b = ctx.createLinearGradient(0, V.sy(roll.y), 0, V.sy(y1));
    b.addColorStop(0, "rgba(140,164,200,0.22)");
    b.addColorStop(1, "rgba(140,164,200,0)");
    ctx.fillStyle = b;
    ctx.fillRect(V.sx(-fx), V.sy(roll.y), 2 * fx * S, (y1 - roll.y) * S);
  }
  // lane dye lines and the dotted centre divider
  if (opts.lanes !== false) {
    ctx.lineCap = "butt";
    strokeLine(ctx, [[V.sx(-DYE_X), V.y], [V.sx(-DYE_X), V.y + V.h]], Math.max(1, 0.12 * S), rgba(colors.red.tint, 0.42));
    strokeLine(ctx, [[V.sx(DYE_X), V.y], [V.sx(DYE_X), V.y + V.h]], Math.max(1, 0.12 * S), rgba(colors.blue.tint, 0.42));
    const dot = Math.max(0.8, 0.075 * S);
    ctx.fillStyle = rgba(colors.navy, 0.32);
    for (let d = Math.floor(top / 1.2); d * 1.2 <= bottom + 1; d += 1) {
      ctx.beginPath();
      ctx.arc(V.sx(0), V.sy(d * 1.2), dot, 0, TAU);
      ctx.fill();
    }
  }
  // beyond the fences: trees and a few spectators
  const things: SlopeThing[] = [];
  for (const sd of [-1, 1]) {
    for (let j = Math.floor((top - 4) / 2.4); j <= Math.ceil((bottom + 9) / 2.4); j += 1) {
      const cy = j * 2.4;
      if (opts.trees !== false) {
        for (let t = 0; t < 2; t += 1) {
          if (hash(j, t + (sd > 0 ? 70 : 20), seed) > 0.72) continue;
          const tx = sd * (fx + 2.6 + hash(j, t + 5, seed + (sd > 0 ? 3 : 1)) * 12);
          const ty = cy + hash(j, t + 9, seed + 2) * 2.4;
          const th = 6 + hash(t, j, seed + 6) * 5;
          things.push({ tree: true, x: tx, y: ty, h: th, sd: hash(j, t, seed + 8) });
        }
      }
      const crowd = crowdAt(cy);
      if (crowd > 0 && hash(j, sd > 0 ? 91 : 31, seed) < crowd) {
        const n = 1 + Math.floor(hash(j, 4, seed + 12) * 3);
        for (let q = 0; q < n; q += 1) {
          things.push({
            tree: false,
            x: sd * (fx + 0.85 + hash(j, q + 40, seed) * 1.3),
            y: cy + q * 0.62 + hash(j, q, seed + 5) * 0.4,
            h: 0,
            sd: j * 7 + q,
          });
        }
      }
    }
  }
  things.sort((p, q) => p.y - q.y);
  for (const ob of things) {
    const px = V.sx(ob.x);
    const py = V.sy(ob.y);
    if (ob.tree) {
      if (px < V.x - ob.h * 0.6 * S || px > V.x + V.w + ob.h * 0.6 * S) continue;
      drawSlalomTree(ctx, px, py, {
        scale: S,
        h: ob.h,
        seed: Math.floor(ob.sd * 1000),
        persp: V.persp(ob.x) * 0.7,
        snow: 0.55 + ob.sd * 0.4,
      });
    } else {
      if (px < V.x - 2 * S || px > V.x + V.w + 2 * S) continue;
      drawPerson(ctx, px, py, {
        scale: S,
        seed: ob.sd + seed * 13,
        persp: V.persp(ob.x),
        arms: hash(ob.sd, 2, seed) > 0.75 ? "cheer" : "down",
        t: hash(ob.sd, 3, seed),
      });
    }
  }
  // B-net fences
  if (opts.fences !== false) {
    const fy0 = top - 3;
    const fy1 = bottom + 3;
    for (const side of [-fx, fx]) {
      drawSlalomFence(ctx, V.sx(side), V.sy(fy0), V.sx(side), V.sy(fy1), {
        scale: S,
        lean: [V.persp(side), -VZ],
        phase: fy0,
      });
    }
  }
  ctx.restore();
}

// Keeps unused-helper lint quiet for the shade/rgb pair other modules may
// want for matching UI tints.
export const slalomTint = { shade, rgb, rgba };
