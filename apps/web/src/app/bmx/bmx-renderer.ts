import {
  BMX_FINISH_X as FINISH_X,
  bmxModes,
  bmxRoster as ROSTER,
  bmxSections as SECTIONS,
  getBmxBank,
  getBmxBankEnvelope,
  getBmxCadenceState,
  getBmxGateFrame,
  getBmxGroundHeight,
  getBmxTrackHeight,
  sampleBmxFrame,
  type BmxRace,
  type BmxRaceEvent,
  type BmxRiderFrame,
} from "@bk-games/shared/src/bmx-local";

import type { BmxSound } from "./bmx-audio";
import {
  CALL,
  MANUAL_TICK_PRI,
  ORD,
  TICK_COL,
  TICK_PRI,
  evText,
  getBmxStandings,
  isBmxManualTold,
  type BmxTextEvent,
  type BmxTone,
} from "./bmx-commentary";

// The BK BMX broadcast feed: the dusk track in a 2.5D side view, the start
// gate, eight riders who can crash, and the timing graphics over it. It draws
// what the scene says; the race, its timing, and every slow-motion and
// fast-forward moment come from the device's settled race and its playback
// plan. It only fires the race's events as they pass on screen, for the
// commentary bar, the callouts over the riders, the dust, the crash camera,
// and the crowd.

export type BmxScenePhase = "idle" | "cadence" | "race" | "result";

export type BmxSceneBet = {
  riderId: number;
  // Points staked (0 = watching only) and paid back on a win.
  amount: number;
  payout: number;
  won: boolean;
};

export type BmxScene = {
  phase: BmxScenePhase;
  // The race on screen, run with its frames; null only when idle with no
  // race yet.
  race: BmxRace | null;
  // Gates drawn while idle (from 1, roster order).
  lanes: readonly number[];
  raceNo: number;
  // The rider highlighted.
  pick: number | null;
  // The bet on the result board's last line.
  bet: BmxSceneBet | null;
  // Seconds since the gate call began (cadence).
  cadenceElapsed: number;
  // The short gate call of a replay.
  fast: boolean;
  // Race time on screen (race and result).
  t: number;
  // Race seconds per wall second now: 1, 0.3 in slow motion, 3 in the
  // fast-forward.
  rate: number;
  photo: boolean;
  showResult: boolean;
  // Changes on every new run of a race (a new race or a replay).
  runId: number;
};

export type BmxRendererOptions = {
  // CSS font families: the condensed display face and the Korean UI face.
  displayFont: string;
  uiFont: string;
  sound: BmxSound | null;
};

export type BmxRenderer = {
  render(scene: BmxScene, nowMs: number): void;
  setSound(sound: BmxSound | null): void;
  destroy(): void;
};

type Point = [number, number, number];

type Callout = {
  id: number;
  label: string;
  color: string;
  t0: number;
  stack: number;
  // A manual's callout: smaller, and gone sooner.
  small: boolean;
};

type Particle = {
  x: number;
  d: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  r: number;
  col: string;
};

type Pip = { id: number; t0: number; until: number; cx: number | null };

type ContactGroup = { t: number; sec: string | undefined; ids: number[] };

type TickerFit = { maxW: number; fs: number; rows: string[]; w: number };

type TickerLine = {
  text: string;
  kind: BmxTone;
  grp: ContactGroup | null;
  pri: number;
  t0: number;
  fit: TickerFit | null;
};

const TAU = Math.PI * 2;
const M_GATE = bmxModes.gate;
const M_RIDE = bmxModes.ride;
const M_AIR = bmxModes.air;
const M_CRASH = bmxModes.crash;
const M_DOWN = bmxModes.down;
const M_REMOUNT = bmxModes.remount;
const M_FIN = bmxModes.finished;
const M_DNF = bmxModes.dnf;

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const smooth = (u: number) => {
  const v = clamp(u, 0, 1);
  return v * v * (3 - 2 * v);
};
const fmt = (n: number) => Math.round(n).toLocaleString("ko-KR");
const hAt = getBmxTrackHeight;
const bank = getBmxBank;
const bankEnv = getBmxBankEnvelope;
const groundY = getBmxGroundHeight;
const BERMS = SECTIONS.filter((section) => section.kind === "berm");

function seeded(seed: number) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

// The dirt palette, dark to light.
const DIRT: string[] = [];
for (let i = 0; i < 24; i += 1) {
  const k = i / 23;
  const a = [104, 58, 34];
  const b = [228, 160, 104];
  DIRT.push("rgb(" + a.map((v, n) => Math.round(lerp(v, b[n], k))).join(",") + ")");
}
function dirt(L: number) {
  return DIRT[clamp(Math.round(L * 23), 0, 23)];
}

const BANNERS = ["BK BMX", "BK GAMES", "GATE DROP", "BK BMX", "HOLESHOT", "BK GAMES"];
const BCOL = [
  ["#c8272e", "#fff"],
  ["#0b3b73", "#fff"],
  ["#f7efe2", "#111827"],
];

function shade(hex: string, k: number) {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  const f = (v: number) => Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k);
  return "rgb(" + f(r) + "," + f(g) + "," + f(b) + ")";
}

type RiderColors = { c: string; dark: string; light: string };
const RC: RiderColors[] = ROSTER.map((R) => ({
  c: R.color,
  dark: shade(R.color, -0.35),
  light: shade(R.color, 0.25),
}));

type V2 = [number, number];

// ---------- rider drawing (rider space: meters, y up, the rear wheel's
// contact patch at the origin) ----------
function ik(a: V2, c: V2, l1: number, l2: number, dir: number): V2 {
  const dx = c[0] - a[0];
  const dy = c[1] - a[1];
  const d = clamp(Math.hypot(dx, dy), Math.abs(l1 - l2) + 1e-3, l1 + l2 - 1e-3);
  const base = Math.atan2(dy, dx);
  const ang = Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1));
  return [a[0] + l1 * Math.cos(base + dir * ang), a[1] + l1 * Math.sin(base + dir * ang)];
}

function seg(c: CanvasRenderingContext2D, a: V2, b: V2, w: number, col: string) {
  c.strokeStyle = col;
  c.lineWidth = w;
  c.beginPath();
  c.moveTo(a[0], a[1]);
  c.lineTo(b[0], b[1]);
  c.stroke();
}

function wheel(c: CanvasRenderingContext2D, wx: number, wa: number) {
  const r = 0.255;
  c.lineWidth = 0.055;
  c.strokeStyle = "#101116";
  c.beginPath();
  c.arc(wx, r, r - 0.028, 0, TAU);
  c.stroke();
  c.lineWidth = 0.014;
  c.strokeStyle = "#8f98ab";
  c.beginPath();
  c.arc(wx, r, r - 0.062, 0, TAU);
  c.stroke();
  c.lineWidth = 0.009;
  c.strokeStyle = "rgba(205,212,226,.6)";
  c.beginPath();
  for (let k = 0; k < 3; k += 1) {
    const a = wa + (k * Math.PI) / 3;
    const rr = r - 0.065;
    c.moveTo(wx + Math.cos(a) * rr, r + Math.sin(a) * rr);
    c.lineTo(wx - Math.cos(a) * rr, r - Math.sin(a) * rr);
  }
  c.stroke();
  c.fillStyle = "#cfd5e0";
  c.beginPath();
  c.arc(wx, r, 0.03, 0, TAU);
  c.fill();
}

function bike(c: CanvasRenderingContext2D, wa: number, crank: number, col: string) {
  wheel(c, -0.5, wa);
  wheel(c, 0.5, wa);
  c.lineJoin = "round";
  c.lineCap = "round";
  c.strokeStyle = col;
  c.lineWidth = 0.045;
  c.beginPath();
  c.moveTo(-0.5, 0.255);
  c.lineTo(-0.06, 0.3);
  c.lineTo(0.41, 0.6);
  c.lineTo(0.37, 0.7);
  c.lineTo(-0.27, 0.61);
  c.lineTo(-0.06, 0.3);
  c.moveTo(-0.27, 0.61);
  c.lineTo(-0.5, 0.255);
  c.stroke();
  seg(c, [0.41, 0.6], [0.5, 0.255], 0.035, "#cdd3de");
  c.strokeStyle = "#262a33";
  c.lineWidth = 0.03;
  c.beginPath();
  c.moveTo(0.37, 0.7);
  c.lineTo(0.34, 0.93);
  c.lineTo(0.27, 0.94);
  c.stroke();
  seg(c, [-0.4, 0.645], [-0.2, 0.665], 0.055, "#17191f");
  c.fillStyle = "#f4f1e6";
  c.fillRect(0.36, 0.73, 0.06, 0.17);
  const L = 0.17;
  const bx = -0.06;
  const by = 0.3;
  c.lineWidth = 0.018;
  c.strokeStyle = "#a3aab8";
  c.beginPath();
  c.arc(bx, by, 0.065, 0, TAU);
  c.stroke();
  seg(
    c,
    [bx + Math.cos(crank) * L, by + Math.sin(crank) * L],
    [bx - Math.cos(crank) * L, by - Math.sin(crank) * L],
    0.032,
    "#9aa2b1",
  );
}

function helmet(c: CanvasRenderingContext2D, h: V2, col: string, dark: string, tilt: number) {
  c.save();
  c.translate(h[0], h[1]);
  c.rotate(tilt);
  c.fillStyle = col;
  c.beginPath();
  c.ellipse(0, 0, 0.15, 0.137, 0, 0, TAU);
  c.fill();
  c.beginPath();
  c.moveTo(0.0, -0.06);
  c.quadraticCurveTo(0.18, -0.07, 0.17, -0.135);
  c.lineTo(0.03, -0.15);
  c.closePath();
  c.fill();
  c.fillStyle = dark;
  c.beginPath();
  c.moveTo(0.04, 0.115);
  c.lineTo(0.23, 0.085);
  c.lineTo(0.19, 0.045);
  c.lineTo(0.05, 0.07);
  c.closePath();
  c.fill();
  c.fillStyle = "#101217";
  c.fillRect(0.05, -0.03, 0.13, 0.075);
  c.fillStyle = "rgba(150,225,255,.9)";
  c.fillRect(0.1, -0.012, 0.07, 0.042);
  c.strokeStyle = "rgba(255,255,255,.85)";
  c.lineWidth = 0.022;
  c.beginPath();
  c.arc(-0.01, 0.0, 0.105, 1.35, 2.75);
  c.stroke();
  c.restore();
}

function shoe(c: CanvasRenderingContext2D, p: V2) {
  c.fillStyle = "#0d0f14";
  c.beginPath();
  c.ellipse(p[0] + 0.03, p[1] + 0.02, 0.085, 0.035, 0, 0, TAU);
  c.fill();
}

type Pose = { pn: V2; pf: V2; hip: V2; sh: V2; hand: V2; head: V2; kn: V2; kf: V2; el: V2 };

function riderPose(crank: number, comp: number, lean: number, bob: number): Pose {
  const bx = -0.06;
  const by = 0.3;
  const L = 0.17;
  const pn: V2 = [bx + Math.cos(crank) * L, by + Math.sin(crank) * L + 0.02];
  const pf: V2 = [bx - Math.cos(crank) * L, by - Math.sin(crank) * L + 0.02];
  const hip: V2 = [-0.17 - 0.05 * comp - lean * 0.16, 1.0 + 0.13 * comp + bob - lean * 0.05];
  const sh: V2 = [hip[0] + 0.33 - lean * 0.1, hip[1] + 0.36 - 0.03 * comp];
  const hand: V2 = [0.3, 0.935];
  return {
    pn,
    pf,
    hip,
    sh,
    hand,
    head: [sh[0] + 0.13, sh[1] + 0.2],
    kn: ik(hip, pn, 0.47, 0.46, 1),
    kf: ik(hip, pf, 0.47, 0.46, 1),
    el: ik(sh, hand, 0.31, 0.3, -1),
  };
}

function drawUpright(
  c: CanvasRenderingContext2D,
  rc: RiderColors,
  f: BmxRiderFrame,
  wa: number,
  opts: { lean: number; whip: number; stumble: number; slip: boolean; man: number },
) {
  const comp = clamp(f.pose, -1, 1);
  const bob = f.mode === M_RIDE ? Math.sin(f.crank * 2) * 0.018 : 0;
  const p = riderPose(f.crank, comp, opts.lean || 0, bob);
  const whip = opts.whip || 0;
  if (opts.slip) {
    // feet came off the pedals at the gate: legs dangle while the cranks
    // spin free
    p.pn = [0.06, 0.12];
    p.pf = [-0.32, 0.14];
    p.kn = ik(p.hip, p.pn, 0.47, 0.46, 1);
    p.kf = ik(p.hip, p.pf, 0.47, 0.46, 1);
  } else if ((opts.stumble || 0) > 0.35) {
    // a dab: the front foot comes off to catch the bike
    p.pn = [0.27, 0.2];
    p.kn = ik(p.hip, p.pn, 0.47, 0.46, 1);
  } else if (opts.man) {
    // manual: hips back and down over the rear axle, torso up, arms almost
    // straight to the bars
    const m = opts.man;
    p.hip = [p.hip[0] - 0.12 * m, p.hip[1] - 0.06 * m];
    p.sh = [p.hip[0] + 0.33 - 0.13 * m, p.hip[1] + 0.37];
    p.head = [p.sh[0] + 0.13, p.sh[1] + 0.2];
    p.kn = ik(p.hip, p.pn, 0.47, 0.46, 1);
    p.kf = ik(p.hip, p.pf, 0.47, 0.46, 1);
    p.el = ik(p.sh, p.hand, 0.31, 0.3, -1);
  }
  seg(c, p.hip, p.kf, 0.12, "#191c26");
  seg(c, p.kf, p.pf, 0.1, "#191c26");
  shoe(c, p.pf);
  seg(c, p.sh, ik(p.sh, [p.hand[0] - 0.02, p.hand[1] + 0.01], 0.31, 0.3, -1), 0.085, rc.dark);
  if (whip) {
    c.save();
    c.translate(0, 0.4);
    c.rotate(-0.32 * whip);
    c.scale(1 - 0.42 * whip, 1);
    c.translate(0, -0.4);
    bike(c, wa, f.crank, "#e9edf3");
    c.restore();
  } else bike(c, wa, f.crank, "#e9edf3");
  seg(c, p.hip, p.kn, 0.125, "#262b38");
  seg(c, p.kn, p.pn, 0.105, "#262b38");
  shoe(c, p.pn);
  c.lineCap = "round";
  seg(c, p.hip, p.sh, 0.22, rc.c);
  seg(c, [p.hip[0] + 0.05, p.hip[1] + 0.12], [p.sh[0] - 0.02, p.sh[1] - 0.04], 0.05, rc.light);
  seg(c, p.sh, p.el, 0.09, rc.c);
  seg(c, p.el, p.hand, 0.08, rc.c);
  c.fillStyle = "#14161c";
  c.beginPath();
  c.arc(p.hand[0], p.hand[1], 0.045, 0, TAU);
  c.fill();
  helmet(c, p.head, rc.c, rc.dark, -0.12);
}

function drawLying(c: CanvasRenderingContext2D, rc: RiderColors, f: BmxRiderFrame, wa: number, dim: boolean) {
  c.save();
  if (dim) c.globalAlpha = 0.75;
  c.save();
  c.translate(0.62, 0.06);
  c.scale(1, 0.3);
  c.rotate(0.05);
  c.translate(0, -0.1);
  bike(c, wa, 0.6, "#e9edf3");
  c.restore();
  const dir = Math.cos(f.aux) >= 0 ? 1 : -1;
  c.save();
  c.scale(dir, 1);
  seg(c, [-0.55, 0.14], [-0.85, 0.36], 0.12, "#262b38");
  seg(c, [-0.85, 0.36], [-1.12, 0.1], 0.1, "#262b38");
  seg(c, [-0.55, 0.14], [-0.95, 0.22], 0.12, "#191c26");
  seg(c, [-0.55, 0.14], [0.02, 0.15], 0.22, rc.c);
  seg(c, [0.0, 0.16], [0.2, 0.42], 0.085, rc.c);
  helmet(c, [0.18, 0.15], rc.c, rc.dark, -1.45);
  c.restore();
  c.restore();
}

function drawTumble(c: CanvasRenderingContext2D, rc: RiderColors, f: BmxRiderFrame, wa: number) {
  c.save();
  c.translate(0.2, 0.42);
  c.rotate(f.pose);
  c.translate(0, -0.35);
  bike(c, wa, 0.6, "#e9edf3");
  c.restore();
  c.save();
  c.translate(-0.15, 0.6);
  c.rotate(f.aux);
  seg(c, [0, 0], [0.32, -0.32], 0.12, "#262b38");
  seg(c, [0.32, -0.32], [0.18, -0.68], 0.1, "#262b38");
  seg(c, [0, 0], [-0.3, -0.38], 0.12, "#191c26");
  seg(c, [-0.3, -0.38], [-0.2, -0.74], 0.1, "#191c26");
  seg(c, [0, 0], [0, 0.48], 0.22, rc.c);
  seg(c, [0, 0.44], [0.36, 0.62], 0.085, rc.c);
  seg(c, [0, 0.44], [-0.32, 0.66], 0.085, rc.dark);
  helmet(c, [0.03, 0.66], rc.c, rc.dark, -0.1);
  c.restore();
}

export function createBmxRenderer(
  view: HTMLCanvasElement,
  profile: HTMLCanvasElement | null,
  options: BmxRendererOptions,
): BmxRenderer {
  const FONT_D = options.displayFont;
  const FONT_UI = options.uiFont;
  let sound = options.sound;
  const mainCtx = view.getContext("2d");
  if (!mainCtx) {
    return { render() {}, setSound() {}, destroy() {} };
  }
  let ctx: CanvasRenderingContext2D = mainCtx;
  const pctx = profile ? profile.getContext("2d") : null;
  let W = 0;
  let H = 0;
  let DPR = 1;
  let PW = 0;
  let PH = 0;
  const geo = { top: 0, band: 0, horizon: 0 };
  const cam = { x: 3.8, ppm: 30, yOff: 50, snap: true };
  let skyC: HTMLCanvasElement | null = null;
  let farC: HTMLCanvasElement | null = null;
  let standC: HTMLCanvasElement | null = null;
  let sized = false;

  // What the current frame draws.
  let sc: BmxScene = {
    phase: "idle",
    race: null,
    lanes: [1, 2, 3, 4, 5, 6, 7, 8],
    raceNo: 1,
    pick: null,
    bet: null,
    cadenceElapsed: 0,
    fast: false,
    t: 0,
    rate: 1,
    photo: false,
    showResult: false,
    runId: -1,
  };
  let lights = 0;
  let focus: { id: number; until: number } | null = null;
  const callouts: Callout[] = [];
  const parts: Particle[] = [];
  let prevModes: number[] | null = null;
  let curRiders: BmxRiderFrame[] | null = null;
  let lastNow = 0;
  let runId = -1;
  let lastT = 0;
  let evIdx = 0;
  let lastElapsed = 0;

  function offscreen(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(w * DPR));
    c.height = Math.max(1, Math.round(h * DPR));
    const g = c.getContext("2d") as CanvasRenderingContext2D;
    g.setTransform(DPR, 0, 0, DPR, 0, 0);
    return [c, g];
  }

  function resize() {
    const r = view.getBoundingClientRect();
    DPR = Math.min(2, window.devicePixelRatio || 1);
    W = Math.max(200, r.width);
    H = Math.max(150, r.height);
    view.width = Math.round(W * DPR);
    view.height = Math.round(H * DPR);
    if (profile) {
      const q = profile.getBoundingClientRect();
      PW = Math.max(100, q.width);
      PH = Math.max(40, q.height);
      profile.width = Math.round(PW * DPR);
      profile.height = Math.round(PH * DPR);
    }
    geo.top = H * 0.6;
    geo.band = H * 0.19;
    geo.horizon = geo.top - geo.band * 1.1;
    buildBackdrop();
    cam.snap = true;
    sized = true;
  }

  function buildBackdrop() {
    let g: CanvasRenderingContext2D;
    [skyC, g] = offscreen(W, H);
    const sk = g.createLinearGradient(0, 0, 0, geo.horizon + 40);
    sk.addColorStop(0, "#151d3b");
    sk.addColorStop(0.45, "#36386a");
    sk.addColorStop(0.78, "#8c4e78");
    sk.addColorStop(1, "#f19a68");
    g.fillStyle = sk;
    g.fillRect(0, 0, W, H);
    const rnd = seeded(7);
    for (let i = 0; i < 70; i += 1) {
      const y = rnd() * geo.horizon * 0.55;
      g.fillStyle = "rgba(255,255,255," + (0.25 + rnd() * 0.55) * (1 - y / (geo.horizon * 0.6)) + ")";
      g.fillRect(rnd() * W, y, 1.4, 1.4);
    }
    const sun = g.createRadialGradient(W * 0.22, geo.horizon + 10, 2, W * 0.22, geo.horizon + 10, H * 0.45);
    sun.addColorStop(0, "rgba(255,214,150,.75)");
    sun.addColorStop(0.3, "rgba(255,160,110,.25)");
    sun.addColorStop(1, "rgba(255,140,100,0)");
    g.fillStyle = sun;
    g.fillRect(0, 0, W, H);
    // far hills tile
    const TW = Math.max(900, Math.ceil(W));
    [farC, g] = offscreen(TW, H);
    const hg = g;
    const r2 = seeded(19);
    const hill = (base: number, amp: number, col: string, n: number) => {
      hg.fillStyle = col;
      hg.beginPath();
      hg.moveTo(0, H);
      for (let i = 0; i <= n; i += 1) {
        const x = (i / n) * TW;
        const y = base - amp * (0.5 + 0.5 * Math.sin(i * 1.7 + r2() * 0.8)) * (0.6 + 0.4 * r2());
        hg.lineTo(x, i === n ? base - amp * 0.5 : y);
      }
      hg.lineTo(TW, H);
      hg.closePath();
      hg.fill();
    };
    hill(geo.horizon - 8, geo.band * 0.9, "#5b4579", 9);
    hill(geo.horizon + 2, geo.band * 0.55, "#3b3158", 13);
    // stands tile
    const SW = Math.max(1100, Math.ceil(W * 1.2));
    [standC, g] = offscreen(SW, H);
    const r3 = seeded(41);
    const sb = geo.horizon + geo.band * 0.15;
    const stH = geo.band * 0.95;
    const segs = [
      [0.02, 0.38],
      [0.46, 0.92],
    ];
    for (const [a, b] of segs) {
      const x0 = a * SW;
      const x1 = b * SW;
      g.fillStyle = "#1d2240";
      g.beginPath();
      g.moveTo(x0, sb);
      g.lineTo(x0 + 10, sb - stH);
      g.lineTo(x1 - 10, sb - stH);
      g.lineTo(x1, sb);
      g.closePath();
      g.fill();
      g.fillStyle = "#2a3158";
      g.fillRect(x0 + 6, sb - stH - 6, x1 - x0 - 12, 6);
      const rows = 6;
      for (let rr = 0; rr < rows; rr += 1) {
        const y = sb - stH + 8 + rr * ((stH - 12) / rows);
        for (let x = x0 + 14; x < x1 - 14; x += 4.2) {
          if (r3() < 0.12) continue;
          const hue = [
            [236, 92, 92],
            [250, 205, 90],
            [120, 170, 240],
            [235, 235, 235],
            [90, 200, 160],
            [200, 120, 220],
          ][Math.floor(r3() * 6)];
          g.fillStyle = "rgba(" + hue.join(",") + "," + (0.35 + r3() * 0.35) + ")";
          g.fillRect(x, y + r3() * 1.5, 2.6, 2.6);
        }
      }
    }
    for (const lx of [0.42, 0.97]) {
      const x = lx * SW;
      g.strokeStyle = "#141a33";
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(x, sb);
      g.lineTo(x, sb - stH * 2.3);
      g.stroke();
      const hy = sb - stH * 2.3;
      const gl = g.createRadialGradient(x, hy, 2, x, hy, stH * 1.6);
      gl.addColorStop(0, "rgba(255,246,214,.55)");
      gl.addColorStop(1, "rgba(255,240,200,0)");
      g.fillStyle = gl;
      g.fillRect(x - stH * 1.6, hy - stH * 1.6, stH * 3.2, stH * 3.2);
      g.fillStyle = "#fff6d8";
      g.fillRect(x - 13, hy - 6, 26, 9);
    }
  }

  function sOf(d: number) {
    return 0.8 + 0.2 * d;
  }
  function P(x: number, d: number, y: number): Point {
    const s = sOf(d) * cam.ppm;
    return [W * 0.5 + (x - cam.x) * s, geo.top + d * geo.band + cam.yOff - y * s, s];
  }

  // ---------- scene ----------
  function drawBackdrop() {
    if (!skyC || !farC || !standC) return;
    ctx.drawImage(skyC, 0, 0, W, H);
    const tile = (c: HTMLCanvasElement, par: number, yShift: number) => {
      const tw = c.width / DPR;
      let ox = -((cam.x * cam.ppm * par) % tw);
      if (ox > 0) ox -= tw;
      for (let x = ox; x < W; x += tw) ctx.drawImage(c, x, yShift, tw, c.height / DPR);
    };
    tile(farC, 0.05, cam.yOff * 0.15);
    tile(standC, 0.22, cam.yOff * 0.35);
  }

  function drawTrack(xa: number, xb: number) {
    const STEP = cam.ppm > 26 ? 0.3 : 0.45;
    const x0 = Math.floor(xa / STEP) * STEP;
    const x1 = xb;
    // back infield
    const fb = P(cam.x, -0.5, 0);
    const bb = P(cam.x, 0, 0);
    const gg = ctx.createLinearGradient(0, fb[1] - 10, 0, bb[1] + 20);
    gg.addColorStop(0, "#24412f");
    gg.addColorStop(1, "#2f5a3b");
    ctx.fillStyle = gg;
    ctx.fillRect(0, fb[1] - 8, W, bb[1] - fb[1] + 40);
    drawFence(x0, x1);
    drawSigns(x0, x1);
    // front infield
    const fr = P(cam.x, 1, -0.9);
    const ig = ctx.createLinearGradient(0, fr[1], 0, H);
    ig.addColorStop(0, "#2c5236");
    ig.addColorStop(1, "#1b3424");
    ctx.fillStyle = ig;
    ctx.fillRect(0, fr[1] - 2, W, H - fr[1] + 2);
    const xs: number[] = [];
    const hs: number[] = [];
    for (let x = x0; x <= x1 + 1e-6; x += STEP) {
      xs.push(x);
      hs.push(hAt(x));
    }
    // base fill under the shaded quads, so anti-aliased seams between quads
    // never show the backdrop
    const back = xs.map((x, i) => P(x, 0, hs[i] + bank(x, 0)));
    const front = xs.map((x, i) => P(x, 1, hs[i] + bank(x, 1)));
    ctx.fillStyle = dirt(0.5);
    ctx.beginPath();
    back.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
    for (let i = front.length - 1; i >= 0; i -= 1) ctx.lineTo(front[i][0], front[i][1]);
    ctx.closePath();
    ctx.fill();
    // top surface
    for (let i = 0; i < xs.length - 1; i += 1) {
      const xa2 = xs[i];
      const xb2 = xs[i + 1];
      const banked = bankEnv(xa2) > 0 || bankEnv(xb2) > 0;
      const strips = banked ? 6 : 1;
      const slope = (hs[i + 1] - hs[i]) / STEP;
      const groove = Math.floor(xa2 / 1.5) & 1 ? 0.025 : 0;
      for (let k = 0; k < strips; k += 1) {
        const d0 = k / strips;
        const d1 = (k + 1) / strips;
        const ba0 = banked ? bank(xa2, d0) : 0;
        const ba1 = banked ? bank(xa2, d1) : 0;
        const bb0 = banked ? bank(xb2, d0) : 0;
        const bb1 = banked ? bank(xb2, d1) : 0;
        const p1 = P(xa2, d0, hs[i] + ba0);
        const p2 = P(xb2, d0, hs[i + 1] + bb0);
        const p3 = P(xb2, d1, hs[i + 1] + bb1);
        const p4 = P(xa2, d1, hs[i] + ba1);
        const tilt = (ba0 - ba1) * strips;
        const L =
          0.52 +
          clamp(slope * 0.5, -0.36, 0.36) +
          clamp(tilt * 0.05, -0.12, 0.2) +
          groove -
          (1 - (d0 + d1) / 2) * 0.06;
        const col = xa2 < -2.5 ? (Math.floor(xa2 / 0.6) & 1 ? "#59627d" : "#4f5772") : dirt(L);
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.moveTo(p1[0], p1[1]);
        ctx.lineTo(p2[0] + 0.6, p2[1]);
        ctx.lineTo(p3[0] + 0.6, p3[1]);
        ctx.lineTo(p4[0], p4[1]);
        ctx.closePath();
        ctx.fill();
      }
    }
    // tyre lines
    ctx.lineWidth = 1.2;
    for (const d of [0.2, 0.46, 0.73]) {
      ctx.strokeStyle = "rgba(70,36,18,.22)";
      ctx.beginPath();
      for (let i = 0; i < xs.length; i += 1) {
        const p = P(xs[i], d, hs[i] + bank(xs[i], d));
        if (i) ctx.lineTo(p[0], p[1]);
        else ctx.moveTo(p[0], p[1]);
      }
      ctx.stroke();
    }
    // back edge line
    ctx.strokeStyle = "rgba(60,30,14,.55)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 0; i < xs.length; i += 1) {
      const p = P(xs[i], 0, hs[i] + bank(xs[i], 0));
      if (i) ctx.lineTo(p[0], p[1]);
      else ctx.moveTo(p[0], p[1]);
    }
    ctx.stroke();
    // start lanes
    if (x0 < 18) {
      ctx.strokeStyle = "rgba(255,255,255,.55)";
      ctx.lineWidth = 1.2;
      for (let k = 0; k <= 8; k += 1) {
        const d = k / 8;
        ctx.beginPath();
        const from = Math.max(x0, -2.5);
        for (let x = from; x <= Math.min(16, x1); x += 0.5) {
          const p = P(x, d, hAt(x));
          if (x === from) ctx.moveTo(p[0], p[1]);
          else ctx.lineTo(p[0], p[1]);
        }
        ctx.stroke();
      }
    }
    // finish checker
    if (x0 < FINISH_X + 1 && x1 > FINISH_X - 1) {
      for (let k = 0; k < 10; k += 1) {
        for (let m = 0; m < 2; m += 1) {
          const d0 = k / 10;
          const d1 = (k + 1) / 10;
          const xa3 = FINISH_X - 0.5 + m * 0.5;
          const xb3 = xa3 + 0.5;
          const p1 = P(xa3, d0, 0);
          const p2 = P(xb3, d0, 0);
          const p3 = P(xb3, d1, 0);
          const p4 = P(xa3, d1, 0);
          ctx.fillStyle = (k + m) & 1 ? "#f7f4ea" : "#151821";
          ctx.beginPath();
          ctx.moveTo(p1[0], p1[1]);
          ctx.lineTo(p2[0], p2[1]);
          ctx.lineTo(p3[0], p3[1]);
          ctx.lineTo(p4[0], p4[1]);
          ctx.closePath();
          ctx.fill();
        }
      }
    }
    // front face
    const ff = P(cam.x, 1, 0);
    const fg = ctx.createLinearGradient(0, ff[1] - 3 * cam.ppm, 0, ff[1] + 1 * cam.ppm);
    fg.addColorStop(0, "#9a5a31");
    fg.addColorStop(1, "#4f2c18");
    ctx.fillStyle = fg;
    let fi = xs.findIndex((x) => x >= -2.5);
    if (fi < 0) fi = xs.length - 1;
    ctx.beginPath();
    for (let i = fi; i < xs.length; i += 1) {
      const p = P(xs[i], 1, hs[i] + bank(xs[i], 1));
      if (i > fi) ctx.lineTo(p[0], p[1]);
      else ctx.moveTo(p[0], p[1]);
    }
    const e1 = P(xs[xs.length - 1], 1, -0.9);
    const e0 = P(xs[fi], 1, -0.9);
    ctx.lineTo(e1[0], e1[1]);
    ctx.lineTo(e0[0], e0[1]);
    ctx.closePath();
    ctx.fill();
    for (const [off, a] of [
      [0.35, 0.22],
      [0.7, 0.16],
    ]) {
      ctx.strokeStyle = "rgba(40,20,10," + a + ")";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let i = fi; i < xs.length; i += 1) {
        const p = P(xs[i], 1, (hs[i] + bank(xs[i], 1)) * (1 - off * 0.4) - off);
        if (i > fi) ctx.lineTo(p[0], p[1]);
        else ctx.moveTo(p[0], p[1]);
      }
      ctx.stroke();
    }
    ctx.strokeStyle = "rgba(255,214,160,.55)";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let i = 0; i < xs.length; i += 1) {
      const p = P(xs[i], 1, hs[i] + bank(xs[i], 1));
      if (i) ctx.lineTo(p[0], p[1]);
      else ctx.moveTo(p[0], p[1]);
    }
    ctx.stroke();
    // berm poles on the outside edge
    for (let bi = 0; bi < 3; bi += 1) {
      const B = BERMS[bi];
      if (B.b < x0 || B.a > x1) continue;
      const d = B.inside === 1 ? 0 : 1;
      for (let x = B.a + 3; x < B.b - 2; x += 3) {
        if (x < x0 || x > x1) continue;
        const h = hAt(x) + bank(x, d);
        const p = P(x, d + (d ? 0.03 : -0.03), h);
        const q = P(x, d + (d ? 0.03 : -0.03), h + 1.1);
        ctx.strokeStyle = "#f2f2f2";
        ctx.lineWidth = Math.max(1.2, p[2] * 0.06);
        ctx.beginPath();
        ctx.moveTo(p[0], p[1]);
        ctx.lineTo(q[0], q[1]);
        ctx.stroke();
        ctx.fillStyle = ((x / 3) | 0) & 1 ? "#c8272e" : "#0b3b73";
        ctx.beginPath();
        ctx.moveTo(q[0], q[1]);
        ctx.lineTo(q[0] + p[2] * 0.42, q[1] + p[2] * 0.12);
        ctx.lineTo(q[0], q[1] + p[2] * 0.28);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  function drawFence(x0: number, x1: number) {
    const d = -0.45;
    const a = P(x0, d, 0);
    const s = a[2];
    ctx.fillStyle = "#151a2c";
    ctx.fillRect(0, a[1] - 1.05 * s, W, 1.05 * s);
    let k = Math.floor(x0 / 7);
    for (let x = k * 7; x < x1 + 7; x += 7, k += 1) {
      const p = P(x + 0.3, d, 0.12);
      const q = P(x + 6.7, d, 0.95);
      const [bg, fg] = BCOL[((k % 3) + 3) % 3];
      ctx.fillStyle = bg;
      ctx.fillRect(p[0], q[1], q[0] - p[0], p[1] - q[1]);
      const fs = (p[1] - q[1]) * 0.72;
      if (fs > 7) {
        ctx.fillStyle = fg;
        ctx.font = "italic 800 " + fs.toFixed(1) + "px " + FONT_D;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(BANNERS[((k % 6) + 6) % 6], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2 + 1);
      }
    }
    ctx.fillStyle = "rgba(255,255,255,.18)";
    ctx.fillRect(0, a[1] - 1.05 * s, W, 1.5);
  }

  function drawSigns(x0: number, x1: number) {
    for (const sct of SECTIONS) {
      if (sct.kind === "start") continue;
      const x = sct.a + 0.5;
      if (x < x0 - 2 || x > x1 + 2) continue;
      const base = P(x, -0.25, 0);
      const top = P(x, -0.25, 2.3);
      ctx.strokeStyle = "#d9dde6";
      ctx.lineWidth = Math.max(1, base[2] * 0.05);
      ctx.beginPath();
      ctx.moveTo(base[0], base[1]);
      ctx.lineTo(top[0], top[1]);
      ctx.stroke();
      const fs = clamp(base[2] * 0.4, 10, 17);
      ctx.font = "italic 800 " + fs + "px " + FONT_D;
      const w = ctx.measureText(sct.short).width + 12;
      ctx.fillStyle = sct.kind === "berm" ? "#c8272e" : "#0b3b73";
      ctx.fillRect(top[0] - 2, top[1] - fs - 4, w, fs + 8);
      ctx.fillStyle = "#fff";
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(sct.short, top[0] + 4, top[1] - fs / 2);
    }
    // finish board
    if (x1 > FINISH_X - 8 && x0 < FINISH_X + 8) {
      for (const d of [-0.12, 1.12]) {
        const p = P(FINISH_X, d, 0);
        const q = P(FINISH_X, d, 3.6);
        ctx.lineWidth = Math.max(2, p[2] * 0.12);
        for (let k = 0; k < 8; k += 1) {
          ctx.strokeStyle = k & 1 ? "#151821" : "#f7f4ea";
          ctx.beginPath();
          ctx.moveTo(p[0], lerp(p[1], q[1], k / 8));
          ctx.lineTo(q[0], lerp(p[1], q[1], (k + 1) / 8));
          ctx.stroke();
        }
        if (d < 0) {
          const a = P(FINISH_X - 3.2, d, 2.8);
          const b = P(FINISH_X + 3.2, d, 3.8);
          ctx.fillStyle = "#151821";
          ctx.fillRect(a[0], b[1], b[0] - a[0], a[1] - b[1]);
          const fs = (a[1] - b[1]) * 0.7;
          ctx.fillStyle = "#f7f4ea";
          ctx.font = "italic 800 " + fs + "px " + FONT_D;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText("FINISH", (a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + 1);
        }
      }
    }
  }

  function drawStartBack(x0: number) {
    if (x0 > 6) return;
    const h = hAt(-1.5);
    for (const x of [-3.4, 0.5]) {
      const p = P(x, -0.06, hAt(x));
      const q = P(x, -0.06, h + 3.0);
      ctx.strokeStyle = "#a9b1c2";
      ctx.lineWidth = Math.max(2, p[2] * 0.09);
      ctx.beginPath();
      ctx.moveTo(p[0], p[1]);
      ctx.lineTo(q[0], q[1]);
      ctx.stroke();
    }
    // steel scaffold under the start platform
    if (x0 > -2.5) return;
    const deck = hAt(-3);
    const xa = Math.max(x0 - 1, -18);
    const xb = -2.5;
    const a = P(xa, 1, deck);
    const b = P(xb, 1, deck);
    const c = P(xb, 1, -0.9);
    const ug = ctx.createLinearGradient(0, a[1], 0, c[1]);
    ug.addColorStop(0, "#151a2c");
    ug.addColorStop(1, "#0d1120");
    ctx.fillStyle = ug;
    ctx.fillRect(a[0], a[1], b[0] - a[0], c[1] - a[1]);
    const lw = Math.max(1.5, a[2] * 0.09);
    ctx.lineCap = "butt";
    for (let x = xb - 0.35; x > xa; x -= 2) {
      const top = P(x, 1, deck - 0.5);
      const bot = P(x, 1, -0.9);
      ctx.strokeStyle = "#3d4663";
      ctx.lineWidth = lw * 0.6;
      for (const [y0, y1] of [
        [deck - 0.5, 2.4],
        [2.4, -0.9],
      ]) {
        const p1 = P(x, 1, y0);
        const p2 = P(x - 2, 1, y1);
        const p3 = P(x - 2, 1, y0);
        const p4 = P(x, 1, y1);
        ctx.beginPath();
        ctx.moveTo(p1[0], p1[1]);
        ctx.lineTo(p2[0], p2[1]);
        ctx.moveTo(p3[0], p3[1]);
        ctx.lineTo(p4[0], p4[1]);
        ctx.stroke();
      }
      ctx.strokeStyle = "#5b6688";
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.moveTo(top[0], top[1]);
      ctx.lineTo(bot[0], bot[1]);
      ctx.stroke();
    }
    const m1 = P(xa, 1, 2.4);
    const m2 = P(xb, 1, 2.4);
    ctx.strokeStyle = "#5b6688";
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.moveTo(m1[0], m1[1]);
    ctx.lineTo(m2[0], m2[1]);
    ctx.stroke();
    const f1 = P(xa, 1, deck);
    const f2 = P(xb, 1, deck - 0.55);
    ctx.fillStyle = "#c8272e";
    ctx.fillRect(f1[0], f1[1], f2[0] - f1[0], f2[1] - f1[1]);
    ctx.fillStyle = "#f7efe2";
    ctx.fillRect(f1[0], f1[1], f2[0] - f1[0], Math.max(1.5, (f2[1] - f1[1]) * 0.12));
    const fs = (f2[1] - f1[1]) * 0.62;
    if (fs > 8) {
      ctx.fillStyle = "#fff";
      ctx.font = "italic 800 " + fs.toFixed(1) + "px " + FONT_D;
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillText("BK GAMES  ·  BMX", f2[0] - fs * 0.6, (f1[1] + f2[1]) / 2 + 1);
    }
    ctx.lineCap = "round";
  }

  function drawStartFront(gateAng: number) {
    if (cam.x - W / 2 / (cam.ppm * 0.8) > 8) return;
    const h = hAt(-1.5);
    // light tree
    const lp = P(0.9, 1.08, hAt(0.9));
    const lq = P(0.9, 1.08, hAt(0.9) + 2.2);
    ctx.strokeStyle = "#a9b1c2";
    ctx.lineWidth = Math.max(2, lp[2] * 0.08);
    ctx.beginPath();
    ctx.moveTo(lp[0], lp[1]);
    ctx.lineTo(lq[0], lq[1]);
    ctx.stroke();
    const cols = ["#ff3b30", "#ffcc00", "#ffcc00", "#34c759"];
    const lr = Math.max(3, lp[2] * 0.12);
    ctx.fillStyle = "#111520";
    ctx.fillRect(lq[0] - lr * 1.6, lq[1], lr * 3.2, lr * 9.4);
    for (let k = 0; k < 4; k += 1) {
      const on = lights > k;
      ctx.fillStyle = on ? cols[k] : "#2b2f3c";
      ctx.beginPath();
      ctx.arc(lq[0], lq[1] + lr * (1.4 + k * 2.2), lr * 0.85, 0, TAU);
      ctx.fill();
      if (on) {
        ctx.fillStyle = cols[k] + "55";
        ctx.beginPath();
        ctx.arc(lq[0], lq[1] + lr * (1.4 + k * 2.2), lr * 2, 0, TAU);
        ctx.fill();
      }
    }
    // gate plate
    const h0 = hAt(0);
    const top = [0.55 * Math.sin(gateAng), h0 + 0.55 * Math.cos(gateAng)];
    const g1 = P(0, -0.02, h0);
    const g2 = P(0, 1.02, h0);
    const g3 = P(top[0], 1.02, top[1]);
    const g4 = P(top[0], -0.02, top[1]);
    ctx.fillStyle = "#c3c9d6";
    ctx.strokeStyle = "#2d3342";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(g1[0], g1[1]);
    ctx.lineTo(g2[0], g2[1]);
    ctx.lineTo(g3[0], g3[1]);
    ctx.lineTo(g4[0], g4[1]);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#c8272e";
    const m1 = P(top[0] * 0.5, -0.02, (h0 + top[1]) / 2);
    const m2 = P(top[0] * 0.5, 1.02, (h0 + top[1]) / 2);
    ctx.beginPath();
    ctx.moveTo(m1[0], m1[1] - 1.5);
    ctx.lineTo(m2[0], m2[1] - 1.5);
    ctx.lineTo(m2[0], m2[1] + 1.5);
    ctx.lineTo(m1[0], m1[1] + 1.5);
    ctx.fill();
    // canopy
    const r1 = P(-3.9, 1.12, h + 3.0);
    const r2 = P(0.9, 1.12, h + 3.0);
    const r4 = P(-3.9, 1.12, h + 3.55);
    ctx.fillStyle = "#0b3b73";
    ctx.fillRect(r1[0], r4[1], r2[0] - r1[0], r1[1] - r4[1]);
    const stripeW = (r2[0] - r1[0]) / 12;
    for (let k = 0; k < 12; k += 2) {
      ctx.fillStyle = "#c8272e";
      ctx.fillRect(r1[0] + k * stripeW, r1[1], stripeW, Math.max(4, (r1[1] - r4[1]) * 0.35));
      ctx.fillStyle = "#f7efe2";
      ctx.fillRect(r1[0] + (k + 1) * stripeW, r1[1], stripeW, Math.max(4, (r1[1] - r4[1]) * 0.35));
    }
    const fs = (r1[1] - r4[1]) * 0.78;
    ctx.fillStyle = "#fff";
    ctx.font = "italic 800 " + fs + "px " + FONT_D;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("BK BMX  START", (r1[0] + r2[0]) / 2, (r1[1] + r4[1]) / 2 + 1);
    for (const x of [-3.4, 0.5]) {
      const p = P(x, 1.1, hAt(x));
      const q = P(x, 1.1, h + 3.0);
      ctx.strokeStyle = "#c9cfdb";
      ctx.lineWidth = Math.max(2, p[2] * 0.1);
      ctx.beginPath();
      ctx.moveTo(p[0], p[1]);
      ctx.lineTo(q[0], q[1]);
      ctx.stroke();
    }
  }

  // ---------- riders ----------
  // The front wheel comes up about 24 degrees in a held manual.
  const MANUAL_ANG = 0.42;

  function drawRider(f: BmxRiderFrame, now: number) {
    const i = f.i;
    const rc = RC[i];
    const p = P(f.x, f.lat, f.y);
    const wa = -f.x / 0.255;
    ctx.save();
    ctx.translate(p[0], p[1]);
    ctx.scale(p[2], -p[2]);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    const md = f.mode;
    if (md === M_CRASH) drawTumble(ctx, rc, f, wa);
    else if (md === M_DOWN || md === M_DNF) drawLying(ctx, rc, f, wa, md === M_DNF);
    else if (md === M_REMOUNT && f.aux < 0.5) {
      ctx.save();
      ctx.translate(0.62, 0.06);
      ctx.scale(1, 0.3 + 0.7 * smooth(f.aux / 0.5));
      ctx.translate(-0.62, -0.06);
      ctx.save();
      ctx.translate(0.62, 0.0);
      bike(ctx, wa, 0.6, "#e9edf3");
      ctx.restore();
      ctx.restore();
      ctx.save();
      ctx.translate(-0.3, 0.1);
      ctx.rotate(lerp(-1.4, 0, smooth(f.aux / 0.5)));
      seg(ctx, [0, 0], [0.05, -0.1], 0.12, "#262b38");
      seg(ctx, [0, 0.0], [0, 0.5], 0.22, rc.c);
      helmet(ctx, [0.05, 0.7], rc.c, rc.dark, -0.1);
      ctx.restore();
    } else {
      ctx.rotate(f.pitch);
      let lean = 0;
      let whip = 0;
      let stumble = 0;
      let slip = false;
      let man = 0;
      if (md === M_GATE) lean = gateRock(now, i);
      if (md === M_AIR) whip = clamp(f.aux, 0, 1);
      if (md === M_REMOUNT) lean = 0.3;
      if (md === M_FIN && f.v < 3) lean = -0.2;
      if (md === M_RIDE && f.aux >= 1.5) slip = true;
      else if (md === M_RIDE && f.aux > 0.02) {
        // manual: the bike pivots up on the back wheel's contact patch and the
        // hips go back over the rear axle
        ctx.translate(-0.5, 0);
        ctx.rotate(MANUAL_ANG * f.aux);
        ctx.translate(0.5, 0);
        man = Math.min(1, f.aux);
      } else if (md === M_RIDE && f.aux < -0.05) {
        stumble = clamp(-f.aux, 0, 1);
        lean = -0.45 * stumble;
        // the whole bike shakes around the contact patch
        ctx.translate(0, 0.1);
        ctx.rotate(Math.sin(now / 30 + i * 2.1) * 0.14 * stumble);
        ctx.translate(0, -0.1);
      }
      drawUpright(ctx, rc, f, wa, { lean, whip, stumble, slip, man });
      // the winner's fist goes up past the line once the result is known
      const known = sc.phase === "result" || sc.fast;
      if (md === M_FIN && known && sc.race && sc.race.results[0].id === i + 1 && f.x > FINISH_X + 2) {
        seg(ctx, [-0.03, 1.4], [0.15, 1.95], 0.085, rc.c);
        ctx.fillStyle = "#14161c";
        ctx.beginPath();
        ctx.arc(0.17, 1.98, 0.05, 0, TAU);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  function gateRock(now: number, i: number) {
    if (sc.phase !== "cadence" || !sc.race) return Math.sin(now / 700 + i) * 0.05;
    const e = sc.cadenceElapsed;
    const k = smooth((e - 1.3) / 0.9);
    return k * 0.55 + Math.sin(now / 300 + i * 1.3) * 0.03 * (1 - k);
  }

  // ---------- camera ----------
  function camGoal(rs: BmxRiderFrame[] | null) {
    const narrow = W < 560;
    const wMin = narrow ? 15 : 24;
    const wMax = narrow ? 30 : 46;
    if (!rs || sc.phase === "idle" || sc.phase === "cadence") {
      return { x: narrow ? 3.2 : 4.6, w: narrow ? 15 : 25, y: 5.2 };
    }
    const act = rs.filter((r) => r.mode !== M_DNF && !(r.mode === M_FIN && r.x > FINISH_X + 7));
    if (!act.length) return { x: FINISH_X + 3, w: wMin + 4, y: 0 };
    act.sort((a, b) => b.x - a.x);
    const lead = act[0];
    const third = act[Math.min(2, act.length - 1)];
    let left = third.x;
    // keep a fresh crash in the shot for a moment when it happened close
    // behind the leaders
    if (focus && sc.t < focus.until) {
      const fr = rs[focus.id - 1];
      if (fr && fr.x < left && lead.x - fr.x < wMax - 9) left = fr.x;
    }
    const spread = lead.x - left;
    const w = clamp(spread * 1.15 + (narrow ? 10 : 15), wMin, wMax);
    const look = lead.mode === M_FIN ? 0 : clamp(lead.v, 0, 16) * 0.22;
    let x = (lead.x + left) / 2 + 2 + look;
    if (x > lead.x + w * 0.5 - 4) x = lead.x + w * 0.5 - 4;
    if (x < lead.x - w * 0.5 + 6) x = lead.x - w * 0.5 + 6;
    return { x, w, y: (lead.y * 2 + third.y) / 3 };
  }

  function moveCam(rs: BmxRiderFrame[] | null, dt: number) {
    const g = camGoal(rs);
    const ppm = W / g.w;
    const yo = clamp((g.y - 0.6) * ppm * 0.55, 0, H * 0.32);
    if (cam.snap || Math.abs(g.x - cam.x) > 45) {
      cam.x = g.x;
      cam.ppm = ppm;
      cam.yOff = yo;
      cam.snap = false;
      return;
    }
    cam.x += (g.x - cam.x) * (1 - Math.exp(-dt * 5));
    cam.ppm += (ppm - cam.ppm) * (1 - Math.exp(-dt * 1.8));
    cam.yOff += (yo - cam.yOff) * (1 - Math.exp(-dt * 2.6));
  }

  // ---------- particles ----------
  function dust(x: number, d: number, y: number, n: number, power: number, col: string) {
    for (let k = 0; k < n && parts.length < 220; k += 1) {
      parts.push({
        x: x - 0.4 + Math.random() * 0.3,
        d: clamp(d + (Math.random() - 0.5) * 0.08, 0, 1),
        y: y + 0.05,
        vx: (Math.random() - 0.65) * power,
        vy: Math.random() * power * 0.55,
        life: 0,
        max: 0.4 + Math.random() * 0.5,
        r: 0.05 + Math.random() * 0.08,
        col,
      });
    }
  }

  function stepParts(dt: number) {
    for (let k = parts.length - 1; k >= 0; k -= 1) {
      const p = parts[k];
      p.life += dt;
      if (p.life > p.max) {
        parts.splice(k, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y = Math.max(hAt(p.x) + bank(p.x, p.d), p.y + p.vy * dt);
      p.vy -= 2.6 * dt;
      p.vx *= 1 - dt * 1.8;
    }
  }

  function drawParts() {
    for (const p of parts) {
      const q = P(p.x, p.d, p.y);
      const a = (1 - p.life / p.max) * 0.38;
      ctx.fillStyle = "rgba(" + p.col + "," + a.toFixed(3) + ")";
      ctx.beginPath();
      ctx.arc(q[0], q[1], (p.r + p.life * 0.28) * q[2], 0, TAU);
      ctx.fill();
    }
  }

  // ---------- HUD ----------
  function pill(x: number, y: number, text: string, bg: string, fg: string, fs: number) {
    ctx.font = "italic 800 " + fs + "px " + FONT_D;
    const w = ctx.measureText(text).width + fs * 0.9;
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.roundRect(x - w / 2, y - fs * 0.72, w, fs * 1.44, fs * 0.3);
    ctx.fill();
    ctx.fillStyle = fg;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, x, y + 1);
    return w;
  }

  function drawBadges(rs: BmxRiderFrame[], now: number) {
    const fs = W < 560 ? 13 : 15;
    const sorted = rs.slice().sort((a, b) => a.lat - b.lat);
    const lanes = sc.race ? sc.race.lanes : sc.lanes;
    for (const f of sorted) {
      const R = ROSTER[f.i];
      const upright = f.mode !== M_CRASH && f.mode !== M_DOWN && f.mode !== M_DNF;
      const w = fs + 7;
      const h = fs + 5;
      let p = P(f.x, f.lat, f.y + (upright ? 2.15 : 0.9));
      if (f.mode === M_GATE) {
        // fan the badges out in gate order above the start gate
        const c = P(-0.45, 0.5, hAt(-0.45) + 4.3);
        p = [c[0] + (lanes[f.i] - 4.5) * (w + 3), c[1], c[2]];
      }
      if (p[0] < -20 || p[0] > W + 20) continue;
      const isPick = sc.pick === f.i + 1;
      ctx.globalAlpha = f.mode === M_DNF ? 0.55 : 1;
      if (isPick) {
        ctx.fillStyle = "#fff";
        ctx.beginPath();
        ctx.roundRect(p[0] - w / 2 - 3, p[1] - h - 3, w + 6, h + 6, 7);
        ctx.fill();
      }
      ctx.fillStyle = R.color;
      ctx.beginPath();
      ctx.roundRect(p[0] - w / 2, p[1] - h, w, h, 5);
      ctx.fill();
      ctx.fillStyle = R.ink;
      ctx.font = "800 " + (fs + 1) + "px " + FONT_D;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(R.id), p[0], p[1] - h / 2 + 1);
      if (isPick) {
        ctx.fillStyle = "#fff";
        ctx.beginPath();
        ctx.moveTo(p[0] - 5, p[1] + 3);
        ctx.lineTo(p[0] + 5, p[1] + 3);
        ctx.lineTo(p[0], p[1] + 9);
        ctx.closePath();
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    // callouts
    const cfs = W < 560 ? 14 : 17;
    for (let k = callouts.length - 1; k >= 0; k -= 1) {
      const c = callouts[k];
      const age = (now - c.t0) / 1000;
      const life = c.small ? 1.1 : 1.5;
      if (age > life) {
        callouts.splice(k, 1);
        continue;
      }
      const f = rs[c.id - 1];
      const p = P(f.x, f.lat, f.y + 2.15);
      if (p[0] < -40 || p[0] > W + 40) continue;
      const pop = age < 0.12 ? 0.7 + age * 2.5 : 1;
      ctx.globalAlpha = age > life - 0.4 ? (life - age) / 0.4 : 1;
      ctx.font = "italic 800 " + cfs + "px " + FONT_D;
      const half = (ctx.measureText(c.label).width + cfs * 0.9) / 2 + 6;
      const cx = clamp(p[0], half, W - half);
      const cy = Math.max(cfs + 4, p[1] - 30 - age * 16 - c.stack * (cfs + 8));
      const scale = pop * (c.small ? 0.74 : 1);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(scale, scale);
      pill(0, 0, c.label, c.color, "#fff", cfs);
      ctx.restore();
      ctx.globalAlpha = 1;
    }
  }

  function drawHud(rs: BmxRiderFrame[], now: number) {
    const narrow = W < 560;
    const fs = narrow ? 15 : 18;
    const x = 12;
    const y = 12;
    ctx.fillStyle = "rgba(10,14,28,.78)";
    const label =
      sc.phase === "race" ? (sc.fast ? "REPLAY" : "LIVE") : sc.phase === "result" ? "FINISH" : "GATE";
    const tt =
      (sc.phase === "race" || sc.phase === "result") && sc.race ? clamp(sc.t, 0, sc.race.endT) : 0;
    const clock = (tt < 10 ? "0" : "") + tt.toFixed(2);
    ctx.font = "italic 800 " + (fs + 8) + "px " + FONT_D;
    const cw = ctx.measureText("00.00").width;
    const boxW = cw + 92;
    ctx.beginPath();
    ctx.roundRect(x, y, boxW, fs + 22, 10);
    ctx.fill();
    const lc =
      label === "LIVE" ? "#e5383b" : label === "FINISH" ? "#f2c230" : label === "REPLAY" ? "#7c8db5" : "#16a571";
    ctx.fillStyle = lc;
    ctx.beginPath();
    ctx.roundRect(x + 8, y + 9, 60, fs + 4, 5);
    ctx.fill();
    ctx.fillStyle = label === "FINISH" ? "#111827" : "#fff";
    ctx.font = "italic 800 " + (fs - 1) + "px " + FONT_D;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, x + 38, y + 11 + fs / 2);
    ctx.fillStyle = "#fff";
    ctx.textAlign = "left";
    ctx.font = "italic 800 " + (fs + 8) + "px " + FONT_D;
    ctx.fillText(clock, x + 76, y + 12 + fs / 2);
    // the plan's fast-forward after the podium
    if (sc.phase === "race" && sc.rate > 1) {
      ctx.font = "800 " + (fs - 2) + "px " + FONT_UI;
      const tw = ctx.measureText("빨리 감기 3x").width + 16;
      ctx.fillStyle = "#0b3b73";
      ctx.beginPath();
      ctx.roundRect(x + boxW + 8, y + 7, tw, fs + 8, 7);
      ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.textAlign = "left";
      ctx.fillText("빨리 감기 3x", x + boxW + 16, y + 11 + fs / 2);
    }
    if (sc.phase === "race") {
      const sd = getBmxStandings(sc.race, rs, sc.t);
      const fol = sd[0].r;
      const kmh = Math.round(fol.v * 3.6);
      const txt = "#" + (fol.i + 1) + " " + ROSTER[fol.i].name + "  " + kmh + " km/h";
      ctx.font = "700 " + (narrow ? 13 : 14) + "px " + FONT_UI;
      const tw = ctx.measureText(txt).width + 18;
      ctx.fillStyle = "rgba(10,14,28,.7)";
      ctx.beginPath();
      ctx.roundRect(x, y + fs + 28, tw, 26, 8);
      ctx.fill();
      ctx.fillStyle = "#e9edf5";
      ctx.textAlign = "left";
      ctx.fillText(txt, x + 9, y + fs + 42);
    }
    if (!(pip && W < 560)) drawMap(rs);
    drawTicker(now);
    if (sc.phase === "cadence") drawCadence();
    if (sc.phase === "result" && sc.showResult) drawResult();
  }

  // track layout for the mini map
  const MAPR = 30 / Math.PI;
  type MapPiece =
    | { a: number; b: number; line: true; x: number; y: number; hd: number }
    | { a: number; b: number; line: false; cx: number; cy: number; a0: number; dir: number };
  const MP: MapPiece[] = [
    { a: -4, b: 92, line: true, x: -4, y: 0, hd: 0 },
    { a: 92, b: 122, line: false, cx: 92, cy: MAPR, a0: -Math.PI / 2, dir: 1 },
    { a: 122, b: 206, line: true, x: 92, y: 2 * MAPR, hd: Math.PI },
    { a: 206, b: 236, line: false, cx: 8, cy: 3 * MAPR, a0: -Math.PI / 2, dir: -1 },
    { a: 236, b: 296, line: true, x: 8, y: 4 * MAPR, hd: 0 },
    { a: 296, b: 326, line: false, cx: 68, cy: 5 * MAPR, a0: -Math.PI / 2, dir: 1 },
    { a: 326, b: 400, line: true, x: 68, y: 6 * MAPR, hd: Math.PI },
  ];
  function mapAt(s: number): [number, number, number] {
    let p = MP[MP.length - 1];
    for (const q of MP) {
      if (s <= q.b) {
        p = q;
        break;
      }
    }
    const u = Math.max(-4, s) - p.a;
    if (p.line) return [p.x + Math.cos(p.hd) * u, p.y + Math.sin(p.hd) * u, p.hd];
    const ang = p.a0 + (p.dir * u) / MAPR;
    return [p.cx + MAPR * Math.cos(ang), p.cy + MAPR * Math.sin(ang), ang + (p.dir * Math.PI) / 2];
  }

  function drawMap(rs: BmxRiderFrame[] | null) {
    const narrow = W < 560;
    const mw = narrow ? 104 : clamp(W * 0.19, 130, 190);
    const mh = mw * 0.64;
    const x0 = W - mw - 12;
    const y0 = 12;
    ctx.fillStyle = "rgba(10,14,28,.72)";
    ctx.beginPath();
    ctx.roundRect(x0, y0, mw, mh, 10);
    ctx.fill();
    const minX = -12;
    const maxX = 102;
    const minY = -5;
    const maxY = 6 * MAPR + 5;
    const k = Math.min((mw - 16) / (maxX - minX), (mh - 14) / (maxY - minY));
    const ox = x0 + (mw - (maxX - minX) * k) / 2;
    const oy = y0 + (mh - (maxY - minY) * k) / 2;
    const M = (x: number, y: number): [number, number] => [ox + (x - minX) * k, oy + (maxY - y) * k];
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    const path = (a: number, b: number, col: string, w: number) => {
      ctx.strokeStyle = col;
      ctx.lineWidth = w;
      ctx.beginPath();
      for (let s = a; s <= b; s += 2) {
        const q = mapAt(s);
        const m = M(q[0], q[1]);
        if (s === a) ctx.moveTo(m[0], m[1]);
        else ctx.lineTo(m[0], m[1]);
      }
      ctx.stroke();
    };
    path(-4, FINISH_X + 4, "#7a4a2b", Math.max(4, 6 * k));
    path(-4, FINISH_X + 4, "#c98a55", Math.max(2, 3.6 * k));
    for (const b of SECTIONS) if (b.kind === "berm") path(b.a, b.b, "#e7b07c", Math.max(2, 3.6 * k));
    const s0 = mapAt(0);
    const f0 = mapAt(FINISH_X);
    const sP = M(s0[0], s0[1]);
    const fP = M(f0[0], f0[1]);
    ctx.fillStyle = "#34c759";
    ctx.beginPath();
    ctx.arc(sP[0], sP[1], 3, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.fillRect(fP[0] - 1, fP[1] - 5, 2, 10);
    if (!rs) return;
    const order = rs.slice().sort((a, b) => a.x - b.x);
    for (const f of order) {
      const q = mapAt(Math.min(f.x, FINISH_X + 3));
      const off = (f.lat - 0.5) * 4.5;
      const m = M(q[0] - Math.sin(q[2]) * off, q[1] + Math.cos(q[2]) * off);
      const R = ROSTER[f.i];
      const down = f.mode === M_CRASH || f.mode === M_DOWN || f.mode === M_DNF || f.mode === M_REMOUNT;
      const rad = sc.pick === f.i + 1 ? 4.6 : 3.4;
      if (down) {
        ctx.strokeStyle = R.color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(m[0] - rad, m[1] - rad);
        ctx.lineTo(m[0] + rad, m[1] + rad);
        ctx.moveTo(m[0] + rad, m[1] - rad);
        ctx.lineTo(m[0] - rad, m[1] + rad);
        ctx.stroke();
      } else {
        ctx.fillStyle = R.color;
        ctx.beginPath();
        ctx.arc(m[0], m[1], rad, 0, TAU);
        ctx.fill();
        if (sc.pick === f.i + 1) {
          ctx.strokeStyle = "#fff";
          ctx.lineWidth = 1.6;
          ctx.stroke();
        }
      }
    }
  }

  const CADENCE_TEXT = {
    intro: ["OK RIDERS, RANDOM START", "선수 여러분, 랜덤 스타트입니다"],
    ready: ["RIDERS READY", "준비"],
    watch: ["WATCH THE GATE", "게이트를 보세요"],
    go: ["", ""],
  } as const;

  function drawCadence() {
    if (!sc.race) return;
    const c = getBmxCadenceState(sc.cadenceElapsed, sc.race.gateDelay, sc.fast);
    const [text, sub] = CADENCE_TEXT[c.stage];
    const narrow = W < 560;
    const bw = narrow ? W - 40 : Math.min(460, W * 0.6);
    const bh = narrow ? 92 : 112;
    const x = (W - bw) / 2;
    const y = H - bh - (narrow ? 10 : 16);
    ctx.fillStyle = "rgba(10,14,28,.8)";
    ctx.beginPath();
    ctx.roundRect(x, y, bw, bh, 14);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "italic 800 " + (narrow ? 22 : 30) + "px " + FONT_D;
    ctx.fillText(text, W / 2, y + (narrow ? 24 : 30));
    ctx.font = "600 " + (narrow ? 13 : 14) + "px " + FONT_UI;
    ctx.fillStyle = "#b9c3d8";
    ctx.fillText(sub, W / 2, y + (narrow ? 46 : 58));
    const cols = ["#ff3b30", "#ffcc00", "#ffcc00", "#34c759"];
    const lr = narrow ? 8 : 10;
    for (let k = 0; k < 4; k += 1) {
      const lx = W / 2 + (k - 1.5) * lr * 3.2;
      const ly = y + bh - (narrow ? 18 : 24);
      ctx.fillStyle = c.lights > k ? cols[k] : "#2b3042";
      ctx.beginPath();
      ctx.arc(lx, ly, lr, 0, TAU);
      ctx.fill();
    }
  }

  function drawResult() {
    if (!sc.race) return;
    const res = sc.race.results;
    const bet = sc.bet;
    const narrow = W < 560;
    const bw = narrow ? W - 28 : Math.min(420, W * 0.56);
    const rows = 3;
    const rh = narrow ? 30 : 36;
    const bh = (narrow ? 54 : 64) + rows * rh + (bet ? (narrow ? 30 : 36) : 6);
    const x = (W - bw) / 2;
    const y = Math.max(10, (H - bh) / 2 - (narrow ? 0 : 10));
    ctx.fillStyle = "rgba(10,14,28,.88)";
    ctx.beginPath();
    ctx.roundRect(x, y, bw, bh, 14);
    ctx.fill();
    ctx.fillStyle = "#f2c230";
    ctx.font = "italic 800 " + (narrow ? 22 : 28) + "px " + FONT_D;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText("RACE " + sc.raceNo + " RESULT", x + 16, y + (narrow ? 24 : 30));
    const medal = ["#f2c230", "#c9d1dc", "#d08a4e"];
    for (let k = 0; k < rows; k += 1) {
      const r = res[k];
      const R = ROSTER[r.id - 1];
      const yy = y + (narrow ? 50 : 60) + k * rh + rh / 2;
      ctx.fillStyle = medal[k];
      ctx.beginPath();
      ctx.arc(x + 28, yy, narrow ? 11 : 13, 0, TAU);
      ctx.fill();
      ctx.fillStyle = "#111827";
      ctx.font = "800 " + (narrow ? 15 : 17) + "px " + FONT_D;
      ctx.textAlign = "center";
      ctx.fillText(String(k + 1), x + 28, yy + 1);
      ctx.fillStyle = R.color;
      ctx.beginPath();
      ctx.roundRect(x + 48, yy - 11, 24, 22, 5);
      ctx.fill();
      ctx.fillStyle = R.ink;
      ctx.font = "800 15px " + FONT_D;
      ctx.fillText(String(R.id), x + 60, yy + 1);
      ctx.fillStyle = "#fff";
      ctx.textAlign = "left";
      ctx.font = "700 " + (narrow ? 14 : 16) + "px " + FONT_UI;
      ctx.fillText(R.name, x + 82, yy + 1);
      ctx.textAlign = "right";
      ctx.font = "700 " + (narrow ? 16 : 19) + "px " + FONT_D;
      ctx.fillStyle = "#e3e8f2";
      ctx.fillText(r.time !== null ? r.time.toFixed(2) + "s" : "DNF", x + bw - 16, yy + 1);
    }
    if (bet) {
      const r = res.find((q) => q.id === bet.riderId);
      const yy = y + bh - (narrow ? 18 : 22);
      ctx.textAlign = "left";
      ctx.font = "700 " + (narrow ? 13 : 15) + "px " + FONT_UI;
      ctx.fillStyle = bet.won ? "#3ed191" : "#ff8f8f";
      const place = !r ? "" : r.status === "dnf" ? "DNF" : r.place + "위";
      const money = bet.amount
        ? bet.won
          ? " · +" + fmt(bet.payout) + "P"
          : " · -" + fmt(bet.amount) + "P"
        : "";
      ctx.fillText("내 픽 #" + bet.riderId + " · " + place + money, x + 16, yy);
    }
  }

  // ---------- profile ----------
  function drawProfile(rs: BmxRiderFrame[] | null) {
    const g = pctx;
    if (!g) return;
    g.setTransform(DPR, 0, 0, DPR, 0, 0);
    g.clearRect(0, 0, PW, PH);
    const x0 = -4;
    const x1 = 388;
    const sx = (x: number) => 8 + ((x - x0) / (x1 - x0)) * (PW - 16);
    const base = PH - 12;
    const hs = (PH - 38) / 6;
    for (const b of SECTIONS) {
      if (b.kind === "berm") {
        g.fillStyle = "rgba(200,39,46,.16)";
        g.fillRect(sx(b.a), 4, sx(b.b) - sx(b.a), PH - 8);
      }
    }
    g.beginPath();
    g.moveTo(sx(x0), base);
    for (let x = x0; x <= x1; x += 0.5) g.lineTo(sx(x), base - hAt(x) * hs);
    g.lineTo(sx(x1), base);
    g.closePath();
    const gr = g.createLinearGradient(0, base - 6 * hs, 0, base);
    gr.addColorStop(0, "#d99a62");
    gr.addColorStop(1, "#7a4523");
    g.fillStyle = gr;
    g.fill();
    g.fillStyle = "#3b2416";
    g.fillRect(sx(x0), base, sx(x1) - sx(x0), 3);
    g.fillStyle = "#fff";
    g.fillRect(sx(FINISH_X) - 1, base - 26, 2, 26);
    // labels: berms first, then jumps, then pump sections, skipping any that
    // would overlap
    g.font = "italic 700 13px " + FONT_D;
    g.textBaseline = "top";
    g.textAlign = "left";
    const placed: [number, number][] = [];
    const rank: Record<string, number> = { berm: 0, jump: 1, pump: 2 };
    const labels = SECTIONS.filter((s) => s.kind !== "start").sort((a, b) => rank[a.kind] - rank[b.kind]);
    for (const sct of labels) {
      const label =
        PW < 520
          ? sct.kind === "berm"
            ? sct.short.replace("BERM ", "B")
            : sct.kind === "jump"
              ? sct.short.slice(0, 1)
              : ""
          : sct.short;
      if (!label) continue;
      const w = g.measureText(label).width;
      const lx = clamp(sx((sct.a + sct.b) / 2) - w / 2, 2, PW - w - 2);
      if (placed.some((q) => lx < q[1] + 5 && lx + w > q[0] - 5)) continue;
      placed.push([lx, lx + w]);
      g.fillStyle = sct.kind === "berm" ? "#ff9ea2" : sct.kind === "jump" ? "#cfd8ee" : "#8d99b8";
      g.fillText(label, lx, 4);
    }
    // camera window
    const half = W / 2 / (cam.ppm * 0.9);
    g.strokeStyle = "rgba(255,255,255,.45)";
    g.lineWidth = 1.5;
    g.strokeRect(sx(cam.x - half), 20, sx(cam.x + half) - sx(cam.x - half), PH - 28);
    if (!rs) return;
    const order = rs.slice().sort((a, b) => a.lat - b.lat);
    for (const f of order) {
      const R = ROSTER[f.i];
      const px = sx(Math.min(f.x, x1));
      const py = base - Math.max(f.y, 0) * hs - 6;
      const down = f.mode === M_CRASH || f.mode === M_DOWN || f.mode === M_DNF || f.mode === M_REMOUNT;
      if (down) {
        g.strokeStyle = R.color;
        g.lineWidth = 2.2;
        g.beginPath();
        g.moveTo(px - 4, py - 4);
        g.lineTo(px + 4, py + 4);
        g.moveTo(px + 4, py - 4);
        g.lineTo(px - 4, py + 4);
        g.stroke();
      } else {
        const isPick = sc.pick === f.i + 1;
        g.fillStyle = R.color;
        g.beginPath();
        g.arc(px, py, isPick ? 5.5 : 4.2, 0, TAU);
        g.fill();
        g.strokeStyle = isPick ? "#fff" : "rgba(0,0,0,.5)";
        g.lineWidth = isPick ? 2 : 1;
        g.stroke();
      }
    }
  }

  // ---------- sound ----------
  function tone(freq: number, dur: number, vol: number) {
    sound?.tone(freq, dur, vol);
  }
  function thud(vol: number) {
    sound?.thud(vol);
  }
  function crowd(level: number, hold?: number) {
    sound?.crowd(level, hold, sc.phase === "race" ? 0.05 : 0.02);
  }

  // ---------- commentary line on the race view ----------
  // One line at a time on the grass under the track. A burst (a tangle, two
  // crashes, a dodge) queues briefly so each line can be read; if it piles
  // up, the least important waiting line is dropped.
  const ticker: { cur: TickerLine | null; prev: TickerLine | null; q: TickerLine[] } = {
    cur: null,
    prev: null,
    q: [],
  };
  // The contacts told as one line, as in the 중계 list.
  let lastContact: ContactGroup | null = null;

  function tickerReset() {
    ticker.cur = null;
    ticker.prev = null;
    ticker.q.length = 0;
  }

  function noteContact(e: BmxRaceEvent) {
    if (e.type !== "contact") return;
    const pair = [e.id, e.other ?? 0].filter((id) => id > 0);
    if (lastContact && lastContact.sec === e.sec && e.t - lastContact.t < 2) {
      for (const id of pair) if (!lastContact.ids.includes(id)) lastContact.ids.push(id);
      lastContact.ids.sort((a, b) => a - b);
      return;
    }
    lastContact = { t: e.t, sec: e.sec, ids: pair.sort((a, b) => a - b) };
  }

  function tickerAdd(e: BmxRaceEvent) {
    let text: string;
    let kind: BmxTone;
    let grp: ContactGroup | null = null;
    if (e.type === "contact" && lastContact) {
      const told: BmxTextEvent = { ...e, sec: lastContact.sec, ids: lastContact.ids };
      [text, kind] = evText(told);
      const group = lastContact;
      grp = group;
      const same =
        ticker.q.find((l) => l.grp === group) ??
        (ticker.cur && ticker.cur.grp === group ? ticker.cur : null);
      if (same) {
        same.text = text;
        same.fit = null;
        return;
      }
    } else [text, kind] = evText(e);
    const pri = e.type === "manual" ? MANUAL_TICK_PRI : TICK_PRI[kind] || 1;
    ticker.q.push({ text, kind, grp, pri, t0: 0, fit: null });
    while (ticker.q.length > 2) {
      let k = 0;
      for (let i = 1; i < ticker.q.length; i += 1) if (ticker.q[i].pri < ticker.q[k].pri) k = i;
      ticker.q.splice(k, 1);
    }
  }

  function tickerStep(now: number) {
    if (!ticker.q.length) return;
    const hold = ticker.q.length > 1 ? 750 : 1250;
    if (ticker.cur && now - ticker.cur.t0 < hold) return;
    ticker.prev = ticker.cur;
    const next = ticker.q.shift() as TickerLine;
    next.t0 = now;
    ticker.cur = next;
  }

  function tickerFont(kind: BmxTone, fs: number) {
    return (kind === "crash" ? "800 " : "650 ") + fs + "px " + FONT_UI;
  }

  // lay a line out once per size: one row if it fits, otherwise two rows
  // broken at the most even space
  function tickerFit(l: TickerLine, maxW: number, fs: number): TickerFit {
    if (l.fit && l.fit.maxW === maxW && l.fit.fs === fs) return l.fit;
    ctx.font = tickerFont(l.kind, fs);
    const m = (s: string) => ctx.measureText(s).width;
    let rows = [l.text];
    if (m(l.text) > maxW) {
      const w = l.text.split(" ");
      let best: { a: string; b: string; wid: number } | null = null;
      for (let k = 1; k < w.length; k += 1) {
        const a = w.slice(0, k).join(" ");
        const b = w.slice(k).join(" ");
        const wid = Math.max(m(a), m(b));
        if (!best || wid < best.wid) best = { a, b, wid };
      }
      if (best) rows = [best.a, best.b];
      rows = rows.map((row) => {
        if (m(row) <= maxW) return row;
        let s = row;
        while (s.length > 1 && m(s + "…") > maxW) s = s.slice(0, -1);
        return s + "…";
      });
    }
    l.fit = { maxW, fs, rows, w: Math.max(...rows.map(m)) };
    return l.fit;
  }

  function drawTicker(now: number) {
    if (sc.phase !== "race" && sc.phase !== "result") return;
    tickerStep(now);
    const cur = ticker.cur;
    if (!cur) return;
    const narrow = W < 560;
    const fs = narrow ? 13 : 15;
    const lh = fs + 5;
    const padX = narrow ? 11 : 15;
    const acc = 4;
    const gap = 9;
    const padY = narrow ? 7 : 9;
    const maxBar = narrow ? W - 14 : Math.min(W - 48, 720);
    const maxW = maxBar - padX * 2 - acc - gap;
    const k = smooth((now - cur.t0) / 260);
    const fc = tickerFit(cur, maxW, fs);
    const prev = k < 1 ? ticker.prev : null;
    const fp = prev ? tickerFit(prev, maxW, fs) : null;
    const size = (f: TickerFit) => [f.w + padX * 2 + acc + gap, f.rows.length * lh + padY * 2];
    const [wc, hc] = size(fc);
    const [wp, hp] = fp ? size(fp) : [wc, hc];
    const bw = clamp(lerp(wp, wc, k), Math.min(maxBar, narrow ? W * 0.7 : 300), maxBar);
    const bh = lerp(hp, hc, k);
    const x = (W - bw) / 2;
    const y = H - bh - (narrow ? 5 : 10);
    ctx.save();
    ctx.fillStyle = "rgba(10,14,28,.84)";
    ctx.beginPath();
    ctx.roundRect(x, y, bw, bh, 10);
    ctx.fill();
    ctx.clip();
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    const rowsAt = (l: TickerLine, f: TickerFit, alpha: number, dy: number) => {
      const n = f.rows.length;
      const cy = y + bh / 2 + dy;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = TICK_COL[l.kind] || TICK_COL.info;
      ctx.beginPath();
      ctx.roundRect(x + padX, cy - (n * lh) / 2 + 2, acc, n * lh - 4, 2);
      ctx.fill();
      ctx.fillStyle = "#f4f6fb";
      ctx.font = tickerFont(l.kind, fs);
      f.rows.forEach((s, i) => ctx.fillText(s, x + padX + acc + gap, cy + (i - (n - 1) / 2) * lh + 1));
    };
    if (prev && fp) rowsAt(prev, fp, 1 - k, -k * bh * 0.7);
    rowsAt(cur, fc, k, (1 - k) * bh * 0.7);
    ctx.restore();
  }

  // ---------- events during playback ----------
  function fireEvent(e: BmxRaceEvent, now: number, quiet: boolean) {
    if (e.type === "manual" && !isBmxManualTold(e, sc.pick)) return;
    noteContact(e);
    if (quiet) return;
    tickerAdd(e);
    const key =
      e.type === "crash" && e.cause === "pileup"
        ? "pileup"
        : e.type === "lead" && e.how === "draft"
          ? "draft"
          : e.type === "lead" && e.how === "manual"
            ? "manpass"
            : e.type;
    if (e.type === "finish") {
      const place = e.place ?? 9;
      if (place <= 3) pushCall(e.id, ORD[place - 1], place === 1 ? "#d9a514" : "#4b5874", now);
      if (place === 1) crowd(0.22, 2.5);
    } else {
      const call = CALL[key];
      if (call) pushCall(e.id, call[0], call[1], now, key === "manual");
    }
    const f = curRiders ? curRiders[e.id - 1] : null;
    if (e.type === "crash") {
      focus = { id: e.id, until: e.t + 2.2 };
      if (f) dust(f.x, f.lat, f.y, 26, 4, "196,140,92");
      thud(0.32);
      crowd(0.18, 1.6);
      if (f) {
        const inView = Math.abs(f.x - cam.x) < W / 2 / ((0.8 + 0.2 * f.lat) * cam.ppm) - 1;
        if (!inView && (!pip || pip.id === e.id || e.t - pip.t0 > 1)) {
          pip = { id: e.id, t0: e.t, until: e.t + 2.8, cx: null };
        }
        // Slow motion for big crashes comes from the playback plan.
      }
    } else if (e.type === "case" || e.type === "over") {
      if (f) dust(f.x, f.lat, f.y, 12, 3, "205,150,100");
      thud(0.16);
    } else if (e.type === "mandrop") {
      if (f) dust(f.x + 0.5, f.lat, f.y, 10, 3, "205,150,100");
      thud(0.12);
    } else if (
      e.type === "whip" ||
      e.type === "holeshot" ||
      e.type === "block" ||
      (e.type === "lead" && e.how !== undefined) ||
      (e.type === "manual" && (e.n ?? 1) >= 3)
    ) {
      crowd(0.13, 1.2);
    }
  }

  function pushCall(id: number, label: string, color: string, now: number, small = false) {
    let stack = 0;
    for (const c of callouts) if (c.id === id && now - c.t0 < 900) stack = Math.max(stack, c.stack + 1);
    callouts.push({ id, label, color, t0: now, stack: Math.min(stack, 2), small });
  }

  function processEvents(race: BmxRace, t: number, now: number, quiet: boolean) {
    const ev = race.ev;
    while (evIdx < ev.length && ev[evIdx].t <= t) {
      fireEvent(ev[evIdx], now, quiet);
      evIdx += 1;
    }
  }

  // ---------- frame ----------
  function draw(rs: BmxRiderFrame[], now: number) {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    drawBackdrop();
    const half = W / 2 / (cam.ppm * 0.8) + 1.5;
    const xa = cam.x - half;
    const xb = cam.x + half;
    drawTrack(xa, xb);
    drawStartBack(xa);
    let gateAng = 0;
    if (sc.phase === "race" || sc.phase === "result") gateAng = 1.907 * smooth(sc.t / 0.3);
    const gateFront = gateAng < 0.8;
    if (!gateFront) drawStartFront(gateAng);
    for (const f of rs) drawShadow(f);
    const order = rs.slice().sort((a, b) => a.lat - b.lat || a.x - b.x);
    for (const f of order) {
      const p = P(f.x, f.lat, f.y);
      if (p[0] < -80 || p[0] > W + 80) continue;
      drawRider(f, now);
    }
    if (gateFront) drawStartFront(gateAng);
    drawParts();
    drawBadges(rs, now);
    drawPip(rs, now);
    drawHud(rs, now);
    drawProfile(rs);
  }

  function drawShadow(f: BmxRiderFrame) {
    const gy = groundY(f.x, f.lat);
    const p = P(f.x, f.lat, gy);
    if (p[0] < -60 || p[0] > W + 60) return;
    const lift = clamp((f.y - gy) / 3, 0, 1);
    ctx.fillStyle = "rgba(20,10,5," + (0.32 * (1 - lift * 0.7)).toFixed(3) + ")";
    ctx.beginPath();
    ctx.ellipse(p[0], p[1], p[2] * (0.68 - lift * 0.2), p[2] * 0.11, 0, 0, TAU);
    ctx.fill();
  }

  // ---------- crash cam: a picture-in-picture for crashes the main camera is
  // not showing ----------
  let pip: Pip | null = null;
  const pipC = document.createElement("canvas");
  const pipG = pipC.getContext("2d");

  function drawPip(rs: BmxRiderFrame[], now: number) {
    if (!pip) return;
    if (sc.phase !== "race" || sc.t > pip.until || !pipG) {
      pip = null;
      return;
    }
    const shot = pip;
    const f = rs[shot.id - 1];
    const narrow = W < 560;
    const pw = Math.round(clamp(W * (narrow ? 0.46 : 0.34), 150, 340));
    const ph = Math.round(pw * 0.6);
    const bw = Math.round(pw * DPR);
    const bh = Math.round(ph * DPR);
    if (pipC.width !== bw || pipC.height !== bh) {
      pipC.width = bw;
      pipC.height = bh;
    }
    const tx = f.x + 0.8;
    shot.cx = shot.cx === null ? tx : shot.cx + (tx - shot.cx) * 0.15;
    const mW = W;
    const mH = H;
    const g0 = { top: geo.top, band: geo.band, horizon: geo.horizon };
    const c0 = { x: cam.x, ppm: cam.ppm, yOff: cam.yOff };
    ctx = pipG;
    W = pw;
    H = ph;
    geo.top = H * 0.62;
    geo.band = H * 0.2;
    geo.horizon = geo.top - geo.band * 1.1;
    cam.x = shot.cx;
    cam.ppm = W / (narrow ? 9 : 11);
    cam.yOff = clamp((f.y - 0.6) * cam.ppm * 0.55, 0, H * 0.3);
    try {
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      const sky = ctx.createLinearGradient(0, 0, 0, geo.horizon + 20);
      sky.addColorStop(0, "#232a52");
      sky.addColorStop(1, "#8c4e78");
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, W, H);
      const half = W / 2 / (cam.ppm * 0.8) + 1.5;
      drawTrack(cam.x - half, cam.x + half);
      drawStartBack(cam.x - half);
      const vis = rs
        .filter((r) => Math.abs(r.x - cam.x) < half + 1)
        .sort((a, b) => a.lat - b.lat || a.x - b.x);
      for (const r of vis) drawShadow(r);
      for (const r of vis) drawRider(r, now);
      drawParts();
      ctx.font = "800 14px " + FONT_D;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (const r of vis) {
        const up = r.mode !== M_CRASH && r.mode !== M_DOWN && r.mode !== M_DNF;
        const q = P(r.x, r.lat, r.y + (up ? 2.15 : 0.9));
        const R = ROSTER[r.i];
        ctx.fillStyle = R.color;
        ctx.beginPath();
        ctx.roundRect(q[0] - 10, q[1] - 19, 20, 18, 4);
        ctx.fill();
        ctx.fillStyle = R.ink;
        ctx.fillText(String(R.id), q[0], q[1] - 9);
      }
    } finally {
      ctx = mainCtx as CanvasRenderingContext2D;
      W = mW;
      H = mH;
      Object.assign(geo, g0);
      cam.x = c0.x;
      cam.ppm = c0.ppm;
      cam.yOff = c0.yOff;
    }
    const age = sc.t - shot.t0;
    const fade = clamp(Math.min(age / 0.15, (shot.until - sc.t) / 0.3), 0, 1);
    const x0 = narrow ? W - pw - 12 : Math.round((W - pw) / 2);
    const y0 = 12;
    ctx.save();
    ctx.globalAlpha = fade;
    ctx.fillStyle = "#e5383b";
    ctx.beginPath();
    ctx.roundRect(x0 - 3, y0 - 3, pw + 6, ph + 6, 11);
    ctx.fill();
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x0, y0, pw, ph, 8);
    ctx.clip();
    ctx.drawImage(pipC, x0, y0, pw, ph);
    ctx.restore();
    const R = ROSTER[shot.id - 1];
    const fs = 14;
    ctx.font = "italic 800 " + fs + "px " + FONT_D;
    const lw = ctx.measureText("CRASH CAM").width + 14;
    ctx.fillStyle = "#e5383b";
    ctx.beginPath();
    ctx.roundRect(x0 + 6, y0 + 6, lw, 22, 5);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText("CRASH CAM", x0 + 13, y0 + 18);
    ctx.font = "700 13px " + FONT_UI;
    const name = "#" + R.id + " " + R.name;
    const nw = ctx.measureText(name).width + 14;
    if (lw + nw + 16 < pw) {
      ctx.fillStyle = "rgba(10,14,28,.78)";
      ctx.beginPath();
      ctx.roundRect(x0 + 10 + lw, y0 + 6, nw, 22, 5);
      ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.fillText(name, x0 + 17 + lw, y0 + 18);
    }
    ctx.restore();
  }

  // ---------- runs ----------
  // Forget everything the last run put on screen.
  function clearRun() {
    callouts.length = 0;
    parts.length = 0;
    tickerReset();
    lastContact = null;
    pip = null;
    focus = null;
    prevModes = null;
    evIdx = 0;
    lastT = 0;
    cam.snap = true;
  }

  function render(scene: BmxScene, now: number) {
    if (!sized) resize();
    const dt = lastNow ? clamp((now - lastNow) / 1000, 0, 0.05) : 0;
    lastNow = now;
    const before = sc;
    sc = scene;
    const race = scene.race;

    if (scene.runId !== runId) {
      runId = scene.runId;
      clearRun();
      lights = 0;
      lastElapsed = 0;
      // the crowd settles in for a fresh gate call
      if (scene.phase === "cadence" && !scene.fast && scene.cadenceElapsed < 0.5) crowd(0.05);
    }

    if (scene.phase === "cadence" && race) {
      const c = getBmxCadenceState(scene.cadenceElapsed, race.gateDelay, scene.fast);
      const jumped = scene.cadenceElapsed - lastElapsed > 0.5;
      if (c.lights !== lights) {
        if (c.lights > lights && !jumped) {
          tone(c.lights === 4 ? 1180 : 880, c.lights === 4 ? 0.7 : 0.11, 0.12);
        }
        lights = c.lights;
      }
      lastElapsed = scene.cadenceElapsed;
    } else if ((scene.phase === "race" || scene.phase === "result") && race) {
      if (lights < 4) {
        // the gate drops
        const live = before.runId === scene.runId && before.phase === "cadence" && scene.t < 0.5;
        if (live) {
          tone(1180, 0.7, 0.12);
          for (const f of getBmxGateFrame(race.lanes)) dust(f.x + 0.2, f.lat, f.y, 4, 2.5, "205,150,100");
          crowd(0.12, 2);
        }
        lights = 4;
      }
      if (scene.t < lastT - 1e-9) clearRun();
      // A big jump (a skip, or the tab coming back) catches up quietly.
      const quiet = scene.t - lastT > 0.5;
      if (quiet) {
        tickerReset();
        callouts.length = 0;
        pip = null;
        focus = null;
        cam.snap = true;
      }
      if (scene.t > lastT) processEvents(race, scene.t, now, quiet);
      lastT = scene.t;
    } else {
      lights = 0;
    }

    const playing = (scene.phase === "race" || scene.phase === "result") && race !== null;
    const rs =
      playing && race.frames
        ? sampleBmxFrame(race, scene.t)
        : getBmxGateFrame(race ? race.lanes : scene.lanes);
    curRiders = rs;
    // landing and berm dust from mode changes
    if (prevModes && scene.phase === "race") {
      for (const f of rs) {
        const pm = prevModes[f.i];
        if (pm === M_AIR && f.mode === M_RIDE) dust(f.x, f.lat, f.y, 8, 2.6, "205,150,100");
        if (f.mode === M_RIDE && bankEnv(f.x) > 0.3 && f.v > 7 && Math.random() < dt * 7) {
          dust(f.x, f.lat, f.y, 1, 1.6, "210,160,110");
        }
      }
    }
    prevModes = rs.map((f) => f.mode);
    moveCam(rs, dt);
    stepParts(dt * (playing ? scene.rate : 1));
    draw(rs, now);
  }

  const observer =
    typeof ResizeObserver === "undefined"
      ? null
      : new ResizeObserver(() => {
          resize();
        });
  observer?.observe(view.parentElement ?? view);
  if (profile) observer?.observe(profile);

  return {
    render,
    setSound(next) {
      sound = next;
    },
    destroy() {
      observer?.disconnect();
      callouts.length = 0;
      parts.length = 0;
      tickerReset();
      sound = null;
    },
  };
}
