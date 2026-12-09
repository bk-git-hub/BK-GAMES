import {
  getSlalomOdds,
  getSlalomPayout,
  getSlalomSignalLength,
  isSlalomSeed,
  planSlalomPlayback,
  runSlalomRace,
  slalomEngineVersion,
  slalomOddsRules,
  slalomSides,
  type SlalomDecision,
  type SlalomPlaybackPlan,
  type SlalomRace,
  type SlalomSide,
} from "@bk-games/game-engine";

// What the screens need from the engine, so the web app reads BK Slalom
// through this module alone: the course, the frames and states the replay
// draws, the start signal, the playback plan, and the odds.
export {
  SLALOM_DT,
  SLALOM_FENCE_X,
  SLALOM_FINISH_Y,
  SLALOM_FRAME_FIELDS,
  SLALOM_GATE_COUNT,
  SLALOM_GATE_OFFSET,
  SLALOM_GATE_SPACING,
  SLALOM_LANE_GAP,
  SLALOM_SPLIT_GATES,
  SLALOM_START_RAMP,
  SLALOM_START_Y,
  SLALOM_TURN_AMP,
  getOtherSlalomSide,
  getSlalomASide,
  getSlalomCourseX,
  getSlalomGateX,
  getSlalomGateY,
  getSlalomIdealLine,
  getSlalomLaneX,
  getSlalomOdds,
  getSlalomPayout,
  getSlalomPlaybackRate,
  getSlalomPlaybackTime,
  getSlalomReadyFrame,
  getSlalomSection,
  getSlalomSignalLength,
  getSlalomSignalState,
  isSlalomPhotoFinish,
  isSlalomSeed,
  planSlalomPlayback,
  roundSlalomTime,
  sampleSlalomFrame,
  slalomEngineVersion,
  slalomOddsRules,
  slalomPlaybackRules,
  slalomRaceRules,
  slalomRiderStates,
  slalomRolls,
  slalomSections,
  slalomSides,
  slalomSignalRules,
} from "@bk-games/game-engine";
export type {
  SlalomDecision,
  SlalomEventType,
  SlalomLinePoint,
  SlalomPlaybackPlan,
  SlalomPlaybackSegment,
  SlalomRace,
  SlalomRaceEvent,
  SlalomRiderFrame,
  SlalomRiderResult,
  SlalomRiderState,
  SlalomRiderStatus,
  SlalomSection,
  SlalomSectionId,
  SlalomSide,
  SlalomSignalStage,
  SlalomSignalState,
} from "@bk-games/game-engine";

// BK Slalom on one device, with no account and no server. Two riders race
// down a parallel giant slalom, RED on the left course and BLUE on the
// right; the player backs one side to win at x1.97, with points or for
// nothing, or backs none to watch. Starting a race checks the bet the way a
// server would, draws a random seed only once the bet is fixed, runs the
// race and settles at once; the screen then plays the race back from the
// seed after the start signal, and the views below hold the result and the
// winnings back until the race is decided on screen (or the player skips
// ahead).
//
// The device owns these points: anyone can edit browser storage, so they are
// play money for one player and never move anywhere else.

export const SLALOM_LOCAL_STATE_VERSION = 1;

export const slalomLocalRules = {
  minBet: String(slalomOddsRules.minBet),
  maxBet: String(slalomOddsRules.maxBet),
  // The stake chips on the screen.
  stakes: ["100", "500", "1000"],
  // The recent-results strip shows this many races.
  recentRaces: 20,
} as const;

const keptRaceCount = 30;
const maxCommandIdLength = 128;
const maxAmountDigits = 18;

export type SlalomLocalBet = {
  side: SlalomSide;
  amount: string;
  // In hundredths, as when the bet was placed: 197 is x1.97.
  odds: number;
  won: boolean;
  // Stake included; "0" when the bet lost.
  payout: string;
};

export type SlalomLocalResult = {
  winner: SlalomSide;
  // Across the line ("finish"), or the other rider out first.
  decidedBy: SlalomDecision;
  // Race times to 1/1000 s; null for a rider disqualified or not finishing.
  times: Record<SlalomSide, number | null>;
  falls: Record<SlalomSide, number>;
  // Gates passed, 0 to 20.
  gates: Record<SlalomSide, number>;
};

// A race that has been run.
export type SlalomLocalRaceRecord = {
  // The start command that ran it, so a retried start returns it.
  commandId: string;
  fingerprint: string;
  raceNo: number;
  engineVersion: string;
  // 64 hex characters; the race replays from this seed, and its last
  // character is the course draw. See replaySlalomLocalRace.
  seed: string;
  // The bet was locked and the start signal began.
  lockedAt: string;
  // The gates opened.
  startedAt: string;
  // The race is decided on screen: the result is in.
  finishedAt: string;
  // The player skipped ahead to the result, if they did.
  revealedAt: string | null;
  // The side the player backed, with or without points.
  pick: SlalomSide | null;
  // The points on the pick, if any.
  bet: SlalomLocalBet | null;
  result: SlalomLocalResult;
};

// The bet on a race whose result is not in yet: no outcome, no payout.
export type SlalomLocalLiveBet = Omit<SlalomLocalBet, "won" | "payout">;

// A race on screen before its result is in, as the screen may see it: the
// record without its result and the bet's outcome. The race itself plays
// back from getSlalomLocalReplay.
export type SlalomLocalLiveRace = Omit<SlalomLocalRaceRecord, "bet" | "result"> & {
  bet: SlalomLocalLiveBet | null;
};

export type SlalomLocalState = {
  version: typeof SLALOM_LOCAL_STATE_VERSION;
  nextRaceNo: number;
  // Oldest first, the latest 30.
  races: SlalomLocalRaceRecord[];
};

export type SlalomLocalContext = {
  // Device points, as a decimal string.
  balance: string;
  slalom: SlalomLocalState;
};

export type SlalomLocalStartRequest = {
  commandId: string;
  // The race the bet was made on; a race already run is refused.
  raceNo: number;
  // The side backed to win; null to watch.
  pick: SlalomSide | null;
  // Points on the pick; null to back it for nothing.
  amount: string | null;
};

export type SlalomLocalStartResponse = {
  nowMs: number;
  // The wallet as the screen may show it now; see SlalomLocalView.
  walletBalance: string;
  replayed: boolean;
  // The race the command ran, without its result: it plays back first.
  race: SlalomLocalLiveRace;
  nextRaceNo: number;
};

export type SlalomLocalStartOptions = {
  nowMs: number;
  // A fresh random seed of 64 lowercase hex characters (32 random bytes),
  // called only after the bet is fixed.
  createSeed: () => string;
  // Winnings on the device whose result is not shown yet, in any game, as
  // a decimal string (see getDeviceLocalHeldWinnings); "0" when left out.
  // The bet may not spend them.
  held?: string;
};

// The winnings of a race still on screen: paid on the device at the start,
// but no screen shows them and no game may spend them until `until` (epoch
// ms), when the race's result goes up.
export type SlalomLocalHeldWinnings = {
  // Points, as a decimal string.
  amount: string;
  until: number;
};

// The recent-results strip: the latest revealed races and who is on a run.
export type SlalomLocalRecent = {
  // The latest 20 races whose result is in, oldest first.
  races: { raceNo: number; winner: SlalomSide }[];
  // Wins in those races.
  counts: Record<SlalomSide, number>;
  // The side that won the latest race whose result is in, and how many
  // races in a row it has won among the stored 30; null before any result.
  streak: { side: SlalomSide; count: number } | null;
};

export type SlalomLocalView = {
  nowMs: number;
  // The wallet as the screen may show it: a winning bet is paid on the
  // device at the start, but its payout stays out of this balance until
  // the race's result is in (see getSlalomLocalHeldWinnings). Other games'
  // held winnings are still in it. Never below 0.
  walletBalance: string;
  // The race the next bet is for.
  nextRaceNo: number;
  // The race on screen until its result is in. It is already settled; the
  // screen holds the result back until the playback reaches the decision.
  liveRace: SlalomLocalLiveRace | null;
  // The latest race whose result is in.
  lastRace: SlalomLocalRaceRecord | null;
  // Races on screen are not in it.
  recent: SlalomLocalRecent;
};

// A race as the screen plays it back: the full race with every frame, and
// the plan that sets its slow motion and fast-forward.
export type SlalomLocalReplay = {
  race: SlalomRace;
  plan: SlalomPlaybackPlan;
};

export type SlalomLocalErrorCode =
  | "INVALID_REQUEST"
  | "INSUFFICIENT_BALANCE"
  | "BET_TOO_LOW"
  | "BET_TOO_HIGH"
  | "IDEMPOTENCY_CONFLICT"
  | "RACE_CLOSED"
  | "RACE_IN_PROGRESS";

export class SlalomLocalError extends Error {
  readonly code: SlalomLocalErrorCode;

  constructor(code: SlalomLocalErrorCode, message: string) {
    super(message);
    this.code = code;
    this.name = "SlalomLocalError";
  }
}

type NormalizedBet = { side: SlalomSide; amount: bigint };

type NormalizedStart = {
  commandId: string;
  raceNo: number;
  pick: SlalomSide | null;
  bet: NormalizedBet | null;
  fingerprint: string;
};

export function createSlalomLocalState(): SlalomLocalState {
  return { version: SLALOM_LOCAL_STATE_VERSION, nextRaceNo: 1, races: [] };
}

export function getSlalomLocalView(
  context: SlalomLocalContext,
  nowMs: number,
): SlalomLocalView {
  const { races } = context.slalom;
  const latest = races[races.length - 1] ?? null;
  const liveRace = latest && isOnScreen(latest, nowMs) ? latest : null;
  const lastRace = liveRace ? (races[races.length - 2] ?? null) : latest;

  return {
    nowMs,
    walletBalance: getShownBalance(context, nowMs),
    nextRaceNo: context.slalom.nextRaceNo,
    liveRace: liveRace ? hideResult(liveRace) : null,
    lastRace: lastRace ? cloneRaceRecord(lastRace) : null,
    recent: getSlalomLocalRecent(context.slalom, nowMs),
  };
}

// The recent-results strip at `nowMs`, from the stored races whose result is
// in. Only the latest race can still be on screen: a race starts only once
// the one before it has its result in, so the rest stay in even if the
// device clock goes back.
export function getSlalomLocalRecent(
  state: SlalomLocalState,
  nowMs: number,
): SlalomLocalRecent {
  const stored = state.races;
  const onScreen = stored[stored.length - 1];
  const revealed =
    onScreen && isOnScreen(onScreen, nowMs) ? stored.slice(0, -1) : stored;
  const races = revealed
    .slice(-slalomLocalRules.recentRaces)
    .map((race) => ({ raceNo: race.raceNo, winner: race.result.winner }));
  const counts: Record<SlalomSide, number> = { RED: 0, BLUE: 0 };

  for (const race of races) counts[race.winner] += 1;

  const latest = revealed[revealed.length - 1];
  let streak: SlalomLocalRecent["streak"] = null;

  if (latest) {
    const side = latest.result.winner;
    let count = 0;

    for (let index = revealed.length - 1; index >= 0; index -= 1) {
      if (revealed[index].result.winner !== side) break;
      count += 1;
    }

    streak = { side, count };
  }

  return { races, counts, streak };
}

// Places the bet (or none, to watch), runs the race and settles it in one
// step. The bet may spend the balance less the winnings held on any screen
// (`options.held`). Throws a SlalomLocalError when the bet is refused,
// having changed nothing and drawn no seed; a retried command returns the
// race it already ran, whatever is held now.
export function startSlalomLocalRace(
  context: SlalomLocalContext,
  request: unknown,
  options: SlalomLocalStartOptions,
): SlalomLocalContext & { response: SlalomLocalStartResponse } {
  const { commandId, raceNo, pick, bet, fingerprint } =
    normalizeStartRequest(request);
  const state = context.slalom;
  const existing = state.races.find(
    (record) => record.commandId === commandId,
  );

  if (existing) {
    if (existing.fingerprint !== fingerprint) {
      throw new SlalomLocalError(
        "IDEMPOTENCY_CONFLICT",
        `Command ${commandId} was reused with a different bet.`,
      );
    }

    return {
      ...context,
      response: {
        nowMs: options.nowMs,
        walletBalance: getShownBalance(context, options.nowMs),
        replayed: true,
        race: hideResult(existing),
        nextRaceNo: state.nextRaceNo,
      },
    };
  }

  if (raceNo !== state.nextRaceNo) {
    throw new SlalomLocalError(
      "RACE_CLOSED",
      `Race ${raceNo} is not open for bets; race ${state.nextRaceNo} is.`,
    );
  }

  const latest = state.races[state.races.length - 1];

  if (latest && isOnScreen(latest, options.nowMs)) {
    throw new SlalomLocalError(
      "RACE_IN_PROGRESS",
      `Race ${latest.raceNo} is still running.`,
    );
  }

  const balance = BigInt(context.balance);

  if (bet) {
    const minBet = BigInt(slalomLocalRules.minBet);
    const maxBet = BigInt(slalomLocalRules.maxBet);
    const held = readHeld(options.held);

    if (bet.amount > balance - held) {
      throw new SlalomLocalError(
        "INSUFFICIENT_BALANCE",
        `The bet is ${bet.amount.toString()} points, ${describeShortfall(held)}.`,
      );
    }

    if (bet.amount < minBet) {
      throw new SlalomLocalError(
        "BET_TOO_LOW",
        `Bet amount must be at least ${minBet.toString()}.`,
      );
    }

    if (bet.amount > maxBet) {
      throw new SlalomLocalError(
        "BET_TOO_HIGH",
        `Bet amount must not exceed ${maxBet.toString()}.`,
      );
    }
  }

  const seed = options.createSeed().trim().toLowerCase();

  if (!isSlalomSeed(seed)) {
    throw new Error("createSeed must return 64 hex characters.");
  }

  // The plan needs only the race's events, so no frames are recorded here.
  const race = runSlalomRace(seed);
  const plan = planSlalomPlayback(race, pick);
  const startedAtMs =
    options.nowMs + Math.round(getSlalomSignalLength() * 1000);
  const finishedAtMs = startedAtMs + Math.ceil(plan.decidedWall * 1000);
  const result = getResult(race);
  const settledBet = bet ? settleBet(bet, result) : null;
  const record: SlalomLocalRaceRecord = {
    commandId,
    fingerprint,
    raceNo,
    engineVersion: slalomEngineVersion,
    seed,
    lockedAt: new Date(options.nowMs).toISOString(),
    startedAt: new Date(startedAtMs).toISOString(),
    finishedAt: new Date(finishedAtMs).toISOString(),
    revealedAt: null,
    pick,
    bet: settledBet,
    result,
  };
  const nextBalance =
    balance -
    (bet?.amount ?? BigInt(0)) +
    BigInt(settledBet?.payout ?? "0");
  const next: SlalomLocalContext = {
    balance: nextBalance.toString(),
    slalom: {
      version: SLALOM_LOCAL_STATE_VERSION,
      nextRaceNo: raceNo + 1,
      races: [...state.races, record].slice(-keptRaceCount),
    },
  };

  return {
    ...next,
    response: {
      nowMs: options.nowMs,
      walletBalance: getShownBalance(next, options.nowMs),
      replayed: false,
      race: hideResult(record),
      nextRaceNo: raceNo + 1,
    },
  };
}

// Shows the result of the race on screen now, as if it had just been
// decided. The race was settled when it started; this only cuts its
// playback short. Returns the same state when that race is not on screen.
export function revealSlalomLocalRace(
  state: SlalomLocalState,
  raceNo: number,
  nowMs: number,
): SlalomLocalState {
  const latest = state.races[state.races.length - 1];

  if (!latest || latest.raceNo !== raceNo || !isOnScreen(latest, nowMs)) {
    return state;
  }

  return {
    ...state,
    races: [
      ...state.races.slice(0, -1),
      { ...latest, revealedAt: new Date(nowMs).toISOString() },
    ],
  };
}

// The winnings of the race on screen, if its bet won, held until its result
// goes up; null when nothing is held. Only the latest race can be on screen:
// a race starts only once the one before it has its result in.
export function getSlalomLocalHeldWinnings(
  state: SlalomLocalState,
  nowMs: number,
): SlalomLocalHeldWinnings | null {
  const latest = state.races[state.races.length - 1];

  if (!latest?.bet?.won || !isOnScreen(latest, nowMs)) {
    return null;
  }

  return { amount: latest.bet.payout, until: getSlalomLocalRevealAt(latest) };
}

// When the race's result goes up: when the race is decided on screen, or
// earlier when the player skipped ahead.
export function getSlalomLocalRevealAt(
  race: Pick<SlalomLocalRaceRecord, "finishedAt" | "revealedAt">,
): number {
  const finishedAtMs = Date.parse(race.finishedAt);

  return race.revealedAt === null
    ? finishedAtMs
    : Math.min(finishedAtMs, Date.parse(race.revealedAt));
}

// The full race of a record, with its frames and playback plan, for the
// screen to play back. Null when this engine would not run it the same way
// (another engine version wrote it, or the rerun reaches another result), so
// the screen shows the stored result instead.
export function replaySlalomLocalRace(
  record: SlalomLocalRaceRecord,
): SlalomLocalReplay | null {
  if (record.engineVersion !== slalomEngineVersion || !isSlalomSeed(record.seed)) {
    return null;
  }

  const race = runSlalomRace(record.seed, { record: true });
  const rerun = getResult(race);
  const stored = record.result;
  const same =
    rerun.winner === stored.winner &&
    rerun.decidedBy === stored.decidedBy &&
    slalomSides.every(
      (side) =>
        rerun.times[side] === stored.times[side] &&
        rerun.falls[side] === stored.falls[side] &&
        rerun.gates[side] === stored.gates[side],
    );

  return same ? { race, plan: planSlalomPlayback(race, record.pick) } : null;
}

// The replay of stored race `raceNo`, the one on screen included; null when
// it is not stored or would not replay the same.
export function getSlalomLocalReplay(
  state: SlalomLocalState,
  raceNo: number,
): SlalomLocalReplay | null {
  const record = state.races.find((race) => race.raceNo === raceNo);

  return record ? replaySlalomLocalRace(record) : null;
}

// Reads a stored state back. Returns null when the value is not one this
// version wrote; a damaged race is dropped rather than the rest.
export function parseSlalomLocalState(value: unknown): SlalomLocalState | null {
  if (!isRecord(value) || value.version !== SLALOM_LOCAL_STATE_VERSION) {
    return null;
  }

  const races = (
    Array.isArray(value.races) ? value.races.filter(isRaceRecord) : []
  )
    .slice(-keptRaceCount)
    .map(cloneRaceRecord);
  const lastRaceNo = races.reduce(
    (highest, race) => Math.max(highest, race.raceNo),
    0,
  );
  const storedNext = isPositiveInteger(value.nextRaceNo) ? value.nextRaceNo : 1;

  return {
    version: SLALOM_LOCAL_STATE_VERSION,
    nextRaceNo: Math.max(storedNext, lastRaceNo + 1),
    races,
  };
}

function normalizeStartRequest(request: unknown): NormalizedStart {
  if (!isRecord(request)) {
    throw invalidRequest("The start request must be an object.");
  }

  const commandId =
    typeof request.commandId === "string" ? request.commandId.trim() : "";

  if (!commandId || commandId.length > maxCommandIdLength) {
    throw invalidRequest(
      `commandId must be 1 to ${maxCommandIdLength} characters.`,
    );
  }

  if (!isPositiveInteger(request.raceNo)) {
    throw invalidRequest("raceNo must be a positive integer.");
  }

  const pick = readPick(request.pick);
  const amount = readAmount(request.amount);

  if (amount !== null && pick === null) {
    throw invalidRequest("Points need a side to back.");
  }

  return {
    commandId,
    raceNo: request.raceNo,
    pick,
    bet:
      pick !== null && amount !== null
        ? { side: pick, amount: BigInt(amount) }
        : null,
    fingerprint: JSON.stringify([request.raceNo, pick, amount]),
  };
}

function readPick(value: unknown): SlalomSide | null {
  if (value === null) {
    return null;
  }

  if (!isSide(value)) {
    throw invalidRequest('pick must be "RED" or "BLUE", or null to watch.');
  }

  return value;
}

function readAmount(value: unknown): string | null {
  if (value === null) {
    return null;
  }

  if (
    typeof value !== "string" ||
    !new RegExp(`^\\d{1,${maxAmountDigits}}$`).test(value) ||
    BigInt(value) <= BigInt(0)
  ) {
    throw invalidRequest("amount must be a positive integer, or null.");
  }

  return value;
}

function getResult(race: SlalomRace): SlalomLocalResult {
  const { RED, BLUE } = race.riders;

  return {
    winner: race.winner,
    decidedBy: race.decidedBy,
    times: { RED: RED.time, BLUE: BLUE.time },
    falls: { RED: RED.falls, BLUE: BLUE.falls },
    gates: { RED: RED.gates, BLUE: BLUE.gates },
  };
}

function settleBet(bet: NormalizedBet, result: SlalomLocalResult): SlalomLocalBet {
  const won = result.winner === bet.side;

  return {
    side: bet.side,
    amount: bet.amount.toString(),
    odds: getSlalomOdds(),
    won,
    payout: won ? getSlalomPayout(bet.amount).toString() : "0",
  };
}

function isOnScreen(race: SlalomLocalRaceRecord, nowMs: number) {
  return nowMs < getSlalomLocalRevealAt(race);
}

// The wallet less the winnings of the race on screen, if it won. Never below
// 0: the card tables spend without asking what is held, and so did every
// game before winnings were held.
function getShownBalance(context: SlalomLocalContext, nowMs: number) {
  const held = getSlalomLocalHeldWinnings(context.slalom, nowMs);

  if (!held) {
    return context.balance;
  }

  const shown = BigInt(context.balance) - BigInt(held.amount);

  return (shown > BigInt(0) ? shown : BigInt(0)).toString();
}

// Winnings held until their result is shown, as a start's options carry
// them.
function readHeld(value: string | undefined) {
  if (value === undefined) {
    return BigInt(0);
  }

  if (!isPointString(value)) {
    throw new Error("held must be a whole number of points as a string.");
  }

  return BigInt(value);
}

// Why a bet is more than the wallet can spend.
function describeShortfall(held: bigint) {
  return held > BigInt(0)
    ? `more than the wallet can spend while ${held.toString()} of its points are winnings held until their result is shown`
    : "more than the wallet holds";
}

function hideResult(race: SlalomLocalRaceRecord): SlalomLocalLiveRace {
  return {
    commandId: race.commandId,
    fingerprint: race.fingerprint,
    raceNo: race.raceNo,
    engineVersion: race.engineVersion,
    seed: race.seed,
    lockedAt: race.lockedAt,
    startedAt: race.startedAt,
    finishedAt: race.finishedAt,
    revealedAt: race.revealedAt,
    pick: race.pick,
    bet: race.bet
      ? { side: race.bet.side, amount: race.bet.amount, odds: race.bet.odds }
      : null,
  };
}

function cloneResult(result: SlalomLocalResult): SlalomLocalResult {
  return {
    winner: result.winner,
    decidedBy: result.decidedBy,
    times: { RED: result.times.RED, BLUE: result.times.BLUE },
    falls: { RED: result.falls.RED, BLUE: result.falls.BLUE },
    gates: { RED: result.gates.RED, BLUE: result.gates.BLUE },
  };
}

function cloneRaceRecord(race: SlalomLocalRaceRecord): SlalomLocalRaceRecord {
  return {
    commandId: race.commandId,
    fingerprint: race.fingerprint,
    raceNo: race.raceNo,
    engineVersion: race.engineVersion,
    seed: race.seed,
    lockedAt: race.lockedAt,
    startedAt: race.startedAt,
    finishedAt: race.finishedAt,
    revealedAt: race.revealedAt,
    pick: race.pick,
    bet: race.bet
      ? {
          side: race.bet.side,
          amount: race.bet.amount,
          odds: race.bet.odds,
          won: race.bet.won,
          payout: race.bet.payout,
        }
      : null,
    result: cloneResult(race.result),
  };
}

function invalidRequest(message: string) {
  return new SlalomLocalError("INVALID_REQUEST", message);
}

function isBet(value: unknown): value is SlalomLocalBet {
  return (
    isRecord(value) &&
    isSide(value.side) &&
    isPointString(value.amount) &&
    isPositiveInteger(value.odds) &&
    typeof value.won === "boolean" &&
    isPointString(value.payout)
  );
}

function isSideRecord<T>(
  value: unknown,
  check: (item: unknown) => item is T,
): value is Record<SlalomSide, T> {
  return isRecord(value) && check(value.RED) && check(value.BLUE);
}

function isTime(value: unknown): value is number | null {
  return (
    value === null ||
    (typeof value === "number" && Number.isFinite(value) && value > 0)
  );
}

function isGateCount(value: unknown): value is number {
  return isCount(value) && value <= 20;
}

function isResult(value: unknown): value is SlalomLocalResult {
  return (
    isRecord(value) &&
    isSide(value.winner) &&
    (value.decidedBy === "finish" ||
      value.decidedBy === "dsq" ||
      value.decidedBy === "dnf") &&
    isSideRecord(value.times, isTime) &&
    isSideRecord(value.falls, isCount) &&
    isSideRecord(value.gates, isGateCount)
  );
}

function isRaceRecord(value: unknown): value is SlalomLocalRaceRecord {
  return (
    isRecord(value) &&
    typeof value.commandId === "string" &&
    typeof value.fingerprint === "string" &&
    isPositiveInteger(value.raceNo) &&
    typeof value.engineVersion === "string" &&
    isSlalomSeed(value.seed) &&
    isTimestamp(value.lockedAt) &&
    isTimestamp(value.startedAt) &&
    isTimestamp(value.finishedAt) &&
    (value.revealedAt === null || isTimestamp(value.revealedAt)) &&
    (value.pick === null || isSide(value.pick)) &&
    (value.bet === null || (isBet(value.bet) && value.bet.side === value.pick)) &&
    isResult(value.result)
  );
}

function isSide(value: unknown): value is SlalomSide {
  return value === "RED" || value === "BLUE";
}

function isTimestamp(value: unknown) {
  return typeof value === "string" && Number.isFinite(Date.parse(value));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

function isPointString(value: unknown) {
  return typeof value === "string" && /^\d{1,30}$/.test(value);
}
