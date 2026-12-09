import {
  SLALOM_FENCE_X,
  SLALOM_FINISH_Y as FINISH,
  SLALOM_GATE_COUNT as GATES,
  SLALOM_GATE_SPACING,
  SLALOM_LANE_GAP,
  SLALOM_SPLIT_GATES,
  SLALOM_START_Y,
  getSlalomCourseX,
  getSlalomGateY as gateY,
  getSlalomIdealLine,
  getSlalomLaneX,
  getSlalomSection,
  slalomRolls,
  type SlalomSectionId,
  type SlalomSide,
} from "./course.js";
import { rollSlalomKey as rnd, rollSlalomRange as range } from "./random.js";

// The BK Slalom race model: two riders, A and B, down the parallel giant
// slalom, stepped 60 times a second. The riders are identical: no names, no
// stats. Everything that separates them comes from the seed: the start
// reaction, the day's form, how sharp each turn is and how well it flows,
// and the line judged at every gate (clean, late, an edge catch that can end
// in a fall, or, very rarely, a missed gate and a disqualification). Every
// turn scrubs a little speed round the pole and drives out of it. A rider
// who sees the other ahead chases: faster the further behind, with more
// mistakes. Units are metres and seconds.
//
// Both riders run in RED's course frame, so the course they race on can
// never touch the race: the seed's last character only decides which course
// rider A takes (the course draw: even is RED, odd is BLUE), and the rider on
// BLUE is moved across onto the right-hand course, set the same way as RED's,
// at the end. Since the race reads the first 63 characters alone and the last
// one is a fair coin, RED wins exactly half the races, however the model
// favours A or B.

// Bumped whenever a change would run a stored seed differently.
export const slalomEngineVersion = "slalom-v3";

export const SLALOM_DT = 1 / 60;
const DT = SLALOM_DT;

export const slalomRaceRules = {
  // A race not decided after this long is decided on gates passed.
  maxTime: 60,
  // The race runs on this long after it is decided, then stops.
  tail: 1.5,
  // Start reaction (s) and the day's form (a speed factor): small, so that
  // neither rider is simply faster all the way down.
  reaction: [0.05, 0.25],
  form: [0.998, 1.002],
  // Time lost on a late line and an edge catch (s): a lost tenth or two,
  // which a rider can still win back, unless the edge catch ends in a fall.
  lateLoss: [0.05, 0.25],
  edgeLoss: [0.1, 0.3],
  // The judge's flag goes up this long after a missed gate.
  dsqDelay: 0.5,
  // A finish decided by less than this (s) is a photo finish, too close to
  // call by eye and judged on the photo; the leader coming within
  // photoReach (m) of the line starts its slow motion.
  photoGap: 0.05,
  photoReach: 4,
} as const;

const MAX_STEPS = Math.round(slalomRaceRules.maxTime / DT);
const TAIL = slalomRaceRules.tail;
const G = 9.81;

// Speed. u, the speed down the fall line, relaxes towards the section's top
// speed: du/dt = K (top^2 - u^2), so a change of pitch takes about 1 / (2K)
// = 30 m to settle. Top speeds (m/s at form 1) by distance down the course,
// linear between the knots: a steep top (about 81 km/h), the flatter
// middle (76 km/h), the steepest bottom (84 km/h), and the finish pitch,
// run nearly straight, the fastest (87 km/h).
const K = 1 / 60;
const speedKnots: readonly (readonly [number, number])[] = [
  [-1, 20.85],
  [20, 20.85],
  [35, 22.44],
  [135, 22.44],
  [150, 21.05],
  [235, 21.05],
  [255, 23.24],
  [370, 23.24],
  [385, 24.23],
];
// Pushing out of the start gate, and off again after a fall (m/s^2,
// fading to nothing over PUSH_TIME).
const START_PUSH = 6;
const RESTART_PUSH = 6;
const PUSH_TIME = 1.5;
// The roll: braking up its face, a push down its back, a little lost overall.
const ROLL_PUSH = 1.6;
const ROLL_DRAG = 0.3;
// The turn rhythm. Through each gate's turn the rider scrubs speed, from
// SCRUB_FROM to SCRUB_TO metres past the pole, slowest just as the turn
// comes round, then drives out of it, building speed down to the next turn.
// Both pull on u (m/s^2) in proportion to u^2, up to TURN u^2 times the
// section's factor (sectionTurn), so a turn takes the same share of the
// speed at any pace; the drive gives back what an average turn scrubs. A
// carved giant slalom turn costs little: about 7% from the fastest point to
// the slowest on the steep pitches, 4% on the flat.
const TURN = 0.01;
const SCRUB_FROM = -5;
const SCRUB_TO = 4;
const SCRUB_LENGTH = SCRUB_TO - SCRUB_FROM;
const DRIVE_LENGTH = SLALOM_GATE_SPACING - SCRUB_LENGTH;
const DRIVE_SHARE = SCRUB_LENGTH / DRIVE_LENGTH;
// How sharp each turn is: it scrubs 1 ± TURN_SPREAD times an average turn
// (the average of two rolls). Under 1 a sharper turn carries speed out of
// it; over 1 a scrappier one costs speed.
const TURN_SPREAD = 0.53;
// How well each turn flows: the rider's top speed through it is 1 + flow
// times the section's, with flow drawn per turn around 0 (FLOW_SIGMA, about
// 2 km/h) and carrying FLOW_CARRY of the last turn's into the next. These
// small gains and losses, turn after turn, swap the lead in a close race.
const FLOW_SIGMA = 0.035;
const FLOW_CARRY = 0.3;

// Gate judgments. A gate is judged when the rider is this far above it, and
// an edge catches this far above the pole.
const JUDGE_AHEAD = 8;
const EDGE_BEFORE = 1;

type GateRisk = {
  late: number;
  lateLoss: readonly [number, number];
  edge: number;
  // Chance an edge catch ends in a fall, for an average edge.
  fall: number;
};

// The middle section punishes a late line most; the bottom is where edges
// catch and riders fall.
const sectionRisk: Record<Exclude<SlalomSectionId, "start">, GateRisk> = {
  upper: { late: 0.048, lateLoss: [0.05, 0.2], edge: 0.01, fall: 0.084 },
  middle: { late: 0.072, lateLoss: [0.1, 0.25], edge: 0.01, fall: 0.084 },
  lower: { late: 0.072, lateLoss: [0.05, 0.2], edge: 0.024, fall: 0.12 },
  finish: { late: 0.06, lateLoss: [0.05, 0.2], edge: 0.016, fall: 0.09 },
};
// The turn rhythm's strength by section: the steep pitches, faster, load the
// board more and scrub more through each turn than the flat middle.
const sectionTurn: Record<Exclude<SlalomSectionId, "start">, number> = {
  upper: 1.25,
  middle: 0.7,
  lower: 1.25,
  finish: 0.9,
};
// A missed gate: almost never from a clean line, mostly straight after a
// late line or an edge catch.
const MISS_BASE = 0.00012;
const MISS_AFTER_LATE = 0.0022;
const MISS_AFTER_EDGE = 0.0065;
// The chase. Racing side by side, a rider sees how far the other is ahead
// and pushes harder the further behind they are, flat out from CHASE_GAP
// (s) behind. The push builds and eases with time constant CHASE_TAU (s),
// so a rider who draws level eases off within a few tenths and goes only a
// little past: the leader at a split wins about half the races through
// gate 10 and more after it, though a lead under 0.2 s at gate 10 wins
// only about 49%. Flat out, their top speed is CHASE_SPEED higher and
// mistakes (and falls from an edge) are CHASE_RISK (CHASE_FALL) times as
// likely; a lighter chase gains and risks in proportion. A gap in metres
// is read as time at the two riders' mean speed, never under
// CHASE_MIN_SPEED (m/s).
const CHASE_GAP = 0.12;
const CHASE_TAU = 0.4;
const CHASE_SPEED = 0.055;
const CHASE_RISK = 1.15;
const CHASE_FALL = 1.05;
const CHASE_MIN_SPEED = 8;

// How a lost time is taken off the rider's speed: it ramps in over `ramp`
// seconds and fades with time constant `tau`, and the time lost is the area
// under that curve.
const LATE_RAMP = 0.25;
const LATE_TAU = 0.7;
const EDGE_RAMP = 0.12;
const EDGE_TAU = 1;

// Falls: the wobble turns into a fall this long after the edge catches; the
// rider tumbles, slides to a stop, lies there a moment and gets up. One fall
// in DNF_CHANCE does not get up.
const WOBBLE_MIN = 0.6;
const WOBBLE_SPAN = 0.6;
const FALL_DELAY = 0.3;
const FALL_TIME = 0.35;
const FALL_DECEL = 12;
const SLIDE_DECEL = 12;
const LIE_TIME = [0.1, 0.4] as const;
const GET_UP_TIME = [0.5, 0.9] as const;
const DNF_CHANCE = 0.07;
// A disqualified rider stands up and stops; a finished one skids to a stop.
const DSQ_DECEL = 4.5;
const FINISH_DECEL = 4;

// Lead changes need the new leader this far ahead (m), at most once a second.
const LEAD_MARGIN = 0.5;
const LEAD_HOLD = 1;

// The recorded frames hold these numbers per rider per step:
//
//   0 x        across the slope (m): RED's lane centre is -6, BLUE's +6;
//              always 0.25 m or more inside the fences
//   1 y        down the fall line (m): start line 0, finish line 420
//   2 heading  direction of travel against the fall line (rad), + towards +X
//   3 turn     which way the line bends: 1 towards +X, -1 towards -X
//   4 lean     carving inclination into the turn, 0..1
//   5 speed    speed down the fall line (m/s)
//   6 state    index into slalomRiderStates
//   7 stateT   progress through the state, 0..1 (see slalomRiderStates)
//   8 skid     sideways slip, 0..1 (1 is the board fully across)
//   9 spray    snow thrown up, 0..1
//
// Step k (race time k * SLALOM_DT) starts at k * 2 * SLALOM_FRAME_FIELDS;
// RED's rider comes first, then BLUE's. Read them with sampleSlalomFrame.
export const SLALOM_FRAME_FIELDS = 10;
const FIELDS = SLALOM_FRAME_FIELDS;

// A rider's state on screen, with what stateT measures in each:
//   ready     waiting in the start gate; stateT runs to 1 at the push-off
//   carve     carving a turn (carveToe or carveHeel by `turn`)
//   tuck      running straight, or crossing between two turns (lean < 0.15)
//             for carve and tuck, stateT is the phase between two gates: 0
//             at a gate, 0.5 halfway to the next
//   wobble    an edge caught; stateT through the wobble
//   fall      going down; stateT through the tumble
//   slide     sliding to a stop, then lying still; stateT through both
//   getUp     getting back up; stateT through it
//   dsq       a missed gate: standing up and stopping at the side of the
//             course; stateT through the stop
//   dnf       down for good; stateT over the first second
//   finished  across the line, skidding to a stop; stateT over 2.5 s
export const slalomRiderStates = [
  "ready",
  "carve",
  "tuck",
  "wobble",
  "fall",
  "slide",
  "getUp",
  "dsq",
  "dnf",
  "finished",
] as const;

export type SlalomRiderState = (typeof slalomRiderStates)[number];

const S_READY = 0;
const S_CARVE = 1;
const S_TUCK = 2;
const S_WOBBLE = 3;
const S_FALL = 4;
const S_SLIDE = 5;
const S_GET_UP = 6;
const S_DSQ = 7;
const S_DNF = 8;
const S_FINISHED = 9;

// The race's own modes.
const READY = 0;
const RIDE = 1;
const WOBBLE = 2;
const FALL = 3;
const SLIDE = 4;
const GET_UP = 5;
const DSQ = 6;
const DNF = 7;
const FINISHED = 8;

// The line judged at the last gate.
const CLEAN = 0;
const LATE = 1;
const EDGE = 2;
const FELL = 3;
const MISS = 4;

export type SlalomEventType =
  | "start"
  | "split"
  | "leadChange"
  | "late"
  | "edge"
  | "fall"
  | "getUp"
  | "miss"
  | "dsq"
  | "dnf"
  | "finish"
  | "photoFinish";

export type SlalomRaceEvent = {
  // Race time in seconds, from the gates opening.
  t: number;
  type: SlalomEventType;
  // The rider it happened to; for a split, a lead change or a photo finish,
  // the rider ahead.
  side: SlalomSide;
  // The gate it happened at (late, edge, fall, miss, dsq, split), or the
  // last gate passed (getUp, dnf, leadChange).
  gate?: number;
  // start: the reaction time (s).
  reaction?: number;
  // split and photoFinish: how far ahead `side` is (s).
  gap?: number;
  // split: 1, 2 or 3, for gates 5, 10 and 15.
  split?: number;
  // late and edge: the time the mistake costs (s).
  loss?: number;
  // finish: the rider's time (s).
  time?: number;
};

export type SlalomRiderStatus = "finished" | "dsq" | "dnf";

// How the race was decided: the winner crossed the line with the other rider
// still racing ("finish"), or the other rider was out first.
export type SlalomDecision = "finish" | "dsq" | "dnf";

export type SlalomRiderResult = {
  side: SlalomSide;
  status: SlalomRiderStatus;
  // Time across the line in seconds, to 1/1000 s; null when out.
  time: number | null;
  falls: number;
  // Gates passed, 0 to 20.
  gates: number;
  // Times at gates 5, 10 and 15, to 1/1000 s; null where not passed.
  splits: (number | null)[];
  // Start reaction, to 1/1000 s.
  reaction: number;
};

export type SlalomRace = {
  seed: string;
  // The course rider A drew; rider B took the other one.
  aSide: SlalomSide;
  winner: SlalomSide;
  decidedBy: SlalomDecision;
  // Race time of the decision: the winner crossing the line, or the second
  // rider out (the dsq or dnf call) when both are out.
  decidedAt: number;
  // The race stops here: decidedAt + tail.
  endTime: number;
  // The winner's lead across the line (s, to 1/1000) when both finished.
  margin: number | null;
  // A photo finish: the race time the leader came within photoReach of the
  // line; null for any other finish.
  photoT: number | null;
  riders: Record<SlalomSide, SlalomRiderResult>;
  // In time order.
  events: SlalomRaceEvent[];
  // Steps run up to endTime; the frames hold steps + 1 instants.
  steps: number;
  // Recorded only when asked; see SLALOM_FRAME_FIELDS.
  frames: Float32Array | null;
};

type Deficit = { t0: number; ramp: number; tau: number; d0: number };

// What a judged gate leaves on the rider's line, for the replay only.
type Mark = {
  kind: "late" | "edge" | "miss";
  // +1 or -1: the outside of the turn at the gate, in RED's frame.
  out: number;
  amp: number;
  y0: number;
};

type Visual = {
  x: number;
  heading: number;
  turn: number;
  lean: number;
  state: number;
  stateT: number;
  skid: number;
  spray: number;
  // Off the line after a fall, drifting back once riding again.
  drift: number;
  // Heading when the rider went down or got up, and when they got up: the
  // heading blends back into the line over half a second.
  upHeading: number;
  upAt: number;
  // Where a disqualified rider began to stop.
  dsqX: number;
  dsqY: number;
  dsqH: number;
  mode: number;
};

type Rider = {
  i: 0 | 1;
  key: string;
  reaction: number;
  form: number;
  mode: number;
  modeT0: number;
  modeDur: number;
  y: number;
  // Speed down the fall line before any time lost, and as ridden.
  u: number;
  v: number;
  push: number;
  pushT0: number;
  deficits: Deficit[];
  // Each gate's turn quality, by gate number (see TURN_SPREAD), and how
  // well each turn flows (see FLOW_SIGMA), by turnGateAt.
  turns: number[];
  flow: number[];
  // How hard the rider chases, 0 to 1 (flat out), easing to 0 once ahead.
  chase: number;
  nextGate: number;
  judged: number;
  line: number;
  edge: { gate: number; loss: number; fall: boolean } | null;
  missGate: number;
  fallAt: number;
  fallGate: number;
  lie: number;
  getUp: number;
  dnf: boolean;
  gateTimes: number[];
  gates: number;
  lastGateT: number;
  falls: number;
  finishT: number | null;
  // When the rider dropped out of contention (the missed gate, or staying
  // down), and when that was called (the dsq flag, the dnf).
  outFrom: number | null;
  outT: number | null;
  status: SlalomRiderStatus | null;
  // First within photoReach of the line.
  nearT: number | null;
  marks: Mark[];
  vis: Visual;
};

type RaceEventDraft = Omit<SlalomRaceEvent, "side"> & { rider: 0 | 1 };

type Context = {
  events: RaceEventDraft[];
  riders: [Rider, Rider];
  // Gates passed this step: rider index and gate.
  crossed: [0 | 1, number][];
  leader: number;
  lastLeadT: number;
  leadOpen: boolean;
};

const seedPattern = /^[0-9a-f]{64}$/;

// A seed is 64 lowercase hex characters (32 random bytes).
export function isSlalomSeed(seed: unknown): seed is string {
  return typeof seed === "string" && seedPattern.test(seed);
}

// The course draw: the seed's last character, even for RED and odd for BLUE,
// is the course rider A takes.
export function getSlalomASide(seed: string): SlalomSide {
  return parseInt(seed.charAt(seed.length - 1), 16) % 2 === 0 ? "RED" : "BLUE";
}

export function getOtherSlalomSide(side: SlalomSide): SlalomSide {
  return side === "RED" ? "BLUE" : "RED";
}

// Race times are kept to 1/1000 s.
export function roundSlalomTime(seconds: number): number {
  return Math.round(seconds * 1000) / 1000;
}

const round3 = roundSlalomTime;

function clamp(value: number, min: number, max: number) {
  return value < min ? min : value > max ? max : value;
}

function smooth(u: number) {
  const p = clamp(u, 0, 1);
  return p * p * (3 - 2 * p);
}

// Lookup tables for the top speed, the roll, and the turn rhythm's scrub
// and drive shapes (0 to 1; see turnPull), every quarter metre.
const TABLE_Y0 = -2;
const TABLE_STEP = 0.25;
const TABLE_SIZE = Math.ceil((FINISH + 80 - TABLE_Y0) / TABLE_STEP) + 1;
const topSpeedTable = new Float64Array(TABLE_SIZE);
const rollTable = new Float64Array(TABLE_SIZE);
const scrubTable = new Float64Array(TABLE_SIZE);
const driveTable = new Float64Array(TABLE_SIZE);

for (let index = 0; index < TABLE_SIZE; index += 1) {
  const y = TABLE_Y0 + index * TABLE_STEP;
  let top = speedKnots[speedKnots.length - 1][1];

  for (let k = 0; k < speedKnots.length; k += 1) {
    const [ky, kv] = speedKnots[k];

    if (y <= ky) {
      if (k === 0) {
        top = kv;
      } else {
        const [py, pv] = speedKnots[k - 1];
        top = pv + ((kv - pv) * (y - py)) / (ky - py);
      }
      break;
    }
  }

  let roll = 0;

  for (const bump of slalomRolls) {
    const p = (y - (bump.y - bump.length / 2)) / bump.length;

    if (p > 0 && p < 1) {
      roll += -ROLL_PUSH * Math.sin(2 * Math.PI * p) - ROLL_DRAG * Math.sin(Math.PI * p);
    }
  }

  topSpeedTable[index] = top;
  rollTable[index] = roll;

  const gate = turnGateAt(y);

  if (gate >= 1 && gate <= GATES) {
    const s = y - gateY(gate);

    if (s < SCRUB_TO) {
      scrubTable[index] = Math.sin((Math.PI * (s - SCRUB_FROM)) / SCRUB_LENGTH) ** 2;
    } else {
      driveTable[index] = Math.sin((Math.PI * (s - SCRUB_TO)) / DRIVE_LENGTH) ** 2;
    }
  }
}

function lookup(table: Float64Array, y: number) {
  const f = (y - TABLE_Y0) / TABLE_STEP;

  if (f <= 0) return table[0];

  const i = Math.floor(f);

  if (i >= TABLE_SIZE - 1) return table[TABLE_SIZE - 1];

  return table[i] + (table[i + 1] - table[i]) * (f - i);
}

const gateRisk: GateRisk[] = [sectionRisk.upper];
const gateTurn: number[] = [1];

for (let n = 1; n <= GATES; n += 1) {
  const id = getSlalomSection(gateY(n)).id;

  gateRisk.push(id === "start" ? sectionRisk.upper : sectionRisk[id]);
  gateTurn.push(id === "start" ? 1 : sectionTurn[id]);
}

// The outside of the turn at gate n, in RED's frame: odd gates turn round a
// pole on the fence side, even gates round one on the course's middle side.
function outsideAt(gate: number) {
  return gate % 2 === 1 ? -1 : 1;
}

// The gate whose turn the rider is in at y: a turn runs from its scrub,
// SCRUB_FROM past the pole, to the next gate's.
function turnGateAt(y: number) {
  return Math.floor((y - gateY(0) - SCRUB_FROM) / SLALOM_GATE_SPACING);
}

// The turn rhythm's pull on u at y, per u^2 (1/m): the scrub, the turn's
// quality times an average one, then the drive, the same in every turn of a
// section.
function turnPull(r: Rider, y: number) {
  const gate = turnGateAt(y);

  if (gate < 1 || gate > GATES) return 0;

  return (
    TURN *
    gateTurn[gate] *
    (DRIVE_SHARE * lookup(driveTable, y) - r.turns[gate] * lookup(scrubTable, y))
  );
}

// How well each turn flows, by turnGateAt from the start (0) to past the
// last gate (GATES + 1): a mean-zero draw for each turn, near normal (the sum
// of three rolls) with spread FLOW_SIGMA, carrying FLOW_CARRY of the last.
function rollFlow(key: string) {
  const flow: number[] = [];
  const fresh = FLOW_SIGMA * Math.sqrt(1 - FLOW_CARRY * FLOW_CARRY);
  let f = 0;

  for (let gate = 0; gate <= GATES + 1; gate += 1) {
    const k = `${key}|g${gate}|flow`;
    const z = 2 * (rnd(`${k}|a`) + rnd(`${k}|b`) + rnd(`${k}|c`) - 1.5);

    f = gate === 0 ? FLOW_SIGMA * z : FLOW_CARRY * f + fresh * z;
    flow.push(f);
  }

  return flow;
}

function makeRider(seed63: string, i: 0 | 1): Rider {
  const key = `${seed63}|${i === 0 ? "A" : "B"}`;
  const [rMin, rMax] = slalomRaceRules.reaction;
  const [fMin, fMax] = slalomRaceRules.form;

  return {
    i,
    key,
    reaction: range(`${key}|reaction`, rMin, rMax),
    // The average of two rolls: most days are near 1.
    form:
      fMin +
      ((fMax - fMin) * (rnd(`${key}|form|a`) + rnd(`${key}|form|b`))) / 2,
    mode: READY,
    modeT0: 0,
    modeDur: 0,
    y: SLALOM_START_Y,
    u: 0,
    v: 0,
    push: 0,
    pushT0: 0,
    deficits: [],
    // Gate 0, the start, has no turn.
    turns: Array.from({ length: GATES + 1 }, (_, gate) =>
      gate === 0
        ? 1
        : 1 +
          TURN_SPREAD *
            (rnd(`${key}|g${gate}|turn|a`) + rnd(`${key}|g${gate}|turn|b`) - 1),
    ),
    flow: rollFlow(key),
    chase: 0,
    nextGate: 1,
    judged: 0,
    line: CLEAN,
    edge: null,
    missGate: 0,
    fallAt: -1,
    fallGate: 0,
    lie: 0,
    getUp: 0,
    dnf: false,
    gateTimes: new Array<number>(GATES + 1).fill(Number.NaN),
    gates: 0,
    lastGateT: Number.POSITIVE_INFINITY,
    falls: 0,
    finishT: null,
    outFrom: null,
    outT: null,
    status: null,
    nearT: null,
    marks: [],
    vis: {
      x: getSlalomLaneX("RED"),
      heading: 0,
      turn: 1,
      lean: 0,
      state: S_READY,
      stateT: 0,
      skid: 0,
      spray: 0,
      drift: 0,
      upHeading: 0,
      upAt: -1,
      dsqX: 0,
      dsqY: 0,
      dsqH: 0,
      mode: READY,
    },
  };
}

// Runs one race from its seed. Pass record to keep every frame for the
// replay; the race is the same either way. Throws for a seed that is not 64
// lowercase hex characters.
export function runSlalomRace(
  seed: string,
  options: { record?: boolean } = {},
): SlalomRace {
  if (!isSlalomSeed(seed)) {
    throw new Error("BK Slalom: a seed is 64 lowercase hex characters.");
  }

  const record = options.record === true;
  const seed63 = seed.slice(0, 63);
  const aSide = getSlalomASide(seed);
  const sides: [SlalomSide, SlalomSide] = [aSide, getOtherSlalomSide(aSide)];
  const riders: [Rider, Rider] = [makeRider(seed63, 0), makeRider(seed63, 1)];
  const [a, b] = riders;
  const ctx: Context = {
    events: [],
    riders,
    crossed: [],
    leader: -1,
    lastLeadT: 0,
    leadOpen: true,
  };
  const buf = record ? new Float32Array((MAX_STEPS + 1) * 2 * FIELDS) : null;

  if (buf) {
    for (const r of riders) visual(r, 0);
    writeFrame(buf, 0, riders, sides);
  }

  let step = 0;
  let decision: number | null = null;
  let recorded = -1;

  while (step < MAX_STEPS) {
    step += 1;
    const t = step * DT;

    ctx.crossed.length = 0;
    for (const r of riders) moveRider(r, t, ctx);
    for (const [index, gate] of ctx.crossed) afterGate(riders[index], gate, ctx);
    chase(ctx);
    trackLead(ctx, t);

    if (decision === null) {
      if (a.finishT !== null || b.finishT !== null) {
        decision = Math.min(
          a.finishT ?? Number.POSITIVE_INFINITY,
          b.finishT ?? Number.POSITIVE_INFINITY,
        );
      } else if (isCalledOut(a, t) && isCalledOut(b, t)) {
        decision = Math.max(a.outT as number, b.outT as number);
      }
    }

    if (recorded < 0) {
      if (buf) {
        for (const r of riders) visual(r, t);
        writeFrame(buf, step, riders, sides);
      }

      if (decision !== null && t >= decision + TAIL) {
        recorded = step;
      }
    }

    // The trailing rider runs on unseen until they finish or drop out, for
    // their time.
    if (recorded >= 0 && isDone(a, t) && isDone(b, t)) break;
  }

  if (recorded < 0) recorded = step;

  for (const r of riders) {
    if (!isDone(r, slalomRaceRules.maxTime)) {
      callOut(r, slalomRaceRules.maxTime, "dnf", ctx);
    }
  }

  const aTime = a.finishT === null ? null : round3(a.finishT);
  const bTime = b.finishT === null ? null : round3(b.finishT);
  let winner: Rider;

  if (aTime !== null && bTime !== null) {
    // The first across the line wins, to the exact crossing the photo shows,
    // even when both times read the same to 1/1000 s. Only an exact tie goes
    // to A; the course draw keeps that fair.
    winner = (b.finishT as number) < (a.finishT as number) ? b : a;
  } else if (aTime !== null || bTime !== null) {
    winner = aTime !== null ? a : b;
  } else {
    // Both out: the more gates passed, then the earlier through the last.
    winner =
      b.gates > a.gates || (b.gates === a.gates && b.lastGateT < a.lastGateT)
        ? b
        : a;
  }

  const loser = winner === a ? b : a;
  const decidedAt =
    winner.finishT ?? Math.max(a.outT as number, b.outT as number);
  const decidedBy: SlalomDecision =
    loser.outFrom !== null && loser.outFrom <= decidedAt
      ? (loser.status as "dsq" | "dnf")
      : "finish";
  const margin =
    aTime !== null && bTime !== null ? round3(Math.abs(aTime - bTime)) : null;
  const photo = margin !== null && margin < slalomRaceRules.photoGap;

  if (photo) {
    ctx.events.push({
      t: decidedAt,
      type: "photoFinish",
      rider: winner.i,
      gap: margin,
    });
  }

  const events = ctx.events
    .map(({ rider, ...event }): SlalomRaceEvent => ({ ...event, side: sides[rider] }))
    .sort((x, y) => x.t - y.t);
  const result = (r: Rider): SlalomRiderResult => ({
    side: sides[r.i],
    status: r.status ?? "dnf",
    time: r.finishT === null ? null : round3(r.finishT),
    falls: r.falls,
    gates: r.gates,
    splits: SLALOM_SPLIT_GATES.map((gate) =>
      Number.isNaN(r.gateTimes[gate]) ? null : round3(r.gateTimes[gate]),
    ),
    reaction: round3(r.reaction),
  });

  return {
    seed,
    aSide,
    winner: sides[winner.i],
    decidedBy,
    decidedAt,
    endTime: decidedAt + TAIL,
    margin,
    photoT: photo ? Math.min(a.nearT ?? Infinity, b.nearT ?? Infinity) : null,
    riders:
      aSide === "RED"
        ? { RED: result(a), BLUE: result(b) }
        : { RED: result(b), BLUE: result(a) },
    events,
    steps: recorded,
    frames: buf ? buf.slice(0, (recorded + 1) * 2 * FIELDS) : null,
  };
}

function isCalledOut(r: Rider, t: number) {
  return r.outT !== null && r.outT <= t;
}

function isDone(r: Rider, t: number) {
  return r.finishT !== null || isCalledOut(r, t);
}

function emit(
  ctx: Context,
  t: number,
  type: SlalomEventType,
  r: Rider,
  extra: Omit<SlalomRaceEvent, "t" | "type" | "side"> = {},
) {
  ctx.events.push({ t, type, rider: r.i, ...extra });
}

function crossTime(t: number, over: number, v: number) {
  return v > 0 ? t - over / v : t;
}

function deficitAt(r: Rider, t: number) {
  let d = 0;
  let keep = 0;

  for (const deficit of r.deficits) {
    const since = t - deficit.t0;

    if (since > deficit.ramp + 6 * deficit.tau) continue;

    r.deficits[keep] = deficit;
    keep += 1;

    if (since <= 0) continue;

    d +=
      since < deficit.ramp
        ? (deficit.d0 * since) / deficit.ramp
        : deficit.d0 * Math.exp(-(since - deficit.ramp) / deficit.tau);
  }

  r.deficits.length = keep;

  return Math.min(d, 0.92);
}

// Takes `loss` seconds off the rider.
function addDeficit(r: Rider, t: number, ramp: number, tau: number, loss: number) {
  r.deficits.push({ t0: t, ramp, tau, d0: loss / (ramp / 2 + tau) });
}

function moveRider(r: Rider, t: number, ctx: Context) {
  const prevY = r.y;

  switch (r.mode) {
    case READY: {
      if (t < r.reaction) return;

      r.mode = RIDE;
      r.modeT0 = r.reaction;
      r.push = START_PUSH;
      r.pushT0 = r.reaction;
      emit(ctx, r.reaction, "start", r, { reaction: round3(r.reaction) });
      ride(r, t, t - r.reaction);
      afterMove(r, t, prevY, ctx);
      return;
    }
    case WOBBLE:
      if (r.fallAt >= 0 && t >= r.fallAt) {
        startFall(r, t, ctx);
      } else if (t >= r.modeT0 + r.modeDur) {
        r.mode = RIDE;
        r.modeT0 = t;
      }
      break;
    case FALL:
      if (t >= r.modeT0 + FALL_TIME) {
        r.mode = SLIDE;
        r.modeT0 = t;
        r.modeDur = r.u / SLIDE_DECEL + r.lie;
      }
      break;
    case SLIDE:
      if (t >= r.modeT0 + r.modeDur) {
        if (r.dnf && r.finishT === null) {
          r.mode = DNF;
          r.modeT0 = t;
          callOut(r, t, "dnf", ctx);
        } else {
          r.mode = GET_UP;
          r.modeT0 = t;
          r.modeDur = r.getUp;
          r.u = 0;
        }
      }
      break;
    case GET_UP:
      if (t >= r.modeT0 + r.modeDur) {
        emit(ctx, t, "getUp", r, { gate: r.gates });
        r.modeT0 = t;

        if (r.finishT === null) {
          r.mode = RIDE;
          r.push = RESTART_PUSH;
          r.pushT0 = t;
        } else {
          r.mode = FINISHED;
        }
      }
      break;
    default:
      break;
  }

  switch (r.mode) {
    case RIDE:
    case WOBBLE:
      ride(r, t, DT);
      break;
    case FALL:
      coast(r, FALL_DECEL);
      break;
    case SLIDE:
      coast(r, SLIDE_DECEL);
      break;
    case DSQ:
      coast(r, DSQ_DECEL);
      break;
    case FINISHED:
      coast(r, FINISH_DECEL);
      break;
    default:
      r.u = 0;
      r.v = 0;
      return;
  }

  afterMove(r, t, prevY, ctx);
}

function ride(r: Rider, t: number, dt: number) {
  const turn = Math.max(0, Math.min(GATES + 1, turnGateAt(r.y)));
  const top =
    lookup(topSpeedTable, r.y) *
    r.form *
    (1 + CHASE_SPEED * r.chase) *
    (1 + r.flow[turn]);
  let a =
    K * (top * top - r.u * r.u) +
    lookup(rollTable, r.y) +
    turnPull(r, r.y) * r.u * r.u;

  if (r.push > 0) {
    const p = (t - r.pushT0) / PUSH_TIME;

    if (p < 1) a += r.push * (1 - p);
    else r.push = 0;
  }

  const keep = r.deficits.length > 0 ? 1 - deficitAt(r, t) : 1;

  r.u = Math.max(0, r.u + a * dt * keep);
  r.v = r.u * keep;
  r.y += r.v * dt;
}

function coast(r: Rider, decel: number) {
  r.u = Math.max(0, r.u - decel * DT);
  r.v = r.u;
  r.y += r.v * DT;
}

function afterMove(r: Rider, t: number, prevY: number, ctx: Context) {
  const riding = r.mode === RIDE || r.mode === WOBBLE;

  if (
    riding &&
    r.judged < r.nextGate &&
    r.nextGate <= GATES &&
    r.y >= gateY(r.nextGate) - JUDGE_AHEAD
  ) {
    judge(r, r.nextGate, t, ctx);
  }

  if (riding && r.edge && r.y >= gateY(r.edge.gate) - EDGE_BEFORE) {
    catchEdge(r, t, ctx);
  }

  if (r.outFrom !== null) return;

  if (r.nextGate <= GATES) {
    const y = gateY(r.nextGate);

    if (r.y >= y && prevY < y) {
      const tc = crossTime(t, r.y - y, r.v);

      if (r.missGate === r.nextGate) {
        missGate(r, tc, ctx);
        return;
      }

      r.gateTimes[r.nextGate] = tc;
      r.gates = r.nextGate;
      r.lastGateT = tc;
      if (r.judged < r.nextGate) r.judged = r.nextGate;
      ctx.crossed.push([r.i, r.nextGate]);
      r.nextGate += 1;
    }
  }

  const near = FINISH - slalomRaceRules.photoReach;

  if (r.nearT === null && r.y >= near) {
    r.nearT = crossTime(t, r.y - near, r.v);
  }

  if (r.finishT === null && r.y >= FINISH) {
    const tc = crossTime(t, r.y - FINISH, r.v);

    r.finishT = tc;
    r.status = "finished";
    emit(ctx, tc, "finish", r, { time: round3(tc) });

    if (riding) {
      r.mode = FINISHED;
      r.modeT0 = tc;
      r.u = r.v;
      r.deficits.length = 0;
      r.push = 0;
      r.edge = null;
      r.fallAt = -1;
    }
  }
}

function judge(r: Rider, gate: number, t: number, ctx: Context) {
  r.judged = gate;

  const risk = gateRisk[gate];
  const risky = 1 + (CHASE_RISK - 1) * r.chase;
  const key = `${r.key}|g${gate}`;
  const roll = rnd(`${key}|line`);
  const after =
    r.line === LATE ? MISS_AFTER_LATE : r.line === EDGE ? MISS_AFTER_EDGE : 0;
  const pMiss = (MISS_BASE + after) * risky;
  const pEdge = risk.edge * risky;
  const pLate = risk.late * risky;

  if (roll < pMiss) {
    r.missGate = gate;
    r.line = MISS;
    r.marks.push({
      kind: "miss",
      out: outsideAt(gate),
      amp: 1.7,
      y0: gateY(gate) - 10,
    });
  } else if (roll < pMiss + pEdge) {
    const [min, max] = slalomRaceRules.edgeLoss;
    const loss = range(`${key}|loss`, min, max);
    const size = (loss - min) / (max - min);
    const pFall =
      risk.fall * (0.6 + 0.8 * size) * (1 + (CHASE_FALL - 1) * r.chase);

    r.edge = { gate, loss, fall: rnd(`${key}|fall`) < pFall };
    r.line = EDGE;
  } else if (roll < pMiss + pEdge + pLate) {
    const loss = range(`${key}|loss`, risk.lateLoss[0], risk.lateLoss[1]);

    addDeficit(r, t, LATE_RAMP, LATE_TAU, loss);
    r.line = LATE;
    r.marks.push({
      kind: "late",
      out: outsideAt(gate),
      amp: 0.35 + 2.6 * loss,
      y0: gateY(gate) - JUDGE_AHEAD,
    });
    emit(ctx, t, "late", r, { gate, loss: round3(loss) });
  } else {
    r.line = CLEAN;
  }
}

function catchEdge(r: Rider, t: number, ctx: Context) {
  const edge = r.edge;

  if (!edge) return;

  const [min, max] = slalomRaceRules.edgeLoss;
  const size = (edge.loss - min) / (max - min);

  r.edge = null;
  addDeficit(r, t, EDGE_RAMP, EDGE_TAU, edge.loss);
  r.mode = WOBBLE;
  r.modeT0 = t;
  r.modeDur = WOBBLE_MIN + WOBBLE_SPAN * size;
  r.marks.push({
    kind: "edge",
    out: outsideAt(edge.gate),
    amp: 0.5 + 1.2 * size,
    y0: r.y,
  });
  emit(ctx, t, "edge", r, { gate: edge.gate, loss: round3(edge.loss) });

  if (edge.fall) {
    r.fallAt = t + FALL_DELAY;
    r.fallGate = edge.gate;
  }
}

function startFall(r: Rider, t: number, ctx: Context) {
  const key = `${r.key}|g${r.fallGate}`;

  r.mode = FALL;
  r.modeT0 = t;
  r.modeDur = FALL_TIME;
  r.u = r.v;
  r.deficits.length = 0;
  r.push = 0;
  r.fallAt = -1;
  r.falls += 1;
  r.line = FELL;
  r.lie = range(`${key}|lie`, LIE_TIME[0], LIE_TIME[1]);
  r.getUp = range(`${key}|up`, GET_UP_TIME[0], GET_UP_TIME[1]);
  r.dnf = rnd(`${key}|dnf`) < DNF_CHANCE;
  emit(ctx, t, "fall", r, { gate: r.fallGate });
}

function missGate(r: Rider, tc: number, ctx: Context) {
  const gate = r.nextGate;

  emit(ctx, tc, "miss", r, { gate });
  r.mode = DSQ;
  r.modeT0 = tc;
  r.modeDur = Math.max(0.5, r.v / DSQ_DECEL);
  r.u = r.v;
  r.deficits.length = 0;
  r.push = 0;
  r.edge = null;
  r.fallAt = -1;
  r.nextGate = GATES + 1;
  r.outFrom = tc;
  r.outT = tc + slalomRaceRules.dsqDelay;
  r.status = "dsq";
  emit(ctx, r.outT, "dsq", r, { gate });
}

function callOut(r: Rider, t: number, status: "dnf", ctx: Context) {
  r.outFrom = t;
  r.outT = t;
  r.status = status;
  r.nextGate = GATES + 1;
  emit(ctx, t, "dnf", r, { gate: r.gates });
}

// The splits, once both riders have moved: who is ahead at a gate is known
// only from both riders' times through it.
function afterGate(r: Rider, gate: number, ctx: Context) {
  const other = ctx.riders[r.i === 0 ? 1 : 0];
  const mine = r.gateTimes[gate];
  const theirs = other.gateTimes[gate];
  const otherOut = other.outFrom !== null && other.outFrom <= mine;
  const behind =
    !otherOut && (theirs < mine || (theirs === mine && r.i === 1));
  const split = SLALOM_SPLIT_GATES.indexOf(gate);

  if (split >= 0 && behind) {
    emit(ctx, mine, "split", other, {
      gate,
      split: split + 1,
      gap: round3(mine - theirs),
    });
  }
}

// The chase, once both riders have moved and while both are racing: each
// rider's push follows how far behind they are now, read as time.
function chase(ctx: Context) {
  const [a, b] = ctx.riders;
  const racing = (r: Rider) =>
    (r.mode === RIDE || r.mode === WOBBLE) && r.finishT === null;
  const both = racing(a) && racing(b);

  for (const r of ctx.riders) {
    const other = r === a ? b : a;
    let target = 0;

    if (both) {
      const behind =
        (other.y - r.y) / Math.max(CHASE_MIN_SPEED, (r.v + other.v) / 2);

      target = clamp(behind / CHASE_GAP, 0, 1);
    }

    r.chase += (target - r.chase) * Math.min(1, DT / CHASE_TAU);
  }
}

function trackLead(ctx: Context, t: number) {
  if (!ctx.leadOpen) return;

  const [a, b] = ctx.riders;

  if (
    a.outFrom !== null ||
    b.outFrom !== null ||
    a.finishT !== null ||
    b.finishT !== null
  ) {
    ctx.leadOpen = false;
    return;
  }

  if (ctx.leader < 0) {
    if (a.gates >= 1 && b.gates >= 1) {
      ctx.leader = a.gateTimes[1] <= b.gateTimes[1] ? 0 : 1;
      ctx.lastLeadT = t;
    }
    return;
  }

  const ahead = a.y >= b.y ? a : b;
  const behind = ahead === a ? b : a;

  if (
    ahead.i !== ctx.leader &&
    ahead.y - behind.y > LEAD_MARGIN &&
    t - ctx.lastLeadT >= LEAD_HOLD
  ) {
    ctx.leader = ahead.i;
    ctx.lastLeadT = t;
    emit(ctx, t, "leadChange", ahead, { gate: ahead.gates });
  }
}

function markOffset(r: Rider, y: number) {
  let offset = 0;

  for (const mark of r.marks) {
    if (mark.kind === "late") {
      const p = (y - mark.y0) / 18;

      if (p > 0 && p < 1) offset += mark.out * mark.amp * Math.sin(Math.PI * p) ** 2;
    } else if (mark.kind === "edge") {
      const p = (y - mark.y0) / 22;

      if (p > 0 && p < 1) {
        const rise = Math.min(1, p / 0.2);
        const fade = p < 0.2 ? 1 : 1 - smooth((p - 0.2) / 0.8);

        offset += mark.out * mark.amp * (1 - (1 - rise) * (1 - rise)) * fade;
      }
    } else {
      offset -= mark.out * mark.amp * smooth((y - mark.y0) / 10);
    }
  }

  return offset;
}

function lateBump(r: Rider, y: number) {
  let bump = 0;

  for (const mark of r.marks) {
    if (mark.kind !== "late") continue;

    const p = (y - mark.y0) / 18;

    if (p > 0 && p < 1) bump = Math.max(bump, Math.sin(Math.PI * p) ** 2);
  }

  return bump;
}

function lineX(r: Rider, y: number) {
  return getSlalomIdealLine("RED", y).x + markOffset(r, y);
}

// The B-net fences stand at X = ±SLALOM_FENCE_X, as far from each lane's
// centre. Every rider runs in RED's frame, and the rider on BLUE is moved
// across at the end, so a rider thrown wide (an edge catch or a late line, a
// slide after a fall) is held inside both: RED's fence on the -X side of the
// lane and BLUE's, moved into RED's frame, on the +X side. Past FENCE_KNEE
// from the lane centre the rider eases in towards the net and never gets
// nearer to it than 0.25 m. The clean line swings 4 m either side of the
// lane centre and is never touched.
const FENCE_REACH = SLALOM_FENCE_X - SLALOM_LANE_GAP / 2;
const FENCE_KNEE = FENCE_REACH - 0.55;
const FENCE_SOFT = 0.3;

// A position across the slope in RED's frame, held inside the fences on
// both sides of the lane.
function insideFence(x: number) {
  const lane = getSlalomLaneX("RED");
  const off = x - lane;
  const over = Math.abs(off) - FENCE_KNEE;

  return over > 0
    ? lane +
        Math.sign(off) *
          (FENCE_KNEE + FENCE_SOFT * Math.tanh(over / FENCE_SOFT))
    : x;
}

// The replay's look of the rider: where they are across the slope, how they
// stand and what the snow does. The race never reads any of it.
function visual(r: Rider, t: number) {
  const V = r.vis;
  const y = r.y;
  const previous = V.mode;
  const entered = previous !== r.mode;

  V.mode = r.mode;

  if (entered && previous === GET_UP) V.upAt = t;

  if (r.mode === READY) {
    V.x = getSlalomLaneX("RED");
    V.heading = 0;
    V.turn = 1;
    V.lean = 0;
    V.state = S_READY;
    V.stateT = clamp(t / r.reaction, 0, 1);
    V.skid = 0;
    V.spray = 0;
    return;
  }

  const since = t - r.modeT0;
  const progress = r.modeDur > 0 ? clamp(since / r.modeDur, 0, 1) : 1;

  switch (r.mode) {
    case RIDE:
    case WOBBLE:
    case FINISHED: {
      const line = getSlalomIdealLine("RED", y);
      const speed = Math.max(r.v, 1);

      V.drift *= Math.exp((-speed * DT) / 12);

      const x = line.x + markOffset(r, y) + V.drift;
      const ahead = lineX(r, y + 0.5) + V.drift;
      let heading = Math.atan((ahead - x) / 0.5);
      const fromUp = V.upAt >= 0 ? (t - V.upAt) / 0.5 : 1;

      if (fromUp < 1) {
        heading = V.upHeading + (heading - V.upHeading) * smooth(fromUp);
      }

      const bump = lateBump(r, y);
      // The scrub round each pole shows: the board slips and throws snow,
      // more in a scrappier turn.
      const scrub = Math.max(0, -turnPull(r, y) / TURN);
      let lean = clamp(
        Math.atan((r.v * r.v * Math.abs(line.curvature)) / G) / 1.35,
        0,
        0.92,
      );
      let skid = 0.35 * bump + 0.3 * scrub;
      let spray =
        (0.1 + 0.35 * lean) * Math.min(1, r.v / 18) + 0.35 * (bump + scrub);
      let state = lean < 0.15 ? S_TUCK : S_CARVE;
      let stateT =
        ((((y - gateY(0)) / SLALOM_GATE_SPACING) % 1) + 1) % 1;

      if (r.mode === WOBBLE) {
        const edge = r.marks[r.marks.length - 1];
        const out = edge ? edge.out : 1;

        heading +=
          out * 0.32 * Math.sin(2 * Math.PI * 2.4 * since) * (1 - progress);
        lean *= 0.35 + 0.65 * progress;
        skid = 0.8 * Math.pow(1 - progress, 0.8);
        spray = 0.95 - 0.5 * progress;
        state = S_WOBBLE;
        stateT = progress;
      } else if (r.mode === FINISHED) {
        const stop = smooth((since - 0.6) / 1.2);

        // Skid to a stop facing the middle of the course.
        heading = heading * (1 - stop) + 1.25 * stop;
        lean *= 1 - Math.min(1, since / 0.6);
        skid = 0.55 * stop;
        spray = 0.8 * stop * Math.min(1, r.v / 10);
        state = S_FINISHED;
        stateT = clamp(since / 2.5, 0, 1);
      }

      V.x = insideFence(x);
      V.heading = heading;
      V.turn = line.turn;
      V.lean = lean;
      V.skid = skid;
      V.spray = clamp(spray, 0, 1);
      V.state = state;
      V.stateT = stateT;
      return;
    }
    case FALL:
    case SLIDE:
    case GET_UP:
    case DNF: {
      const out = outsideAt(r.fallGate || 1);
      const across = out * 1.45;

      if (r.mode === FALL || r.mode === SLIDE) {
        V.drift += out * 0.12 * r.v * DT;
        V.drift = clamp(V.drift, -2.4, 2.4);
      }

      V.x = insideFence(
        getSlalomIdealLine("RED", y).x + markOffset(r, y) + V.drift,
      );

      if (r.mode === FALL) {
        if (entered) V.upHeading = V.heading;
        V.heading = V.upHeading + (across - V.upHeading) * smooth(progress);
        V.skid = 0.9;
        V.spray = 0.85;
        V.state = S_FALL;
        V.stateT = progress;
      } else {
        V.heading = across;
        V.upHeading = across;
        V.skid = r.mode === SLIDE ? 1 - 0.6 * progress : 0;
        V.spray = r.mode === SLIDE ? 0.7 * Math.min(1, r.v / 12) : 0;
        V.state =
          r.mode === SLIDE ? S_SLIDE : r.mode === GET_UP ? S_GET_UP : S_DNF;
        V.stateT = r.mode === DNF ? clamp(since, 0, 1) : progress;
      }

      V.lean = 0;
      return;
    }
    case DSQ: {
      if (entered) {
        V.dsqX = V.x;
        V.dsqY = y;
        V.dsqH = V.heading;
      }

      // Off the course to the left of the lane, then stop.
      const target = getSlalomLaneX("RED") - 3.8;
      const reach = Math.max(8, (r.modeDur * r.modeDur * DSQ_DECEL) / 2);
      const p = smooth((y - V.dsqY) / reach);
      const x = V.dsqX + (target - V.dsqX) * p;

      V.heading = V.dsqH * (1 - p) - 1.2 * p;
      V.x = x;
      V.lean = 0.1 * (1 - p);
      V.skid = 0.6 * p * Math.min(1, r.v / 4);
      V.spray = 0.7 * Math.min(1, r.v / 12) * (p > 0.3 ? 1 : p / 0.3);
      V.state = S_DSQ;
      V.stateT = progress;
      return;
    }
    default:
      return;
  }
}

function writeFrame(
  buf: Float32Array,
  step: number,
  riders: [Rider, Rider],
  sides: [SlalomSide, SlalomSide],
) {
  const base = step * 2 * FIELDS;

  for (const r of riders) {
    const blue = sides[r.i] === "BLUE";
    const o = base + (blue ? FIELDS : 0);
    const V = r.vis;

    buf[o] = blue ? getSlalomCourseX("BLUE", V.x) : V.x;
    buf[o + 1] = r.y;
    buf[o + 2] = V.heading;
    buf[o + 3] = V.turn;
    buf[o + 4] = V.lean;
    buf[o + 5] = r.v;
    buf[o + 6] = V.state;
    buf[o + 7] = V.stateT;
    buf[o + 8] = V.skid;
    buf[o + 9] = V.spray;
  }
}
