import {
  createBmxStream,
  hashBmxKey,
  rollBmxGauss as gauss,
  rollBmxKey as rnd,
  type BmxRandom,
} from "./random.js";
import { BMX_RIDER_COUNT, bmxRoster, type BmxRider, type BmxRiderStats } from "./riders.js";
import {
  BMX_FINISH_X as FINISH_X,
  bmxBerms as BERMS,
  bmxJumps as JUMPS,
  bmxRollers as ROLLERS,
  bmxZones,
  getBmxBermIndex as bermAt,
  getBmxBermOutside as outside,
  getBmxGroundHeight as groundY,
  getBmxRollerIndex as rollerAt,
  getBmxSectionName as sectionName,
  getBmxTrackCurvature as curvAt,
  getBmxTrackHeight as hAt,
  getBmxTrackSlope as slopeAt,
  getBmxTrackZone as zoneAt,
  type BmxJump,
} from "./track.js";

// The BK BMX race model: eight riders from the gate to the line, stepped 60
// times a second. Riders pedal, pump or manual the rollers, carve the berms and
// fly the jumps; they slip pedals, case and overshoot landings, drop the front
// wheel or loop out of a manual, wash out, tangle in the berms and crash, and a
// crash in front can bring down the riders behind. The same seed always runs
// the same race. Units are meters and seconds.

// Bumped whenever a change would run a stored seed differently.
export const bmxEngineVersion = "bmx-v2";

export const BMX_DT = 1 / 60;
// A race that has not finished after this long is called.
const MAX_T = 80;
const MAX_STEPS = Math.ceil(MAX_T / BMX_DT);
const G = 9.81;
const DT = BMX_DT;
const N_RIDERS = BMX_RIDER_COUNT;

// The recorded frames hold these values per rider per step.
export const BMX_FRAME_FIELDS = 9; // x, y, lat, mode, pitch, crank, pose, aux, v
const FIELDS = BMX_FRAME_FIELDS;

export const bmxModes = {
  gate: 0,
  ride: 1,
  air: 2,
  crash: 3,
  down: 4,
  remount: 5,
  finished: 6,
  dnf: 7,
} as const;

const M_GATE = bmxModes.gate;
const M_RIDE = bmxModes.ride;
const M_AIR = bmxModes.air;
const M_CRASH = bmxModes.crash;
const M_DOWN = bmxModes.down;
const M_REMOUNT = bmxModes.remount;
const M_FIN = bmxModes.finished;
const M_DNF = bmxModes.dnf;
const Z_PEDAL = bmxZones.pedal;
const Z_START = bmxZones.start;
const Z_FACE = bmxZones.face;
const Z_PUMP = bmxZones.pump;
const Z_BERM = bmxZones.berm;

// How rough the racing is: mistakes scale with mult, and draft scales how
// much air a rider tucked in behind another saves. BK BMX races at the third
// of the prototype's five levels (혼전).
export const bmxChaos = { level: 3, name: "혼전", mult: 1.9, draft: 1.2 } as const;

// Slipstream: from the first berm on, a rider close behind another meets less
// air, so the pack stays closer and the rider behind can pull out and pass.
const DRAFT_LEN = 6;
const DRAFT_W = 0.3;

export type BmxEventType =
  | "slip"
  | "holeshot"
  | "lead"
  | "case"
  | "over"
  | "wobble"
  | "whip"
  | "roll"
  | "send"
  | "pumpmiss"
  | "manual"
  | "mandrop"
  | "loopout"
  | "washout"
  | "contact"
  | "block"
  | "tangle"
  | "crash"
  | "avoid"
  | "remount"
  | "dnf"
  | "finish";

export type BmxCrashCause =
  | "nosedive"
  | "mandrop"
  | "loopout"
  | "washout"
  | "case"
  | "over"
  | "land"
  | "pileup"
  | "tangle";

export type BmxRaceEvent = {
  // Race time in seconds.
  t: number;
  type: BmxEventType;
  // The rider it happened to (or who made it happen).
  id: number;
  x: number;
  other?: number;
  place?: number;
  // A lead change won in the slipstream or by manualing the rollers.
  how?: "draft" | "manual";
  cause?: BmxCrashCause;
  // A manual: how many rollers it takes, and the rider's place when it starts.
  n?: number;
  rank?: number;
  // The section or jump where it happened.
  sec?: string;
  jump?: string;
};

export type BmxResultStatus = "fin" | "dnf" | "unf";

export type BmxRaceResult = {
  id: number;
  place: number;
  // Finish time in seconds; null for a rider who did not finish.
  time: number | null;
  status: BmxResultStatus;
  crashes: number;
  mistakes: number;
  // Start gate, from 1.
  lane: number;
};

export type BmxRace = {
  seed: string;
  // In time order.
  ev: BmxRaceEvent[];
  // Finish order.
  results: BmxRaceResult[];
  // The rider first into berm 1, and the leader out of berm 2.
  holeshot: number;
  midLeader: number;
  // The random start's extra wait before the gate drops, in seconds.
  gateDelay: number;
  steps: number;
  // When every rider has finished or retired.
  endT: number;
  // Recorded only when asked: steps + 1 frames of every rider.
  frames: Float32Array | null;
  // Each rider's start gate, in roster order.
  lanes: number[];
};

type Air = {
  x0: number;
  y0: number;
  vx: number;
  vy: number;
  t0: number;
  J: BmxJump;
  whip: boolean;
  dur: number;
};

// A manual under way: the front wheel up from x0 until x1, over n rollers.
// fail is 0 for a clean one, 1 if the front wheel drops into a roller face at
// failX, 2 if the rider loops out backwards there; q is how much speed it
// carries.
type Manual = {
  x0: number;
  x1: number;
  n: number;
  fail: number;
  failX: number;
  q: number;
};

type Crash = {
  t0: number;
  x0: number;
  v0: number;
  sev: number;
  cause: BmxCrashCause;
  by: number;
  down: number;
  dnf: boolean;
  spin: number;
};

type Rider = {
  R: BmxRider;
  i: number;
  id: number;
  s: BmxRiderStats;
  key: string;
  lane: number;
  laneLat: number;
  rng: BmxRandom;
  x: number;
  y: number;
  v: number;
  lat: number;
  mode: number;
  rt: number;
  pw: number;
  vmax: number;
  form: number;
  prefs: number[];
  plan: number[];
  slipUntil: number;
  wobbleUntil: number;
  avoidUntil: number;
  avoidLat: number;
  avoidEvT: number | null;
  pushOut: number;
  draft: number;
  draftT: number;
  passUntil: number;
  passLat: number;
  noiseK: number;
  noise: number;
  flow: number;
  roller: number;
  pumpQ: number;
  berm: number;
  man: Manual | null;
  manEnd: number;
  manT: number;
  manLift: number;
  loopUntil: number;
  nextJump: number;
  air: Air | null;
  crash: Crash | null;
  downUntil: number;
  remountAt: number;
  doom: number | null;
  seen: Set<string> | null;
  pitch: number;
  crank: number;
  pose: number;
  aux: number;
  rot: number;
  bikeRot: number;
  pedal: boolean;
  finishT: number | null;
  place: number;
  crashes: number;
  mistakes: number;
  rolls: number;
};

type Context = {
  m: number;
  draft: number;
  ev: BmxRaceEvent[];
  riders: Rider[];
  contacts: Set<string>;
  t: number;
};

function clamp(value: number, min: number, max: number) {
  return value < min ? min : value > max ? max : value;
}

function makeRider(R: BmxRider, i: number, lane: number, seed: string, m: number): Rider {
  const key = seed + "|" + R.id;
  const s = R.st;
  const form = clamp(1 + 0.035 * gauss(key + "|form"), 0.92, 1.08);
  const laneLat = 0.07 + lane * 0.123;
  const prefs: number[] = [];
  for (let k = 0; k < 4; k++) prefs.push(0.2 + 0.6 * rnd(key + "|pref|" + k));
  return {
    R, i, id: R.id, s, key, lane, laneLat,
    rng: createBmxStream(hashBmxKey(key + "|stream")),
    x: -0.45, y: hAt(-0.45), v: 0, lat: laneLat, mode: M_GATE,
    rt: 0.11 + (10 - s.gate) * 0.011 + Math.abs(gauss(key + "|rt")) * 0.035 * (0.6 + 0.4 * m),
    pw: (19 + 0.45 * s.speed) * form,
    vmax: 16.6 + 0.1 * s.speed,
    form, prefs, plan: [-1, -1, -1],
    slipUntil: -1, wobbleUntil: -1, avoidUntil: -1, avoidLat: 0, avoidEvT: null, pushOut: 0,
    draft: 0, draftT: -9, passUntil: -1, passLat: 0,
    noiseK: -1, noise: 1, flow: 0, roller: -1, pumpQ: 0.35, berm: -1,
    man: null, manEnd: -9, manT: -9, manLift: 0, loopUntil: -1,
    nextJump: 0, air: null, crash: null, downUntil: 0, remountAt: 0, doom: null, seen: null,
    pitch: Math.atan(slopeAt(-0.45)), crank: 0, pose: 0, aux: 0, rot: 0, bikeRot: 0, pedal: false,
    finishT: null, place: 0, crashes: 0, mistakes: 0, rolls: 0,
  };
}

// Runs one race from its seed. Pass record to keep every frame for a replay;
// the result is the same either way.
export function runBmxRace(seed: string, options: { record?: boolean } = {}): BmxRace {
  const record = options.record === true;
  const m = bmxChaos.mult;
  const ev: BmxRaceEvent[] = [];
  const lanes = [0, 1, 2, 3, 4, 5, 6, 7];
  for (let i = lanes.length - 1; i > 0; i--) {
    const j = Math.floor(rnd(seed + "|lane|" + i) * (i + 1));
    const tmp = lanes[i]; lanes[i] = lanes[j]; lanes[j] = tmp;
  }
  const riders = bmxRoster.map((R, i) => makeRider(R, i, lanes[i], seed, m));
  const ctx: Context = { m, draft: bmxChaos.draft, ev, riders, contacts: new Set(), t: 0 };
  const buf = record ? new Float32Array((MAX_STEPS + 1) * N_RIDERS * FIELDS) : null;
  if (buf) writeFrame(buf, 0, riders);
  let step = 0;
  let endT: number | null = null;
  let leader: number | null = null;
  let lastLeadT = -10;
  let holeshot = 0;
  let midLeader = 0;
  let places = 0;
  while (step < MAX_STEPS) {
    step++;
    const t = step * DT;
    ctx.t = t;
    for (const r of riders) updateRider(r, t, ctx);
    interact(ctx, t);
    for (const r of riders) {
      if (r.finishT === null && r.x >= FINISH_X && r.mode !== M_DNF) {
        const over = r.x - FINISH_X;
        r.finishT = t - over / Math.max(1, r.v);
        r.place = ++places;
        if (r.mode === M_RIDE || r.mode === M_AIR) {
          r.mode = M_FIN; r.air = null; r.y = groundY(r.x, r.lat);
        }
        ev.push({ t: r.finishT, type: "finish", id: r.id, x: FINISH_X, place: r.place });
      }
      // Poses only move the replay; the race itself never reads them.
      if (buf) visual(r, t);
    }
    if (!holeshot) {
      const h = riders.find((r) => r.x >= BERMS[0].a);
      if (h) { holeshot = h.id; ev.push({ t, type: "holeshot", id: h.id, x: h.x }); }
    }
    if (!midLeader) {
      const h = riders.find((r) => r.x >= BERMS[1].b);
      if (h) midLeader = h.id;
    }
    let best: Rider | null = null;
    for (const r of riders) {
      if (r.finishT !== null || r.mode === M_DNF) continue;
      if (!best || r.x > best.x) best = r;
    }
    if (best && places === 0 && best.x > 30) {
      if (leader === null) leader = best.id;
      else if (best.id !== leader) {
        const prev = riders[leader - 1];
        if (best.x - prev.x > 0.4 && t - lastLeadT > 1.2) {
          leader = best.id; lastLeadT = t;
          const e: BmxRaceEvent = { t, type: "lead", id: best.id, x: best.x, other: prev.id };
          if (!recentFault(ev, prev.id, t)) {
            if (t - best.manT < 1.5) e.how = "manual";
            else if (t - best.draftT < 1.5) e.how = "draft";
          }
          ev.push(e);
        }
      }
    }
    if (buf) writeFrame(buf, step, riders);
    if (endT === null && riders.every((r) => r.finishT !== null || r.mode === M_DNF)) endT = t;
    if (endT !== null && t >= endT + 1.6) break;
  }
  ev.sort((a, b) => a.t - b.t);
  const order = riders.slice().sort((a, b) => {
    if (a.finishT !== null && b.finishT !== null) return a.finishT - b.finishT;
    if (a.finishT !== null) return -1;
    if (b.finishT !== null) return 1;
    return b.x - a.x;
  });
  const results: BmxRaceResult[] = order.map((r, k) => ({
    id: r.id, place: k + 1, time: r.finishT,
    status: r.finishT !== null ? "fin" : r.mode === M_DNF ? "dnf" : "unf",
    crashes: r.crashes, mistakes: r.mistakes, lane: r.lane + 1,
  }));
  return {
    seed, ev, results, holeshot, midLeader,
    gateDelay: 0.1 + 2.6 * rnd(seed + "|gate"),
    steps: step, endT: endT === null ? step * DT : endT,
    frames: buf ? buf.subarray(0, (step + 1) * N_RIDERS * FIELDS) : null,
    lanes: riders.map((r) => r.lane + 1),
  };
}

// A lead change is a slipstream or manual pass only if the old leader did not
// just slow down on their own or in a clash.
const FAULTS: ReadonlySet<BmxEventType | "crash"> = new Set<BmxEventType>([
  "slip", "case", "over", "pumpmiss", "mandrop", "loopout", "washout", "send", "wobble", "roll",
  "crash", "avoid", "contact", "block", "tangle",
]);

function recentFault(ev: BmxRaceEvent[], id: number, t: number) {
  for (let k = ev.length - 1; k >= 0 && ev[k].t > t - 1.5; k--) {
    const e = ev[k];
    if (FAULTS.has(e.type) && (e.id === id || e.other === id)) return true;
  }
  return false;
}

function writeFrame(buf: Float32Array, step: number, riders: Rider[]) {
  let o = step * N_RIDERS * FIELDS;
  for (const r of riders) {
    buf[o] = r.x; buf[o + 1] = r.y; buf[o + 2] = r.lat; buf[o + 3] = r.mode; buf[o + 4] = r.pitch;
    buf[o + 5] = r.crank; buf[o + 6] = r.pose; buf[o + 7] = r.aux; buf[o + 8] = r.v;
    o += FIELDS;
  }
}

function push(ctx: Context, e: BmxRaceEvent) {
  ctx.ev.push(e);
}

function updateRider(r: Rider, t: number, ctx: Context) {
  if (r.mode !== M_AIR) {
    while (r.nextJump < JUMPS.length && r.x > JUMPS[r.nextJump].lip + 0.02) r.nextJump++;
  }
  switch (r.mode) {
    case M_GATE:
      if (t >= r.rt) {
        r.mode = M_RIDE;
        r.v = 0.4;
        const pSlip = (0.016 + 0.004 * (10 - r.s.gate)) * ctx.m;
        if (rnd(r.key + "|slip") < pSlip) {
          r.slipUntil = t + 0.45 + 0.35 * rnd(r.key + "|slipdur");
          r.mistakes++;
          push(ctx, { t, type: "slip", id: r.id, x: r.x });
        }
      }
      break;
    case M_RIDE: lateral(r, t); ground(r, t, ctx); break;
    case M_AIR: air(r, t, ctx); break;
    case M_CRASH: crashStep(r, t); break;
    case M_DOWN:
      if (t >= r.downUntil) {
        if (r.crash?.dnf) { r.mode = M_DNF; push(ctx, { t, type: "dnf", id: r.id, x: r.x }); }
        else { r.mode = M_REMOUNT; r.remountAt = t; }
      }
      break;
    case M_REMOUNT:
      if (t - r.remountAt >= 0.85) {
        r.mode = M_RIDE; r.v = 0.8; r.roller = rollerAt(r.x); r.berm = bermAt(r.x); r.doom = null;
        push(ctx, { t, type: "remount", id: r.id, x: r.x });
      }
      break;
    case M_FIN: {
      r.v = Math.max(0, r.v - 2.4 * DT);
      r.x += r.v * DT;
      r.lat += (0.5 - r.lat) * DT * 0.4;
      r.y = groundY(r.x, r.lat);
      break;
    }
    default: break;
  }
}

function lateral(r: Rider, t: number) {
  const x = r.x;
  let target: number;
  let rate = 0.3;
  let bi = -1;
  for (let i = 0; i < BERMS.length; i++) if (x > BERMS[i].a - 24 && x < BERMS[i].b - 3) bi = i;
  if (x < 20) target = r.laneLat;
  else if (bi >= 0) {
    if (r.plan[bi] < 0) {
      const s = r.s;
      const pIn = clamp(0.5 + 0.05 * (s.berm - 5) + 0.03 * (s.risk - 5), 0.15, 0.9);
      const u = rnd(r.key + "|line|" + bi);
      const inside = u < pIn;
      const w = rnd(r.key + "|linew|" + bi);
      const b = BERMS[bi];
      let lat = inside ? 0.84 + 0.12 * w : 0.24 + 0.22 * w;
      if (b.inside === 0) lat = 1 - lat;
      r.plan[bi] = lat;
    }
    target = r.plan[bi];
    rate = 0.42;
  } else {
    let k = 0;
    if (x > BERMS[0].b) k = 1;
    if (x > BERMS[1].b) k = 2;
    if (x > BERMS[2].b) k = 3;
    target = r.prefs[k];
  }
  if (t < r.passUntil) { target = r.passLat; rate = 0.65; }
  if (r.pushOut > 0) {
    const b = bermAt(x);
    const dir = b >= 0 ? (BERMS[b].inside === 1 ? -1 : 1) : (r.lat > 0.5 ? 1 : -1);
    target = r.lat + dir * r.pushOut;
    r.pushOut = Math.max(0, r.pushOut - DT * 0.35);
    rate = 0.7;
  }
  if (t < r.avoidUntil) { target = r.avoidLat; rate = 1.3; }
  target = clamp(target, 0.03, 0.97);
  const d = clamp(target - r.lat, -rate * DT, rate * DT);
  r.lat = clamp(r.lat + d, 0.03, 0.97);
}

function ground(r: Rider, t: number, ctx: Context) {
  const x = r.x, s = r.s;
  const z = zoneAt(x);
  const sl = slopeAt(x);
  const inv = 1 / Math.sqrt(1 + sl * sl);
  const drag = 0.0026 * Math.max(0.1, 1 - ctx.draft * r.draft);
  let a = -G * sl * inv - drag * r.v * r.v - 0.09 * inv;
  let pedal = false;
  let path = 1;
  const slip = t < r.slipUntil;
  const nk = Math.floor(t * 2);
  if (nk !== r.noiseK) {
    r.noiseK = nk;
    r.flow = clamp(r.flow * 0.85 + 0.035 * (r.rng() * 2 - 1), -0.1, 0.1);
    const fade = t > 18 ? (t - 18) * 0.026 * (1 - s.stamina / 12) : 0;
    r.noise = (1 + r.flow + 0.03 * (r.rng() * 2 - 1)) * (1 - fade);
  }
  if (z === Z_START) {
    if (!slip) { a += Math.min(6.5, (r.pw * (1.1 + 0.03 * s.gate)) / Math.max(r.v, 2.5)) * drive(r.v, r.vmax + 0.5); pedal = true; }
  } else if (z === Z_PEDAL) {
    if (!slip) { a += Math.min(6, (r.pw * r.noise) / Math.max(r.v, 3)) * drive(r.v, r.vmax); pedal = true; }
  } else if (z === Z_FACE) {
    if (r.v < 7.5) { a += Math.min(5, (r.pw * r.noise) / Math.max(r.v, 3)) * drive(r.v, r.vmax); pedal = true; }
  } else if (z === Z_PUMP) {
    const ri = rollerAt(x);
    if (ri !== r.roller) { r.roller = ri; if (ri >= 0) pumpRoll(r, ri, t, ctx); }
    if (r.mode !== M_RIDE) return;
    const M = r.man;
    if (M && x < M.x1 && M.fail && x >= M.failX) {
      manualFail(r, M, t, ctx);
      if (r.mode !== M_RIDE) return;
    }
    if (r.man && x < r.man.x1) {
      // On the back wheel: the front never meets a roller face, and the back
      // wheel still pumps the backside. The carry depends less on pumping
      // skill than pumping itself does, so a manual helps a weak pumper more;
      // a strong one gains mostly by rarely getting it wrong.
      if (sl > 0.03) a += G * sl * inv * MANUAL_FACE * r.man.q;
      else if (sl < -0.03) a += (0.9 + 0.07 * s.pump) * (0.6 + 0.5 * r.man.q);
      r.manT = t;
    } else {
      if (sl < -0.03) a += (0.6 + 0.13 * s.pump) * r.pumpQ;
      if (r.v < 7) { a += Math.min(5, (r.pw * r.noise) / Math.max(r.v, 3)) * drive(r.v, r.vmax); pedal = true; }
    }
  } else if (z === Z_BERM && bermAt(x) >= 0) {
    const bi = bermAt(x);
    if (bi !== r.berm) { r.berm = bi; enterBerm(r, bi, t, ctx); if (r.mode !== M_RIDE) return; }
    const o = outside(bi, r.lat);
    const cap = bermCap(s) * (1 + 0.11 * o);
    if (r.v > cap) a -= Math.min(6, (r.v - cap) * 3.5);
    else { a += Math.min(5, (0.6 * r.pw * r.noise) / Math.max(r.v, 3)) * drive(r.v, cap); pedal = r.v < cap - 0.6; }
    path = 1 + 0.1 * o;
  }
  if (t < r.wobbleUntil) a -= 1.2;
  r.v = Math.max(0.6, r.v + a * DT);
  const nx = x + (r.v * inv * DT) / path;
  const J = JUMPS[r.nextJump];
  if (J && x < J.lip && nx >= J.lip) {
    r.nextJump++;
    if (wantsJump(r, J, t, ctx)) { launch(r, J, t, ctx); r.pedal = false; return; }
  }
  r.x = nx;
  r.y = groundY(nx, r.lat);
  r.pedal = pedal;
}

function drive(v: number, vmax: number) {
  const q = v / vmax;
  return q >= 1 ? 0 : 1 - q * q * q;
}

function bermCap(s: BmxRiderStats) {
  return 10.2 + 0.3 * s.berm + 0.1 * s.risk;
}

function pumpRoll(r: Rider, ri: number, t: number, ctx: Context) {
  const s = r.s;
  if (r.man) {
    // This roller is part of the manual under way.
    if (ROLLERS[ri][0] < r.man.x1 - 0.01) return;
    r.manEnd = r.man.x1;
    r.man = null;
  }
  if (tryManual(r, ri, t, ctx)) return;
  const k = r.key + "|roll|" + ri + "|" + r.crashes;
  const u = rnd(k);
  const pMiss = clamp((0.02 + 0.008 * (6 - s.pump)) * ctx.m, 0.003, 0.4);
  const pGood = clamp(0.5 + 0.05 * (s.pump - 5) - 0.05 * (ctx.m - 1), 0.1, 0.93);
  if (u < pMiss) {
    r.pumpQ = -1;
    r.mistakes++;
    if (rnd(k + "|endo") < 0.08 * ctx.m * (0.6 + s.risk / 10)) {
      crash(r, t, "nosedive", 0.8, ctx, 0, sectionName(r.x));
      return;
    }
    r.wobbleUntil = t + 0.35;
    push(ctx, { t, type: "pumpmiss", id: r.id, x: r.x, sec: sectionName(r.x) });
  } else if (u < pMiss + pGood) r.pumpQ = 1;
  else r.pumpQ = 0.35;
}

// Over the rollers a rider can lift the front wheel and ride the back wheel
// across one to three rollers instead of pumping each one, the way pros skip
// roller faces. Clean, it carries more speed than pumping. Dropped early, the
// front wheel digs into a roller face; pulled too far, the rider loops out
// backwards. Better rhythm riders try it more, hold it longer and fail less;
// risk takers try it more and fail more.

// The share of the climb up a roller face that a clean manual saves.
const MANUAL_FACE = 0.3;

function manualSkill(s: BmxRiderStats) {
  return 0.85 * s.pump + 0.15 * s.air;
}

// Whether the next roller starts where this one ends.
function joined(ri: number) {
  return ri + 1 < ROLLERS.length && Math.abs(ROLLERS[ri + 1][0] - ROLLERS[ri][0] - ROLLERS[ri][1]) < 0.01;
}

function tryManual(r: Rider, ri: number, t: number, ctx: Context) {
  const s = r.s;
  // Too slow, still unsettled, or just set the front down: pump this one.
  if (r.v < 8.5 || t < r.wobbleUntil || ROLLERS[ri][0] < r.manEnd + 0.5) return false;
  const k = r.key + "|man|" + ri + "|" + r.crashes;
  const sk = manualSkill(s);
  if (rnd(k) >= clamp(0.55 + 0.05 * (sk - 5) + 0.04 * (s.risk - 5), 0.3, 0.92)) return false;
  let n = 1;
  const pMore = clamp(0.4 + 0.06 * (sk - 5) + 0.04 * (s.risk - 5), 0.15, 0.85);
  while (n < 3 && joined(ri + n - 1) && rnd(k + "|n" + n) < pMore) n++;
  const last = ROLLERS[ri + n - 1];
  const M: Manual = {
    x0: r.x, x1: last[0] + last[1], n, fail: 0, failX: 0,
    q: clamp(0.6 + 0.04 * (sk - 5) + 0.12 * gauss(k + "|q"), 0.3, 1),
  };
  const pFail = clamp((0.02 + 0.005 * (6.5 - sk) + 0.003 * (s.risk - 5)) * ctx.m * (0.6 + 0.3 * n), 0.008, 0.35);
  if (rnd(k + "|fail") < pFail) {
    const R = ROLLERS[ri + Math.floor(rnd(k + "|which") * n)];
    M.fail = rnd(k + "|how") < 0.55 ? 1 : 2;
    const at = rnd(k + "|at");
    M.failX = Math.max(r.x + 0.3, R[0] + R[1] * (M.fail === 1 ? 0.12 + 0.3 * at : 0.35 + 0.45 * at));
  }
  r.man = M;
  let rank = 1;
  for (const o of ctx.riders) if (o !== r && o.x > r.x && o.mode !== M_DNF) rank++;
  push(ctx, { t, type: "manual", id: r.id, x: r.x, sec: sectionName(r.x), n, rank });
  return true;
}

function manualFail(r: Rider, M: Manual, t: number, ctx: Context) {
  const s = r.s;
  const k = r.key + "|manx|" + Math.round(M.x0) + "|" + r.crashes;
  const sec = sectionName(r.x);
  r.man = null;
  r.manEnd = r.x;
  r.mistakes++;
  r.pumpQ = 0;
  if (M.fail === 1) {
    if (rnd(k + "|down") < clamp(0.09 * ctx.m * (0.6 + s.risk / 10), 0.02, 0.6)) { crash(r, t, "mandrop", 0.8, ctx, 0, sec); return; }
    r.v = Math.max(3, r.v - (1.5 + 0.8 * rnd(k + "|loss")));
    r.wobbleUntil = t + 0.45;
    push(ctx, { t, type: "mandrop", id: r.id, x: r.x, sec });
  } else {
    if (rnd(k + "|down") < clamp(0.08 * ctx.m * (0.6 + s.risk / 10), 0.02, 0.6)) { crash(r, t, "loopout", 0.7, ctx, 0, sec); return; }
    r.v = Math.max(3, r.v - (1.0 + 0.6 * rnd(k + "|loss")));
    r.loopUntil = t + 0.25;
    r.wobbleUntil = t + 0.65;
    push(ctx, { t, type: "loopout", id: r.id, x: r.x, sec });
  }
}

function enterBerm(r: Rider, bi: number, t: number, ctx: Context) {
  const s = r.s;
  const k = r.key + "|wash|" + bi;
  let p = (0.016 + 0.004 * (s.risk - 5) - 0.003 * (s.berm - 5)) * ctx.m;
  const cap = bermCap(s);
  if (r.v > cap + 1.5) p *= 1.6;
  if (rnd(k) < Math.max(0.002, p)) {
    r.mistakes++;
    if (rnd(k + "|down") < 0.35) { crash(r, t, "washout", 0.8, ctx, 0, BERMS[bi].label); return; }
    r.v = Math.max(3, r.v - 2.6);
    r.wobbleUntil = t + 0.6;
    r.pushOut = 0.3;
    push(ctx, { t, type: "washout", id: r.id, x: r.x, sec: BERMS[bi].label });
  }
}

function jumpPlan(r: Rider, J: BmxJump) {
  const s = r.s;
  const vx = r.v * Math.cos(J.th), vyN = r.v * Math.sin(J.th);
  const tx = J.target + 0.05 * (s.risk - 5);
  const tt = (tx - J.lip) / Math.max(1, vx);
  const vyReq = (hAt(tx) - J.h + 0.5 * G * tt * tt) / tt;
  return { vx, vyN, popReq: vyReq - vyN, popMax: 1.3 + 0.1 * s.air, popMin: -(2.2 + 0.15 * s.air) };
}

function wantsJump(r: Rider, J: BmxJump, t: number, ctx: Context) {
  const p = jumpPlan(r, J);
  if (p.popReq <= p.popMax - 0.1) return true;
  const pSend = Math.max(0, (r.s.risk - 4) * 0.11) * (0.6 + 0.4 * ctx.m);
  if (rnd(r.key + "|send|" + J.id) < pSend) {
    push(ctx, { t, type: "send", id: r.id, x: r.x, jump: J.name });
    return true;
  }
  r.rolls++;
  push(ctx, { t, type: "roll", id: r.id, x: r.x, jump: J.name });
  return false;
}

function launch(r: Rider, J: BmxJump, t: number, ctx: Context) {
  const p = jumpPlan(r, J);
  const s = r.s;
  const pop = clamp(p.popReq, p.popMin, p.popMax);
  const sigma = (1.0 - 0.07 * s.air) * ctx.m * 0.9;
  const err = gauss(r.key + "|jump|" + J.id) * sigma + 0.04 * (s.risk - 5);
  const vy = p.vyN + pop + err;
  // flight time, for the trick and landing poses
  let dur = 0.3;
  for (let tt = 0.1; tt < 3; tt += 0.02) {
    const xx = J.lip + p.vx * tt;
    if (J.h + vy * tt - 0.5 * G * tt * tt <= groundY(xx, r.lat)) { dur = tt; break; }
  }
  const whip = s.risk >= 6 && dur > 0.7 && rnd(r.key + "|whip|" + J.id) < 0.2 + 0.04 * (s.risk - 6);
  r.mode = M_AIR;
  r.air = { x0: J.lip, y0: J.h, vx: p.vx, vy, t0: t, J, whip, dur };
  r.x = J.lip;
  r.y = J.h;
  r.pitch = J.th;
}

function air(r: Rider, t: number, ctx: Context) {
  const A = r.air;
  if (!A) return;
  const ta = t - A.t0;
  const nx = A.x0 + A.vx * ta;
  const ny = A.y0 + A.vy * ta - 0.5 * G * ta * ta;
  const gy = groundY(nx, r.lat);
  if (ta > 0.1 && ny <= gy) { land(r, A, nx, gy, A.vx, A.vy - G * ta, t, ctx); return; }
  r.x = nx;
  r.y = ny;
}

function land(r: Rider, A: Air, x: number, gy: number, vx: number, vy: number, t: number, ctx: Context) {
  const J = A.J, s = r.s;
  const sl = slopeAt(x);
  const n = Math.sqrt(1 + sl * sl);
  const vt = (vx + vy * sl) / n;
  const vn = (vx * sl - vy) / n;
  const absorb = 5.0 + 0.25 * s.air;
  let kind: "clean" | "case" | "over" = "clean";
  if (x < J.sweetA - 0.2) kind = "case";
  else if (x > J.sweetB + 0.2) kind = "over";
  const over = vn - absorb;
  let pc = over > 0 ? 0.045 * over * over + 0.035 * over : 0;
  if (kind === "case" && sl > 0.45) pc += 0.12;
  pc = Math.min(0.9, pc * (0.75 + 0.25 * ctx.m) * (0.85 + 0.03 * s.risk));
  r.mode = M_RIDE;
  r.air = null;
  r.x = x;
  r.y = gy;
  r.v = clamp(vt - 0.3 * Math.max(0, vn - 2.8), 1.2, 18);
  if (x >= J.sweetA && x <= J.sweetB) r.v += 0.08 * s.air - (A.whip ? 0.25 : 0);
  r.roller = rollerAt(x);
  if (kind !== "clean") r.mistakes++;
  if (rnd(r.key + "|land|" + J.id) < pc) {
    crash(r, t, kind === "clean" ? "land" : kind, 0.8 + Math.min(0.7, Math.max(0, over) * 0.15), ctx, 0, J.name);
    return;
  }
  if (kind === "case") { r.wobbleUntil = t + 0.45; r.pose = -1; push(ctx, { t, type: "case", id: r.id, x, jump: J.name }); }
  else if (kind === "over") { r.wobbleUntil = t + 0.45; r.pose = -1; push(ctx, { t, type: "over", id: r.id, x, jump: J.name }); }
  else if (vn > absorb - 0.6) { r.wobbleUntil = t + 0.3; r.pose = -0.8; push(ctx, { t, type: "wobble", id: r.id, x, jump: J.name }); }
  else if (A.whip) push(ctx, { t: A.t0 + A.dur * 0.4, type: "whip", id: r.id, x: A.x0 + A.vx * A.dur * 0.4, jump: J.name });
}

function crash(r: Rider, t: number, cause: BmxCrashCause, sev: number, ctx: Context, by: number, where?: string) {
  r.crashes++;
  const ck = r.key + "|crash|" + r.crashes;
  r.mode = M_CRASH;
  r.air = null;
  r.crash = {
    t0: t, x0: r.x, v0: Math.max(2.5, r.v * 0.72), sev, cause, by: by || 0,
    down: 0.6 + 1.3 * rnd(ck + "|down") + 0.5 * sev,
    dnf: rnd(ck + "|dnf") < 0.045 * Math.min(ctx.m, 1.5) * sev,
    // +1 tumbles backwards, -1 over the bars.
    spin: cause === "loopout" ? 1 : cause === "nosedive" || cause === "mandrop" ? -1 : rnd(ck + "|spin") < 0.5 ? -1 : 1,
  };
  r.v = r.crash.v0;
  r.rot = 0;
  r.bikeRot = 0;
  r.slipUntil = -1;
  r.wobbleUntil = -1;
  r.man = null;
  r.loopUntil = -1;
  r.manLift = 0;
  push(ctx, { t, type: "crash", id: r.id, x: r.x, cause, other: by || 0, sec: where || sectionName(r.x) });
}

function crashStep(r: Rider, t: number) {
  const C = r.crash;
  if (!C) return;
  const tc = t - C.t0;
  const dec = 7;
  const tStop = C.v0 / dec;
  const ts = Math.min(tc, tStop);
  const sv = Math.max(0, C.v0 - dec * ts);
  r.x = C.x0 + C.v0 * ts - 0.5 * dec * ts * ts;
  r.y = groundY(r.x, r.lat);
  r.v = sv;
  r.rot += C.spin * (sv * 2.4 + 1.2) * DT;
  r.bikeRot += -C.spin * (sv * 1.5 + 0.6) * DT;
  if (tc >= tStop + 0.15) { r.mode = M_DOWN; r.downUntil = t + C.down; r.v = 0; }
}

function isDown(r: Rider) {
  return r.mode === M_CRASH || r.mode === M_DOWN || r.mode === M_REMOUNT || r.mode === M_DNF;
}

function interact(ctx: Context, t: number) {
  const rs = ctx.riders;
  for (const q of rs) q.draft = 0;
  for (let i = 0; i < N_RIDERS; i++) {
    const a = rs[i];
    if (a.mode !== M_RIDE) continue;
    let pushLat = 0;
    const pack = a.x > BERMS[0].a;
    for (let j = 0; j < N_RIDERS; j++) {
      if (i === j) continue;
      const b = rs[j];
      const dx = b.x - a.x;
      if (dx < -1.6 || dx > 6) continue;
      const dl = Math.abs(a.lat - b.lat);
      if (isDown(b)) {
        if (dx > -0.3 && dl < 0.15) { obstacle(a, b, dx, dl, t, ctx); if (a.mode !== M_RIDE) break; }
        continue;
      }
      if (b.mode !== M_RIDE && b.mode !== M_FIN) continue;
      if (Math.abs(dx) < 1.7 && dl < 0.13) pushLat += (a.lat < b.lat ? -1 : 1) * (0.13 - dl) * (a.lat === b.lat ? (a.i < b.i ? -1 : 1) : 1);
      if (pack && b.mode === M_RIDE && dx > 0.4) {
        if (dx < DRAFT_LEN && dl < DRAFT_W) a.draft = Math.max(a.draft, (1 - (dx - 0.4) / (DRAFT_LEN - 0.4)) * (1 - dl / DRAFT_W));
        // closing in on the rider ahead: pull out to the side with room and go past
        if (dx > 0.5 && dx < 4 && dl < 0.14 && a.v > b.v + 0.15 && t >= a.passUntil && bermAt(a.x) < 0) {
          let sd = a.lat < b.lat ? -1 : a.lat > b.lat ? 1 : a.i < b.i ? -1 : 1;
          if (b.lat + sd * 0.2 < 0.05 || b.lat + sd * 0.2 > 0.95) sd = -sd;
          a.passLat = clamp(b.lat + sd * 0.2, 0.05, 0.95);
          a.passUntil = t + 0.8;
        }
      }
      if (b.mode !== M_RIDE || dx < 0 || dx > 1.1 || dl > 0.1) continue;
      const bi = bermAt(a.x);
      if (bi >= 0 && bermAt(b.x) === bi) {
        const key = (a.id < b.id ? a.id + "-" + b.id : b.id + "-" + a.id) + "@" + bi;
        if (!ctx.contacts.has(key)) { ctx.contacts.add(key); contact(a, b, bi, t, ctx); if (a.mode !== M_RIDE) break; }
      }
      if (dx < 0.8 && dl < 0.08 && a.v > b.v) a.v -= (a.v - b.v) * 0.25;
    }
    if (a.mode === M_RIDE && pushLat !== 0) a.lat = clamp(a.lat + clamp(pushLat * 6, -0.6, 0.6) * DT, 0.03, 0.97);
    if (a.draft > 0.3) a.draftT = t;
  }
}

function obstacle(a: Rider, b: Rider, dx: number, dl: number, t: number, ctx: Context) {
  if (a.v < 4) return;
  const key = b.id + "#" + b.crashes;
  if (!a.seen) a.seen = new Set();
  if (!a.seen.has(key)) {
    a.seen.add(key);
    const inBerm = zoneAt(a.x) === Z_BERM;
    let p = 0.9 + 0.02 * (a.s.berm - 5) - 0.12 * (ctx.m - 1) - (inBerm ? 0.08 : 0) - (dx < 2 ? 0.2 : 0) - (a.v > 12 ? 0.04 : 0);
    p = clamp(p, 0.2, 0.97);
    if (rnd(a.key + "|avoid|" + key) < p) {
      a.avoidUntil = t + 0.9;
      a.avoidLat = clamp(b.lat + (a.lat <= b.lat ? -0.3 : 0.3), 0.03, 0.97);
      if (a.avoidLat === 0.03 || a.avoidLat === 0.97) a.avoidLat = clamp(b.lat + (a.lat <= b.lat ? 0.3 : -0.3), 0.03, 0.97);
      a.v = Math.max(1.5, a.v - 1.4);
      if (!(t - (a.avoidEvT ?? -9) < 1.2)) { a.avoidEvT = t; push(ctx, { t, type: "avoid", id: a.id, x: a.x, other: b.id }); }
    } else a.doom = b.id;
  }
  if (a.doom === b.id && dx < 0.9 && dl < 0.15) {
    a.doom = null;
    crash(a, t, "pileup", 0.85, ctx, b.id);
  }
}

function contact(a: Rider, b: Rider, bi: number, t: number, ctx: Context) {
  const k = "c|" + a.key + "|" + b.id + "|" + bi;
  const u = rnd(k);
  const sec = BERMS[bi].label;
  const pTangle = 0.045 * ctx.m * (0.6 + (a.s.risk + b.s.risk) / 20);
  const pBlock = clamp(0.22 + 0.05 * (a.s.risk - 5) + 0.045 * (a.s.berm - b.s.berm), 0.05, 0.75);
  if (u < pTangle) {
    const w = rnd(k + "|who");
    push(ctx, { t, type: "tangle", id: a.id, x: a.x, other: b.id, sec });
    if (w < 0.4) crash(b, t, "tangle", 0.9, ctx, a.id, sec);
    else if (w < 0.8) crash(a, t, "tangle", 0.9, ctx, b.id, sec);
    else { crash(a, t, "tangle", 0.9, ctx, b.id, sec); crash(b, t, "tangle", 0.9, ctx, a.id, sec); }
  } else if (u < pTangle + pBlock) {
    a.v += 0.7;
    b.v = Math.max(3, b.v - 1.9);
    b.pushOut = 0.32;
    b.wobbleUntil = t + 0.4;
    push(ctx, { t, type: "block", id: a.id, x: a.x, other: b.id, sec });
  } else {
    a.v = Math.max(3, a.v - 0.8);
    b.v = Math.max(3, b.v - 0.5);
    push(ctx, { t, type: "contact", id: a.id, x: a.x, other: b.id, sec });
  }
}

function visual(r: Rider, t: number) {
  const md = r.mode;
  if (md === M_RIDE || md === M_FIN || md === M_GATE) {
    const tp = Math.atan(slopeAt(r.x));
    r.pitch += (tp - r.pitch) * Math.min(1, 16 * DT);
    const c = curvAt(r.x);
    r.pose += (clamp(-c * 1.1, -1, 1) - r.pose) * Math.min(1, 10 * DT);
    // How far the front wheel is up: 1 a held manual, 1.4 the moment a loop-out is caught.
    const lift = md !== M_RIDE ? 0 : t < r.loopUntil ? 1.4 : r.man && r.x < r.man.x1 ? 1 : 0;
    r.manLift += (lift - r.manLift) * Math.min(1, (lift > r.manLift ? 9 : 13) * DT);
    // aux in RIDE: 2 feet off the pedals (gate slip); 0 to 1.45 the manual
    // lift, the bike pivoting on the back wheel; below 0 a stumble fading back to 0.
    if (md === M_RIDE && t < r.slipUntil) r.aux = 2;
    else if (md === M_RIDE && r.manLift > 0.3) r.aux = Math.min(1.45, r.manLift);
    else if (md === M_RIDE && t < r.wobbleUntil) r.aux = -clamp((r.wobbleUntil - t) / 0.45, 0.2, 1);
    else r.aux = md === M_RIDE && r.manLift > 0.02 ? r.manLift : 0;
  } else if (md === M_AIR && r.air) {
    const A = r.air;
    const ta = t - A.t0;
    const vyNow = A.vy - G * ta;
    const near = ta > A.dur - 0.22;
    const tp = near ? Math.atan(slopeAt(r.x + 0.4)) : clamp(Math.atan2(vyNow, A.vx) * 0.5, -0.5, 0.55);
    r.pitch += (tp - r.pitch) * Math.min(1, (near ? 12 : 5) * DT);
    r.pose += ((near ? -0.7 : 0.55) - r.pose) * Math.min(1, 8 * DT);
    r.aux = A.whip ? Math.sin(clamp(ta / A.dur, 0, 1) * Math.PI) * 2 : 0;
  } else if (md === M_CRASH || md === M_DOWN || md === M_DNF) {
    r.aux = r.rot;
    r.pose = r.bikeRot;
  } else if (md === M_REMOUNT) {
    const p = clamp((t - r.remountAt) / 0.85, 0, 1);
    r.aux = p;
    r.pose = r.bikeRot * (1 - p);
    r.pitch = Math.atan(slopeAt(r.x));
  }
  // The crank angle falls while pedaling: drawn with y up and the rider heading
  // toward +x, that turns the cranks clockwise on screen, the same way as the
  // wheels, so the rider pedals forward.
  if (r.pedal && md === M_RIDE) r.crank -= r.v * 1.43 * DT;
  else if (md !== M_CRASH && md !== M_DOWN && md !== M_DNF) {
    const target = Math.round(r.crank / Math.PI) * Math.PI;
    r.crank += (target - r.crank) * Math.min(1, 6 * DT);
  }
}
