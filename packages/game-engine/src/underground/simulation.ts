import type {
  UndergroundFighter,
  UndergroundStats,
  UndergroundTrait,
} from "./fighters.js";
import {
  createUndergroundRandom,
  pickUndergroundWeighted,
  rollUndergroundNoise,
  type UndergroundRandom,
} from "./random.js";

// A BK Underground bout, simulated from a seed. The hidden stats and traits
// decide it, and HP and stamina never leave this module: the bout comes back
// as a public timeline of what a spectator could see (strikes and how they
// land, combos, knockdowns, stumbles, taunts, fouls) plus the result, so a
// screen can replay it without ever learning a fighter's HP.

// v2 added combos and the uppercut and made knockdowns likelier to end a bout.
export const undergroundEngineVersion = "underground-engine-v2";

export const undergroundBoutRules = {
  rounds: 3,
  roundMs: 20_000,
  breakMs: 3_000,
  // A fighter who stays down is counted out this long after the knockdown.
  tenCountMs: 3_600,
  // The referee stops the bout at this many knockdowns of one fighter.
  maxKnockdowns: 3,
  // How long the judges take to read a decision after the last bell.
  decisionMs: 2_500,
} as const;

export type UndergroundCorner = "RED" | "BLUE";

export type UndergroundStrike =
  | "JAB"
  | "STRAIGHT"
  | "HOOK"
  | "UPPERCUT"
  | "HAYMAKER"
  | "FLURRY"
  | "DIRTY";

export type UndergroundStrikeOutcome = "LANDED" | "CRIT" | "BLOCKED" | "DODGED";

// How a landed strike looks from the seats; never a number.
export type UndergroundImpact = "LIGHT" | "SOLID" | "HEAVY";

export type UndergroundFoul = "LOW_BLOW" | "HEADBUTT" | "THUMB";

export type UndergroundFinishMethod = "KO" | "TKO" | "DECISION";

export type UndergroundStoppage =
  | "TEN_COUNT"
  | "THREE_KNOCKDOWNS"
  | "REFEREE"
  | "CORNER";

type EventTiming = {
  // Replay time from the opening bell, counting breaks and knockdown counts.
  atMs: number;
  round: number;
  // The round clock, which stands still while a fighter is down.
  clockMs: number;
};

// `corner` is whose event it is: the attacker for a strike, wind-up, taunt
// or warning, and the fighter it happens to for everything else.
export type UndergroundBoutEvent = EventTiming &
  (
    | { type: "ROUND_START" }
    | { type: "ROUND_END" }
    // A haymaker is coming; it lands (or not) as a STRIKE, or is INTERRUPTED.
    | { type: "WINDUP"; corner: UndergroundCorner }
    | {
        type: "STRIKE";
        corner: UndergroundCorner;
        strike: UndergroundStrike;
        outcome: UndergroundStrikeOutcome;
        impact: UndergroundImpact | null;
        counter: boolean;
        lucky: boolean;
        foul: UndergroundFoul | null;
        // The strike's place in its combo: 1 for a single strike or a combo's
        // first, then 2, 3, ... for each follow-up of the same combo. A flurry
        // counts its hits the same way.
        combo: number;
      }
    | { type: "INTERRUPTED"; corner: UndergroundCorner }
    | { type: "STAGGER"; corner: UndergroundCorner }
    | { type: "WOBBLE"; corner: UndergroundCorner }
    | { type: "TIRED"; corner: UndergroundCorner }
    | { type: "KNOCKDOWN"; corner: UndergroundCorner; count: number }
    | { type: "GET_UP"; corner: UndergroundCorner }
    | { type: "TAUNT"; corner: UndergroundCorner }
    | { type: "WARNING"; corner: UndergroundCorner; deducted: boolean }
    | { type: "STUMBLE"; corner: UndergroundCorner }
    | { type: "RAGE"; corner: UndergroundCorner }
    | { type: "SECOND_WIND"; corner: UndergroundCorner }
    | {
        type: "FINISH";
        winner: UndergroundCorner;
        method: UndergroundFinishMethod;
      }
  );

export type UndergroundBoutEventType = UndergroundBoutEvent["type"];

export type UndergroundScorecard = {
  red: number;
  blue: number;
  // A level card goes to whoever landed more.
  winner: UndergroundCorner;
};

export type UndergroundBoutResult = {
  winner: UndergroundCorner;
  method: UndergroundFinishMethod;
  // Null for a decision.
  stoppage: UndergroundStoppage | null;
  round: number;
  // The round clock when it ended (the full round for a decision).
  clockMs: number;
  // Replay time of the end, as the FINISH event.
  atMs: number;
  // Ended by a lucky punch.
  lucky: boolean;
  scorecards: UndergroundScorecard[] | null;
  decision: "UNANIMOUS" | "SPLIT" | null;
};

export type UndergroundRoundStats = {
  thrown: number;
  landed: number;
  // Thrown by this corner and blocked by the other.
  blocked: number;
  // Dodged, or cut off before it landed.
  missed: number;
  // Knockdowns this corner scored.
  knockdowns: number;
};

export type UndergroundBout = {
  engineVersion: typeof undergroundEngineVersion;
  seed: string;
  red: string;
  blue: string;
  events: UndergroundBoutEvent[];
  result: UndergroundBoutResult;
  // One entry per round fought.
  stats: Record<UndergroundCorner, UndergroundRoundStats[]>;
};

export type UndergroundBoutInput = {
  seed: string;
  red: UndergroundFighter;
  blue: UndergroundFighter;
};

type Move = UndergroundStrike | "COMBO" | "TAUNT" | "REST";

type Attack = {
  strike: UndergroundStrike;
  impactAt: number;
  counter: boolean;
  // The strikes still to come in this combo or flurry, in order.
  queue: UndergroundStrike[];
  // This strike's place in the combo, from 1.
  step: number;
  // Strikes of this combo that landed in a row just before this one.
  chain: number;
};

type RoundTally = {
  stats: UndergroundRoundStats;
  // The judges' view of the work done this round.
  points: number;
  knockdownsSuffered: number;
  deductions: number;
};

type Side = {
  corner: UndergroundCorner;
  stats: UndergroundStats;
  traits: ReadonlySet<UndergroundTrait>;
  hp: number;
  stamina: number;
  maxStamina: number;
  regenAt: number;
  knockdowns: number;
  warnings: number;
  enraged: boolean;
  // The round a second wind came in, or 0 while it is unused.
  secondWindRound: number;
  wobbled: boolean;
  tiredRound: number;
  confident: boolean;
  guardDownUntil: number;
  swayUntil: number;
  rockedUntil: number;
  // Landed strikes taken in a row without landing one back.
  unanswered: number;
  attack: Attack | null;
  nextMoveAt: number;
  landedTotal: number;
  // Sharpness on the night, around 1.
  form: number;
  tallies: RoundTally[];
};

type Bout = {
  random: UndergroundRandom;
  red: Side;
  blue: Side;
  events: UndergroundBoutEvent[];
  round: number;
  // Replay time at this round's clock zero.
  roundStartAt: number;
  // Replay time the round clock has stood still this round.
  paused: number;
  result: UndergroundBoutResult | null;
};

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown
  ? Omit<T, K>
  : never;

type EventBody = DistributiveOmit<UndergroundBoutEvent, keyof EventTiming>;

// Every number that shapes a bout, in one place for balancing.
const tuning = {
  startHp: 100,
  windupMs: {
    JAB: 140,
    STRAIGHT: 220,
    HOOK: 320,
    UPPERCUT: 300,
    HAYMAKER: 900,
    FLURRY: 200,
    DIRTY: 260,
  },
  recoveryMs: {
    JAB: 260,
    STRAIGHT: 360,
    HOOK: 460,
    UPPERCUT: 460,
    HAYMAKER: 700,
    FLURRY: 420,
    DIRTY: 380,
  },
  flurryGapMs: 150,
  // From one strike of a combo landing to the next: the wind-up of a punch
  // thrown off the last one. Quick hands shave a little off.
  comboGapMs: {
    JAB: 160,
    STRAIGHT: 190,
    HOOK: 240,
    UPPERCUT: 230,
    HAYMAKER: 900,
    FLURRY: 150,
    DIRTY: 260,
  },
  // A combo goes on after a landed strike, and sometimes after a blocked one;
  // a dodge, or a punch taken in return, ends it.
  comboBlockedGoesOn: 0.5,
  // After a landed strike the next one of the combo finds the guard open.
  comboOpenDodge: 0.5,
  comboOpenBlock: 0.55,
  // Each strike landed in a row adds this much to the next one's damage.
  comboDamagePerHit: 0.14,
  comboDamageMaxHits: 3,
  gapSlowMs: 1_800,
  gapFastMs: 520,
  staminaCost: {
    JAB: 3.5,
    STRAIGHT: 5.6,
    HOOK: 7.8,
    UPPERCUT: 7.4,
    HAYMAKER: 13.8,
    FLURRY: 4.7,
    DIRTY: 4.7,
  },
  baseDamage: {
    JAB: 1.5,
    STRAIGHT: 2.9,
    HOOK: 4,
    UPPERCUT: 4.2,
    HAYMAKER: 7.8,
    FLURRY: 1.25,
    DIRTY: 2.9,
  },
  dodgeBase: 0.05,
  dodgePerSpeed: 0.026,
  dodgePerTechnique: 0.012,
  strikeDodge: {
    JAB: -0.03,
    STRAIGHT: 0,
    HOOK: 0.02,
    UPPERCUT: 0.04,
    HAYMAKER: 0.14,
    FLURRY: 0,
    DIRTY: -0.04,
  },
  blockBase: 0.08,
  blockPerTechnique: 0.022,
  stonewallBlock: 0.2,
  strikeBlock: {
    JAB: 0.04,
    STRAIGHT: 0.02,
    HOOK: 0,
    // It comes up through the middle of the guard.
    UPPERCUT: -0.06,
    HAYMAKER: -0.04,
    FLURRY: 0.06,
    DIRTY: -0.08,
  },
  critBase: 0.05,
  critPerTechnique: 0.012,
  strikeCrit: {
    JAB: -0.03,
    STRAIGHT: 0.01,
    HOOK: 0.04,
    UPPERCUT: 0.06,
    HAYMAKER: 0.12,
    FLURRY: -0.03,
    DIRTY: 0,
  },
  critDamage: 1.7,
  blockedDamage: 0.28,
  stonewallBlockedDamage: 0.12,
  luckyChance: 0.022,
  luckyHurtBonus: 0.02,
  luckyFinalRoundBonus: 0.01,
  luckyDamage: 3,
  flashBase: 2.5,
  flashPerDamage: 0.068,
  flashCap: 0.85,
  hardOutGetUpBase: 0.07,
  flashGetUpBase: 0.36,
  // A flash knockdown is easier to beat with HP to spare: this much HP adds 1.
  flashGetUpHpPer: 400,
  getUpPerToughness: 0.04,
  // Each knockdown already taken makes the next count harder to beat.
  getUpPerKnockdown: 0.15,
  getUpHpBase: 8,
  getUpHpPerToughness: 1.6,
  ironChinGetUpHp: 10,
  refereeHp: 14,
  refereeUnanswered: 4,
  cornerHp: 8,
  breakStaminaShare: 0.4,
  breakHp: 2,
  stumbleChance: 0.07,
  foulSeenChance: 0.3,
  tauntPoints: 1.5,
  // How sharp a fighter is on the night: power, speed and technique scale by
  // about this much either way.
  formSpread: 0.2,
  staminaRegenBase: 1,
  staminaRegenPerStamina: 0.28,
  judgeSpread: 0.12,
  judgeNoise: 2,
  blockPoints: 0.25,
  dodgePoints: 0.4,
} as const;

const fouls: readonly UndergroundFoul[] = ["LOW_BLOW", "HEADBUTT", "THUMB"];

export function simulateUndergroundBout(
  input: UndergroundBoutInput,
): UndergroundBout {
  const seed = input.seed.trim();

  if (!seed) {
    throw new Error("An underground bout needs a seed.");
  }

  if (input.red.id === input.blue.id) {
    throw new Error("A fighter cannot fight themselves.");
  }

  const random = createUndergroundRandom(seed);
  const bout: Bout = {
    random,
    // Red's form is rolled first, then blue's.
    red: createSide("RED", input.red, rollForm(random)),
    blue: createSide("BLUE", input.blue, rollForm(random)),
    events: [],
    round: 0,
    roundStartAt: 0,
    paused: 0,
    result: null,
  };
  let roundStartAt = 0;

  for (let round = 1; round <= undergroundBoutRules.rounds; round += 1) {
    startRound(bout, round, roundStartAt);
    runRound(bout);

    if (bout.result) {
      break;
    }

    emit(bout, undergroundBoutRules.roundMs, { type: "ROUND_END" });

    if (round === undergroundBoutRules.rounds) {
      scoreDecision(bout);
      break;
    }

    checkCornerStoppage(bout);

    if (bout.result) {
      break;
    }

    restBetweenRounds(bout);
    roundStartAt =
      timeAt(bout, undergroundBoutRules.roundMs) + undergroundBoutRules.breakMs;
  }

  const result = bout.result as UndergroundBoutResult | null;

  if (!result) {
    throw new Error("An underground bout ended without a result.");
  }

  bout.events.push({
    type: "FINISH",
    winner: result.winner,
    method: result.method,
    atMs: result.atMs,
    round: result.round,
    clockMs: result.clockMs,
  });

  return {
    engineVersion: undergroundEngineVersion,
    seed,
    red: input.red.id,
    blue: input.blue.id,
    // Stable: events at the same moment keep the order they happened in.
    events: bout.events
      .map((event, index) => ({ event, index }))
      .sort(
        (left, right) =>
          left.event.atMs - right.event.atMs || left.index - right.index,
      )
      .map(({ event }) => event),
    result,
    stats: {
      RED: bout.red.tallies.map((tally) => ({ ...tally.stats })),
      BLUE: bout.blue.tallies.map((tally) => ({ ...tally.stats })),
    },
  };
}

function rollForm(random: UndergroundRandom) {
  return clamp(1 + rollUndergroundNoise(random, tuning.formSpread), 0.55, 1.45);
}

function createSide(
  corner: UndergroundCorner,
  fighter: UndergroundFighter,
  form: number,
): Side {
  const maxStamina = 60 + fighter.stats.stamina * 8;

  return {
    corner,
    stats: { ...fighter.stats },
    traits: new Set(fighter.traits),
    hp: tuning.startHp,
    stamina: maxStamina,
    maxStamina,
    regenAt: 0,
    knockdowns: 0,
    warnings: 0,
    enraged: false,
    secondWindRound: 0,
    wobbled: false,
    tiredRound: 0,
    confident: false,
    guardDownUntil: 0,
    swayUntil: 0,
    rockedUntil: 0,
    unanswered: 0,
    attack: null,
    nextMoveAt: 0,
    landedTotal: 0,
    form,
    tallies: [],
  };
}

function startRound(bout: Bout, round: number, roundStartAt: number) {
  bout.round = round;
  bout.roundStartAt = roundStartAt;
  bout.paused = 0;

  for (const side of [bout.red, bout.blue]) {
    side.tallies.push({
      stats: { thrown: 0, landed: 0, blocked: 0, missed: 0, knockdowns: 0 },
      points: 0,
      knockdownsSuffered: 0,
      deductions: 0,
    });
    side.attack = null;
    side.regenAt = 0;
    side.guardDownUntil = 0;
    side.swayUntil = 0;
    side.rockedUntil = 0;
    side.confident = false;
    side.nextMoveAt = Math.round(250 + bout.random() * 650);
  }

  emit(bout, 0, { type: "ROUND_START" });
}

function runRound(bout: Bout) {
  while (!bout.result) {
    const next = nextAction(bout);

    if (next.at >= undergroundBoutRules.roundMs) {
      return;
    }

    if (next.impact) {
      land(bout, next.side, next.at);
    } else {
      move(bout, next.side, next.at);
    }
  }
}

// The next thing to happen: a strike landing, or a fighter choosing a move.
// At the same moment a landing goes first, and red before blue.
function nextAction(bout: Bout) {
  const candidates = [bout.red, bout.blue].map((side) => ({
    side,
    impact: side.attack !== null,
    at: side.attack ? side.attack.impactAt : side.nextMoveAt,
  }));
  const [red, blue] = candidates as [
    (typeof candidates)[number],
    (typeof candidates)[number],
  ];

  if (blue.at < red.at || (blue.at === red.at && blue.impact && !red.impact)) {
    return blue;
  }

  return red;
}

function move(bout: Bout, side: Side, clock: number) {
  const other = opponentOf(bout, side);

  regenerate(side, clock);

  if (side.traits.has("DRUNKEN") && bout.random() < tuning.stumbleChance) {
    emit(bout, clock, { type: "STUMBLE", corner: side.corner });
    side.swayUntil = clock + 900;
    side.nextMoveAt = Math.round(clock + 650 + bout.random() * 300);
    return;
  }

  const choice = chooseMove(bout, side, other, clock);

  if (choice === "REST") {
    side.stamina = Math.min(
      side.maxStamina,
      side.stamina + 6 + side.stats.stamina * 0.6,
    );
    side.nextMoveAt = Math.round(clock + 700 + gapAfter(bout, side) * 0.6);
    return;
  }

  if (choice === "TAUNT") {
    emit(bout, clock, { type: "TAUNT", corner: side.corner });
    side.guardDownUntil = clock + 1_100;
    side.confident = true;
    side.stamina = Math.min(side.maxStamina, side.stamina + 4);
    tallyOf(bout, side).points += tuning.tauntPoints;
    side.nextMoveAt = Math.round(clock + 1_100 + gapAfter(bout, side));
    return;
  }

  if (choice === "COMBO") {
    const [first, ...rest] = chooseCombo(bout, side);

    side.attack = startAttack(first, clock + tuning.windupMs[first], rest);
    return;
  }

  side.attack = startAttack(
    choice,
    clock + tuning.windupMs[choice],
    choice === "FLURRY"
      ? Array.from(
          { length: 2 + Math.floor(bout.random() * 3) },
          (): UndergroundStrike => "FLURRY",
        )
      : [],
  );

  if (choice !== "HAYMAKER") {
    return;
  }

  emit(bout, clock, { type: "WINDUP", corner: side.corner });

  // A sharp opponent reads the big wind-up and beats it to the punch.
  if (!other.attack) {
    const readChance = other.traits.has("COUNTER")
      ? 0.4
      : 0.04 + Math.max(0, effective(bout, other, "technique") - 6) * 0.02;

    if (bout.random() < readChance) {
      other.attack = startAttack("STRAIGHT", clock + 300, [], true);
    }
  }
}

function startAttack(
  strike: UndergroundStrike,
  impactAt: number,
  queue: UndergroundStrike[],
  counter = false,
): Attack {
  return { strike, impactAt, counter, queue, step: 1, chain: 0 };
}

// The strikes of a combo, in order. Every fighter throws the one-two; the
// longer strings and the ones that end in a power punch suit the hidden stats.
function chooseCombo(
  bout: Bout,
  side: Side,
): [UndergroundStrike, ...UndergroundStrike[]] {
  const power = effective(bout, side, "power");
  const speed = effective(bout, side, "speed");
  const technique = effective(bout, side, "technique");

  return pickUndergroundWeighted<[UndergroundStrike, ...UndergroundStrike[]]>(
    bout.random,
    [
      [["JAB", "STRAIGHT"], 2.4],
      [["JAB", "HOOK"], 1],
      [["STRAIGHT", "HOOK"], 0.5 + power * 0.08],
      [["HOOK", "UPPERCUT"], 0.2 + power * 0.12],
      [["JAB", "JAB", "STRAIGHT"], 0.6 + speed * 0.12],
      [["JAB", "STRAIGHT", "HOOK"], 0.8 + technique * 0.16],
      [["JAB", "STRAIGHT", "UPPERCUT"], 0.4 + (power + technique) * 0.06],
      [
        ["JAB", "STRAIGHT", "HOOK", "UPPERCUT"],
        Math.max(0, technique + speed - 10) * 0.2,
      ],
    ],
  );
}

function chooseMove(bout: Bout, side: Side, other: Side, clock: number): Move {
  const ratio = side.stamina / side.maxStamina;
  const power = effective(bout, side, "power");
  const speed = effective(bout, side, "speed");
  const technique = effective(bout, side, "technique");
  const otherHurt = clock < other.rockedUntil;
  const rocked = clock < side.rockedUntil && !side.enraged;

  return pickUndergroundWeighted<Move>(bout.random, [
    ["JAB", 3.6 + speed * 0.25],
    ["STRAIGHT", 2.8 + technique * 0.22],
    ["HOOK", 1.4 + power * 0.26],
    [
      "HAYMAKER",
      (0.35 + power * 0.1) *
        (side.traits.has("LUCKY_PUNCH") ? 2.2 : 1) *
        (side.enraged ? 2 : 1) *
        (otherHurt ? 1.8 : 1) *
        (ratio < 0.3 ? 0.4 : 1),
    ],
    ["FLURRY", ratio > 0.35 ? (0.4 + speed * 0.14) * (otherHurt ? 2 : 1) : 0],
    [
      "COMBO",
      ratio > 0.3
        ? (0.5 + technique * 0.25 + speed * 0.1) *
          (otherHurt ? 1.7 : 1) *
          (rocked ? 0.5 : 1)
        : 0,
    ],
    ["DIRTY", side.traits.has("DIRTY") ? 1.1 : 0],
    [
      "TAUNT",
      side.traits.has("SHOWBOAT")
        ? 0.6 + (side.landedTotal > other.landedTotal ? 0.6 : 0)
        : 0,
    ],
    [
      "REST",
      (ratio < 0.22 ? 3.2 : ratio < 0.4 ? 0.9 : 0.12) + (rocked ? 1.5 : 0),
    ],
  ]);
}

function land(bout: Bout, side: Side, clock: number) {
  const other = opponentOf(bout, side);
  const attack = side.attack as Attack;
  const { strike, step, chain } = attack;
  const tally = tallyOf(bout, side);

  regenerate(side, clock);
  regenerate(other, clock);
  spend(bout, side, tuning.staminaCost[strike]);
  tally.stats.thrown += 1;
  tally.points += 0.15;

  const outcome = rollOutcome(bout, side, other, attack, clock);
  const landed = outcome === "LANDED" || outcome === "CRIT";
  const lucky =
    landed &&
    side.traits.has("LUCKY_PUNCH") &&
    (strike === "STRAIGHT" ||
      strike === "HOOK" ||
      strike === "UPPERCUT" ||
      strike === "HAYMAKER") &&
    bout.random() <
      tuning.luckyChance +
        (side.hp < 50 ? tuning.luckyHurtBonus : 0) +
        (bout.round === undergroundBoutRules.rounds
          ? tuning.luckyFinalRoundBonus
          : 0);
  const crit = outcome === "CRIT" || lucky;
  const damage =
    outcome === "DODGED"
      ? 0
      : rollDamage(bout, side, other, attack, outcome, crit, lucky);
  const foul =
    strike === "DIRTY"
      ? (fouls[Math.floor(bout.random() * fouls.length)] ?? "LOW_BLOW")
      : null;

  emit(bout, clock, {
    type: "STRIKE",
    corner: side.corner,
    strike,
    outcome: crit ? "CRIT" : outcome,
    impact: landed
      ? damage >= 9 || crit
        ? "HEAVY"
        : damage >= 4
          ? "SOLID"
          : "LIGHT"
      : null,
    counter: attack.counter,
    lucky,
    foul,
    combo: step,
  });

  if (foul) {
    callFoul(bout, side, clock);
  }

  // The attacker's next move; a knockdown below resets both fighters. A
  // flurry throws all its hits; a combo goes on while its strikes land.
  const next = attack.queue[0];
  const goesOn =
    next !== undefined &&
    (strike === "FLURRY" ||
      landed ||
      (outcome === "BLOCKED" && bout.random() < tuning.comboBlockedGoesOn));

  if (goesOn) {
    attack.queue = attack.queue.slice(1);
    attack.strike = next;
    attack.step = step + 1;
    attack.chain = landed ? chain + 1 : 0;
    attack.counter = false;
    attack.impactAt =
      clock +
      (strike === "FLURRY" ? tuning.flurryGapMs : comboGap(bout, side, next));

    // A fighter caught clean by a combo cannot answer until it is over.
    if (landed && strike !== "FLURRY" && !other.attack) {
      other.nextMoveAt = Math.max(other.nextMoveAt, attack.impactAt + 60);
    }
  } else {
    side.attack = null;
    side.nextMoveAt = Math.round(
      clock + tuning.recoveryMs[strike] + gapAfter(bout, side),
    );
  }

  if (outcome === "DODGED") {
    tally.stats.missed += 1;
    tallyOf(bout, other).points += tuning.dodgePoints;
    maybeCounter(bout, other, effective(bout, other, "technique"), clock);
    return;
  }

  if (outcome === "BLOCKED") {
    tally.stats.blocked += 1;
    tally.points += damage * 0.5 + 0.1;
    tallyOf(bout, other).points += tuning.blockPoints;
  } else {
    tally.stats.landed += 1;
    tally.points += damage + 0.8;
    side.landedTotal += 1;
    side.unanswered = 0;
    other.unanswered += 1;
  }

  other.hp -= damage;
  spend(bout, other, damage * 0.3);

  if (
    landed &&
    other.attack?.strike === "HAYMAKER" &&
    other.attack.impactAt > clock
  ) {
    const otherTally = tallyOf(bout, other);

    emit(bout, clock, { type: "INTERRUPTED", corner: other.corner });
    otherTally.stats.thrown += 1;
    otherTally.stats.missed += 1;
    other.attack = null;
    other.nextMoveAt = Math.round(clock + 450 + bout.random() * 300);
  }

  // A punch taken in return ends a combo after the strike already on its way;
  // a flurry pushes through.
  if (landed && other.attack && other.attack.strike !== "FLURRY") {
    other.attack.queue = [];
  }

  if (landed && strike === "DIRTY" && !other.attack) {
    other.nextMoveAt = Math.max(other.nextMoveAt, clock + 500);
  }

  if (
    landed &&
    checkKnockdown(bout, side, other, damage, crit, strike, chain, lucky, clock)
  ) {
    return;
  }

  if (landed && (damage >= 9 || crit)) {
    emit(bout, clock, { type: "STAGGER", corner: other.corner });
    other.rockedUntil = clock + 1_800;

    if (!other.attack) {
      other.nextMoveAt = Math.max(other.nextMoveAt, clock + 300);
    }
  }

  afterDamage(bout, other, clock);

  if (
    landed &&
    other.hp <= tuning.refereeHp &&
    other.unanswered >= tuning.refereeUnanswered &&
    bout.random() < 0.5
  ) {
    finish(bout, side, "TKO", "REFEREE", clock, 600, false);
  }
}

function rollOutcome(
  bout: Bout,
  side: Side,
  other: Side,
  attack: Attack,
  clock: number,
): UndergroundStrikeOutcome {
  const { strike } = attack;
  const technique = effective(bout, side, "technique");
  const otherSpeed = effective(bout, other, "speed");
  const otherTechnique = effective(bout, other, "technique");
  const otherPerformance = performance(other);
  let dodge =
    tuning.dodgeBase +
    (otherSpeed - 1) * tuning.dodgePerSpeed -
    (technique - 5) * tuning.dodgePerTechnique +
    tuning.strikeDodge[strike] +
    (1 - performance(side)) * 0.2;
  let block =
    tuning.blockBase +
    (otherTechnique - 1) * tuning.blockPerTechnique +
    (other.traits.has("STONEWALL") ? tuning.stonewallBlock : 0) +
    tuning.strikeBlock[strike];

  if (other.attack) {
    dodge *= 0.45;
    block *= 0.35;
  }

  if (attack.chain > 0 && strike !== "FLURRY") {
    dodge *= tuning.comboOpenDodge;
    block *= tuning.comboOpenBlock;
  }

  if (clock < other.guardDownUntil) {
    dodge *= 0.3;
    block *= 0.2;
  }

  if (clock < other.rockedUntil) {
    dodge *= 0.6;
    block *= 0.7;
  }

  dodge *= otherPerformance;
  block *= 0.6 + 0.4 * otherPerformance;

  if (clock < other.swayUntil) {
    dodge += 0.22;
  }

  if (other.traits.has("DRUNKEN")) {
    dodge += (bout.random() - 0.5) * 0.24;
  }

  if (side.traits.has("DRUNKEN")) {
    dodge += (bout.random() - 0.5) * 0.24;
  }

  if (other.enraged) {
    block *= 0.5;
  }

  if (attack.counter) {
    dodge *= 0.5;
    block *= 0.6;
  }

  if (strike === "DIRTY") {
    dodge *= 0.6;
    block *= 0.5;
  }

  dodge = clamp(dodge, 0.02, 0.6);
  block = clamp(block, 0, 0.55);

  const roll = bout.random();

  if (roll < dodge) {
    return "DODGED";
  }

  if (roll < dodge + block) {
    return "BLOCKED";
  }

  const crit =
    tuning.critBase +
    (technique - 5) * tuning.critPerTechnique +
    tuning.strikeCrit[strike] +
    (attack.counter ? 0.1 : 0) +
    (clock < other.rockedUntil ? 0.05 : 0);

  return bout.random() < crit ? "CRIT" : "LANDED";
}

function rollDamage(
  bout: Bout,
  side: Side,
  other: Side,
  attack: Attack,
  outcome: UndergroundStrikeOutcome,
  crit: boolean,
  lucky: boolean,
) {
  const power = effective(bout, side, "power");
  const toughness = effective(bout, other, "toughness");
  let damage =
    (tuning.baseDamage[attack.strike] *
      (0.5 + power * 0.1) *
      (0.75 + 0.25 * performance(side)) *
      (0.8 + bout.random() * 0.4)) /
    (0.62 + toughness * 0.076);

  if (crit) {
    damage *= tuning.critDamage;
  }

  if (lucky) {
    damage *= tuning.luckyDamage;
  }

  if (attack.counter) {
    damage *= 1.2;
  }

  if (attack.chain > 0 && attack.strike !== "FLURRY") {
    damage *=
      1 +
      tuning.comboDamagePerHit *
        Math.min(attack.chain, tuning.comboDamageMaxHits);
  }

  if (side.enraged) {
    damage *= 1.25;
  }

  if (side.confident && outcome !== "BLOCKED") {
    damage *= 1.3;
    side.confident = false;
  }

  if (outcome === "BLOCKED") {
    damage *= other.traits.has("STONEWALL")
      ? tuning.stonewallBlockedDamage
      : tuning.blockedDamage;
  }

  return damage;
}

function checkKnockdown(
  bout: Bout,
  side: Side,
  other: Side,
  damage: number,
  crit: boolean,
  strike: UndergroundStrike,
  chain: number,
  lucky: boolean,
  clock: number,
) {
  const hardOut = other.hp <= 0;

  if (!hardOut) {
    if (!crit && strike !== "HAYMAKER" && !isComboFinisher(strike, chain)) {
      return false;
    }

    let chance =
      (damage - tuning.flashBase) * tuning.flashPerDamage * chinOf(bout, other);

    if (other.hp < 35) {
      chance *= 1.6;
    }

    if (lucky) {
      chance = Math.max(chance, 0.8);
    }

    if (!(bout.random() < clamp(chance, 0, tuning.flashCap))) {
      return false;
    }
  }

  knockDown(bout, side, other, hardOut, lucky, clock);
  return true;
}

function knockDown(
  bout: Bout,
  side: Side,
  other: Side,
  hardOut: boolean,
  lucky: boolean,
  clock: number,
) {
  other.knockdowns += 1;
  tallyOf(bout, other).knockdownsSuffered += 1;
  tallyOf(bout, side).stats.knockdowns += 1;
  emit(bout, clock, {
    type: "KNOCKDOWN",
    corner: other.corner,
    count: other.knockdowns,
  });
  side.attack = null;
  other.attack = null;

  if (other.knockdowns >= undergroundBoutRules.maxKnockdowns) {
    finish(bout, side, "TKO", "THREE_KNOCKDOWNS", clock, 1_800, lucky);
    return;
  }

  const toughness = effective(bout, other, "toughness");
  let getUp =
    (hardOut
      ? tuning.hardOutGetUpBase
      : tuning.flashGetUpBase +
        Math.max(0, other.hp) / tuning.flashGetUpHpPer) +
    toughness * tuning.getUpPerToughness +
    (other.traits.has("IRON_CHIN") ? 0.22 : 0) -
    (other.traits.has("GLASS_JAW") ? 0.12 : 0) -
    (other.knockdowns - 1) * tuning.getUpPerKnockdown;

  if (lucky) {
    getUp *= 0.35;
  }

  if (!(bout.random() < clamp(getUp, 0.03, 0.97))) {
    finish(
      bout,
      side,
      "KO",
      "TEN_COUNT",
      clock,
      undergroundBoutRules.tenCountMs,
      lucky,
    );
    return;
  }

  const downMs = Math.round(1_500 + bout.random() * 1_900);

  emit(bout, clock, { type: "GET_UP", corner: other.corner }, downMs);
  bout.paused += downMs + 700;
  other.hp = Math.max(
    other.hp,
    tuning.getUpHpBase +
      toughness * tuning.getUpHpPerToughness +
      (other.traits.has("IRON_CHIN") ? tuning.ironChinGetUpHp : 0),
  );
  other.rockedUntil = clock + 2_500;
  side.nextMoveAt = Math.round(clock + 300 + bout.random() * 400);
  other.nextMoveAt = Math.round(clock + 600 + bout.random() * 400);
}

// What a spectator sees after a fighter takes damage.
function afterDamage(bout: Bout, side: Side, clock: number) {
  if (!side.wobbled && side.hp < 30) {
    side.wobbled = true;
    emit(bout, clock, { type: "WOBBLE", corner: side.corner });
  }

  if (side.traits.has("BERSERK") && !side.enraged && side.hp < 42) {
    side.enraged = true;
    emit(bout, clock, { type: "RAGE", corner: side.corner });
  }

  maybeSecondWind(bout, side, clock);
}

function maybeSecondWind(bout: Bout, side: Side, clock: number) {
  if (
    side.traits.has("SECOND_WIND") &&
    side.secondWindRound === 0 &&
    bout.round >= 2 &&
    (side.stamina < side.maxStamina * 0.25 || side.hp < 32)
  ) {
    side.secondWindRound = bout.round;
    side.stamina = side.maxStamina;
    side.hp = Math.min(tuning.startHp, side.hp + 12);
    emit(bout, clock, { type: "SECOND_WIND", corner: side.corner });
  }
}

function maybeCounter(
  bout: Bout,
  side: Side,
  technique: number,
  clock: number,
) {
  if (side.attack) {
    return;
  }

  const chance = side.traits.has("COUNTER")
    ? 0.45
    : Math.max(0, 0.08 + (technique - 5) * 0.015);

  if (bout.random() < chance) {
    side.attack = startAttack(
      bout.random() < 0.5 ? "JAB" : "STRAIGHT",
      clock + 170,
      [],
      true,
    );
  }
}

function callFoul(bout: Bout, side: Side, clock: number) {
  if (!(bout.random() < tuning.foulSeenChance)) {
    return;
  }

  side.warnings += 1;

  const deducted = side.warnings >= 2;

  if (deducted) {
    tallyOf(bout, side).deductions += 1;
  }

  emit(bout, clock, { type: "WARNING", corner: side.corner, deducted });
}

function checkCornerStoppage(bout: Bout) {
  for (const side of [bout.red, bout.blue]) {
    if (side.hp <= tuning.cornerHp && bout.random() < 0.5) {
      finish(
        bout,
        opponentOf(bout, side),
        "TKO",
        "CORNER",
        undergroundBoutRules.roundMs,
        1_500,
        false,
      );
      return;
    }
  }
}

function restBetweenRounds(bout: Bout) {
  for (const side of [bout.red, bout.blue]) {
    side.stamina = Math.min(
      side.maxStamina,
      side.stamina + side.maxStamina * tuning.breakStaminaShare,
    );
    side.hp = Math.min(tuning.startHp, side.hp + tuning.breakHp);
    side.unanswered = 0;
  }
}

// Three judges score each round 10-9 to the fighter who did more, with a
// knockdown costing the fallen fighter a point and a deducted foul costing the
// fouler one.
function scoreDecision(bout: Bout) {
  const scorecards: UndergroundScorecard[] = [];

  for (let judge = 0; judge < 3; judge += 1) {
    let red = 0;
    let blue = 0;

    bout.red.tallies.forEach((redTally, index) => {
      const blueTally = bout.blue.tallies[index] as RoundTally;
      const redView =
        redTally.points *
          (1 + rollUndergroundNoise(bout.random, tuning.judgeSpread)) +
        rollUndergroundNoise(bout.random, tuning.judgeNoise) +
        blueTally.knockdownsSuffered * 12;
      const blueView =
        blueTally.points *
          (1 + rollUndergroundNoise(bout.random, tuning.judgeSpread)) +
        rollUndergroundNoise(bout.random, tuning.judgeNoise) +
        redTally.knockdownsSuffered * 12;
      const redTakesIt =
        redView === blueView ? bout.random() < 0.5 : redView > blueView;
      const winner = redTakesIt ? redTally : blueTally;
      const loser = redTakesIt ? blueTally : redTally;
      const loserScore =
        9 - Math.max(0, loser.knockdownsSuffered - winner.knockdownsSuffered);

      red += (redTakesIt ? 10 : loserScore) - redTally.deductions;
      blue += (redTakesIt ? loserScore : 10) - blueTally.deductions;
    });

    const winner: UndergroundCorner =
      red !== blue
        ? red > blue
          ? "RED"
          : "BLUE"
        : bout.red.landedTotal !== bout.blue.landedTotal
          ? bout.red.landedTotal > bout.blue.landedTotal
            ? "RED"
            : "BLUE"
          : bout.random() < 0.5
            ? "RED"
            : "BLUE";

    scorecards.push({ red, blue, winner });
  }

  const redCards = scorecards.filter((card) => card.winner === "RED").length;
  const winner = redCards >= 2 ? bout.red : bout.blue;
  const roundMs = undergroundBoutRules.roundMs;

  bout.result = {
    winner: winner.corner,
    method: "DECISION",
    stoppage: null,
    round: bout.round,
    clockMs: roundMs,
    atMs: Math.round(timeAt(bout, roundMs) + undergroundBoutRules.decisionMs),
    lucky: false,
    scorecards,
    decision: redCards === 0 || redCards === 3 ? "UNANIMOUS" : "SPLIT",
  };
}

function finish(
  bout: Bout,
  winner: Side,
  method: UndergroundFinishMethod,
  stoppage: UndergroundStoppage,
  clock: number,
  delayMs: number,
  lucky: boolean,
) {
  bout.result = {
    winner: winner.corner,
    method,
    stoppage,
    round: bout.round,
    clockMs: Math.round(clock),
    atMs: Math.round(timeAt(bout, clock) + delayMs),
    lucky,
    scorecards: null,
    decision: null,
  };
}

function effective(bout: Bout, side: Side, stat: keyof UndergroundStats) {
  let value = side.stats[stat];

  if (side.traits.has("SLOW_STARTER")) {
    if (bout.round === 1 && stat === "speed") {
      value -= 2;
    } else if (bout.round === 1 && stat === "technique") {
      value -= 1;
    } else if (
      bout.round === undergroundBoutRules.rounds &&
      (stat === "speed" || stat === "power")
    ) {
      value += 1;
    }
  }

  if (stat === "speed" && side.enraged) {
    value += 1.5;
  }

  if (stat === "speed" && side.secondWindRound === bout.round) {
    value += 1;
  }

  if (stat === "power" || stat === "speed" || stat === "technique") {
    value *= side.form;
  }

  return clamp(value, 0.5, 11.5);
}

// How likely a big shot is to drop this fighter, relative to an average chin.
function chinOf(bout: Bout, side: Side) {
  return (
    (1.45 - effective(bout, side, "toughness") * 0.085) *
    (side.traits.has("IRON_CHIN") ? 0.35 : 1) *
    (side.traits.has("GLASS_JAW") ? 1.8 : 1)
  );
}

// Full strength above half stamina, fading to 68% when spent.
function performance(side: Side) {
  const ratio = clamp(side.stamina / side.maxStamina, 0, 1);

  return ratio >= 0.5 ? 1 : 0.68 + 0.64 * ratio;
}

// A power punch at the end of a run of landed strikes can drop a fighter
// without being a critical: an uppercut after one, a hook or straight after two.
function isComboFinisher(strike: UndergroundStrike, chain: number) {
  return (
    (strike === "UPPERCUT" && chain >= 1) ||
    ((strike === "HOOK" || strike === "STRAIGHT") && chain >= 2)
  );
}

function comboGap(bout: Bout, side: Side, strike: UndergroundStrike) {
  return Math.round(
    tuning.comboGapMs[strike] * (1.15 - effective(bout, side, "speed") * 0.03),
  );
}

function gapAfter(bout: Bout, side: Side) {
  const speed = effective(bout, side, "speed");
  const gap =
    ((tuning.gapSlowMs +
      ((tuning.gapFastMs - tuning.gapSlowMs) * (speed - 1)) / 9) *
      (0.7 + bout.random() * 0.6)) /
    performance(side);

  return side.traits.has("STONEWALL") ? gap * 1.15 : gap;
}

function regenerate(side: Side, clock: number) {
  if (clock > side.regenAt) {
    side.stamina = Math.min(
      side.maxStamina,
      side.stamina +
        ((clock - side.regenAt) / 1_000) *
          (tuning.staminaRegenBase +
            side.stats.stamina * tuning.staminaRegenPerStamina),
    );
  }

  side.regenAt = Math.max(side.regenAt, clock);
}

function spend(bout: Bout, side: Side, amount: number) {
  side.stamina = Math.max(0, side.stamina - amount);

  if (side.stamina < side.maxStamina * 0.22 && side.tiredRound !== bout.round) {
    side.tiredRound = bout.round;
    emit(bout, side.regenAt, { type: "TIRED", corner: side.corner });
  }

  maybeSecondWind(bout, side, side.regenAt);
}

function tallyOf(bout: Bout, side: Side) {
  return side.tallies[bout.round - 1] as RoundTally;
}

function opponentOf(bout: Bout, side: Side) {
  return side === bout.red ? bout.blue : bout.red;
}

function timeAt(bout: Bout, clock: number) {
  return bout.roundStartAt + clock + bout.paused;
}

function emit(bout: Bout, clock: number, body: EventBody, delayMs = 0) {
  bout.events.push({
    ...body,
    atMs: Math.round(timeAt(bout, clock) + delayMs),
    round: bout.round,
    clockMs: Math.round(clock),
  } as UndergroundBoutEvent);
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}
