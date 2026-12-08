import {
  bmxEngineVersion,
  bmxRoster,
  getBmxCadenceLength,
  getBmxOdds,
  getBmxPayout,
  planBmxPlayback,
  runBmxRace,
  type BmxPlaybackPlan,
  type BmxRace,
  type BmxResultStatus,
} from "@bk-games/game-engine";

// What the screens need from the engine, so the web app reads BK BMX through
// this module alone. Riders' stats are public in BMX: the screen shows them.
export {
  BMX_DT,
  BMX_FINISH_X,
  BMX_FRAME_FIELDS,
  BMX_RIDER_COUNT,
  bmxBerms,
  bmxCadenceRules,
  bmxChaos,
  bmxEngineVersion,
  bmxJumps,
  bmxModes,
  bmxOddsRules,
  bmxOddsTable,
  bmxPlaybackRules,
  bmxRollers,
  bmxRoster,
  bmxSections,
  bmxZones,
  getBmxBank,
  getBmxBankEnvelope,
  getBmxBermIndex,
  getBmxBermOutside,
  getBmxCadenceLength,
  getBmxCadenceState,
  getBmxCrashRate,
  getBmxGateFrame,
  getBmxGroundHeight,
  getBmxOdds,
  getBmxPayout,
  getBmxPlaybackRate,
  getBmxPlaybackTime,
  getBmxRider,
  getBmxRollerIndex,
  getBmxSectionName,
  getBmxTrackCurvature,
  getBmxTrackHeight,
  getBmxTrackSlope,
  getBmxTrackZone,
  getBmxWinChance,
  isBmxPhotoFinish,
  planBmxPlayback,
  sampleBmxFrame,
} from "@bk-games/game-engine";
export type {
  BmxCadenceStage,
  BmxCadenceState,
  BmxCrashCause,
  BmxEventType,
  BmxJump,
  BmxPlaybackPlan,
  BmxPlaybackSegment,
  BmxRace,
  BmxRaceEvent,
  BmxRaceResult,
  BmxResultStatus,
  BmxRider,
  BmxRiderFrame,
  BmxRiderStats,
  BmxSection,
  BmxSectionKind,
} from "@bk-games/game-engine";

// BK BMX on one device, with no account and no server. Eight riders race
// 380 m over four jumps and three berms; the player picks one to win, with
// points at fixed odds or for nothing, or picks none to watch. Starting a
// race checks the bet the way a
// server would, draws a random seed only once the bet is fixed, runs the race
// and settles at once; the screen then plays the race back from the seed
// through the random-start gate call, and the views below hold the result
// back until the last rider is in on screen (or the player skips ahead).
//
// The device owns these points: anyone can edit browser storage, so they are
// play money for one player and never move anywhere else.

export const BMX_LOCAL_STATE_VERSION = 1;

export const bmxLocalRules = {
  minBet: "100",
  maxBet: "1000",
  // The stake chips on the screen.
  stakes: ["100", "500", "1000"],
} as const;

const keptRaceCount = 30;
const maxCommandIdLength = 128;
const maxAmountDigits = 18;

export type BmxLocalBet = {
  riderId: number;
  amount: string;
  // In tenths: 41 is x4.1.
  odds: number;
  status: "WON" | "LOST";
  // Stake included; "0" when the bet lost.
  payoutAmount: string;
};

export type BmxLocalResult = {
  riderId: number;
  place: number;
  // Finish time in race seconds; null for a rider who did not finish.
  time: number | null;
  status: BmxResultStatus;
  crashes: number;
  mistakes: number;
  // Start gate, from 1.
  lane: number;
};

// A race that has been run.
export type BmxLocalRaceRecord = {
  // The start command that ran it, so a retried start returns it.
  commandId: string;
  fingerprint: string;
  raceNo: number;
  engineVersion: string;
  // The race replays from this seed; see replayBmxLocalRace.
  seed: string;
  // The bet was locked and the gate call began.
  lockedAt: string;
  // The gate dropped.
  startedAt: string;
  // The last rider is in or out on screen: the result is in.
  finishedAt: string;
  // The player skipped ahead to the result, if they did.
  revealedAt: string | null;
  // The rider the player picked to win, with or without points.
  pick: number | null;
  // The points on the pick, if any.
  bet: BmxLocalBet | null;
  // In finishing order.
  results: BmxLocalResult[];
  // The rider first into berm 1.
  holeshot: number;
};

export type BmxLocalState = {
  version: typeof BMX_LOCAL_STATE_VERSION;
  nextRaceNo: number;
  // Oldest first.
  races: BmxLocalRaceRecord[];
};

export type BmxLocalContext = {
  // Device points, as a decimal string.
  balance: string;
  bmx: BmxLocalState;
};

export type BmxLocalStartRequest = {
  commandId: string;
  // The race the bet was made on; a race already run is refused.
  raceNo: number;
  // The rider picked to win; null to watch.
  pick: number | null;
  // Points on the pick; null to pick for nothing.
  amount: string | null;
};

export type BmxLocalStartResponse = {
  nowMs: number;
  walletBalance: string;
  replayed: boolean;
  race: BmxLocalRaceRecord;
  nextRaceNo: number;
};

export type BmxLocalStartOptions = {
  nowMs: number;
  // A fresh random seed, called only after the bet is fixed.
  createSeed: () => string;
  // Winnings on the device whose result is not shown yet, in any game, as
  // a decimal string (see getDeviceLocalHeldWinnings); "0" when left out.
  // The bet may not spend them.
  held?: string;
};

// The winnings of a race still on screen: paid on the device at the start,
// but no screen shows them and no game may spend them until `until` (epoch
// ms), when the race's result goes up.
export type BmxLocalHeldWinnings = {
  // Points, as a decimal string.
  amount: string;
  until: number;
};

export type BmxLocalView = {
  nowMs: number;
  walletBalance: string;
  // The race the next bet is for.
  nextRaceNo: number;
  // The race on screen until its result is in. It is already settled; the
  // screen holds the result back until the playback reaches the finish.
  liveRace: BmxLocalRaceRecord | null;
  // The latest race whose result is in.
  lastRace: BmxLocalRaceRecord | null;
};

// A race as the screen plays it back: the full race with every frame, and
// the plan that sets its slow motion and fast-forward.
export type BmxLocalReplay = {
  race: BmxRace;
  plan: BmxPlaybackPlan;
};

export type BmxLocalErrorCode =
  | "INVALID_REQUEST"
  | "INSUFFICIENT_BALANCE"
  | "BET_TOO_LOW"
  | "BET_TOO_HIGH"
  | "IDEMPOTENCY_CONFLICT"
  | "RACE_CLOSED"
  | "RACE_IN_PROGRESS";

export class BmxLocalError extends Error {
  readonly code: BmxLocalErrorCode;

  constructor(code: BmxLocalErrorCode, message: string) {
    super(message);
    this.code = code;
    this.name = "BmxLocalError";
  }
}

type NormalizedBet = { riderId: number; amount: bigint };

type NormalizedStart = {
  commandId: string;
  raceNo: number;
  pick: number | null;
  bet: NormalizedBet | null;
  fingerprint: string;
};

export function createBmxLocalState(): BmxLocalState {
  return { version: BMX_LOCAL_STATE_VERSION, nextRaceNo: 1, races: [] };
}

export function getBmxLocalView(
  context: BmxLocalContext,
  nowMs: number,
): BmxLocalView {
  const { races } = context.bmx;
  const latest = races[races.length - 1] ?? null;
  const liveRace = latest && isOnScreen(latest, nowMs) ? latest : null;
  const lastRace = liveRace ? (races[races.length - 2] ?? null) : latest;

  return {
    nowMs,
    walletBalance: context.balance,
    nextRaceNo: context.bmx.nextRaceNo,
    liveRace: liveRace ? cloneRaceRecord(liveRace) : null,
    lastRace: lastRace ? cloneRaceRecord(lastRace) : null,
  };
}

// Places the bet (or none, to watch), runs the race and settles it in one
// step. The bet may spend the balance less the winnings held on any screen
// (`options.held`). Throws a BmxLocalError when the bet is refused; a
// retried command returns the race it already ran, whatever is held now.
export function startBmxLocalRace(
  context: BmxLocalContext,
  request: unknown,
  options: BmxLocalStartOptions,
): BmxLocalContext & { response: BmxLocalStartResponse } {
  const { commandId, raceNo, pick, bet, fingerprint } =
    normalizeStartRequest(request);
  const state = context.bmx;
  const existing = state.races.find(
    (record) => record.commandId === commandId,
  );

  if (existing) {
    if (existing.fingerprint !== fingerprint) {
      throw new BmxLocalError(
        "IDEMPOTENCY_CONFLICT",
        `Command ${commandId} was reused with a different bet.`,
      );
    }

    return {
      ...context,
      response: {
        nowMs: options.nowMs,
        walletBalance: context.balance,
        replayed: true,
        race: cloneRaceRecord(existing),
        nextRaceNo: state.nextRaceNo,
      },
    };
  }

  if (raceNo !== state.nextRaceNo) {
    throw new BmxLocalError(
      "RACE_CLOSED",
      `Race ${raceNo} is not open for bets; race ${state.nextRaceNo} is.`,
    );
  }

  const latest = state.races[state.races.length - 1];

  if (latest && isOnScreen(latest, options.nowMs)) {
    throw new BmxLocalError(
      "RACE_IN_PROGRESS",
      `Race ${latest.raceNo} is still running.`,
    );
  }

  const balance = BigInt(context.balance);

  if (bet) {
    const minBet = BigInt(bmxLocalRules.minBet);
    const maxBet = BigInt(bmxLocalRules.maxBet);
    const held = readHeld(options.held);

    if (bet.amount > balance - held) {
      throw new BmxLocalError(
        "INSUFFICIENT_BALANCE",
        `The bet is ${bet.amount.toString()} points, ${describeShortfall(held)}.`,
      );
    }

    if (bet.amount < minBet) {
      throw new BmxLocalError(
        "BET_TOO_LOW",
        `Bet amount must be at least ${minBet.toString()}.`,
      );
    }

    if (bet.amount > maxBet) {
      throw new BmxLocalError(
        "BET_TOO_HIGH",
        `Bet amount must not exceed ${maxBet.toString()}.`,
      );
    }
  }

  const seed = options.createSeed().trim();

  if (!seed) {
    throw new Error("createSeed returned an empty seed.");
  }

  // The frames are kept only long enough to time the playback.
  const race = runBmxRace(seed, { record: true });
  const plan = planBmxPlayback(race, pick);
  const startedAtMs =
    options.nowMs + Math.round(getBmxCadenceLength(race.gateDelay) * 1000);
  const finishedAtMs = startedAtMs + Math.ceil(plan.revealWall * 1000);
  const results = race.results.map(
    (result): BmxLocalResult => ({
      riderId: result.id,
      place: result.place,
      time: result.time,
      status: result.status,
      crashes: result.crashes,
      mistakes: result.mistakes,
      lane: result.lane,
    }),
  );
  const settledBet = bet ? settleBet(bet, results) : null;
  const record: BmxLocalRaceRecord = {
    commandId,
    fingerprint,
    raceNo,
    engineVersion: bmxEngineVersion,
    seed,
    lockedAt: new Date(options.nowMs).toISOString(),
    startedAt: new Date(startedAtMs).toISOString(),
    finishedAt: new Date(finishedAtMs).toISOString(),
    revealedAt: null,
    pick,
    bet: settledBet,
    results,
    holeshot: race.holeshot,
  };
  const nextBalance =
    balance -
    (bet?.amount ?? BigInt(0)) +
    BigInt(settledBet?.payoutAmount ?? "0");

  return {
    balance: nextBalance.toString(),
    bmx: {
      version: BMX_LOCAL_STATE_VERSION,
      nextRaceNo: raceNo + 1,
      races: [...state.races, record].slice(-keptRaceCount),
    },
    response: {
      nowMs: options.nowMs,
      walletBalance: nextBalance.toString(),
      replayed: false,
      race: cloneRaceRecord(record),
      nextRaceNo: raceNo + 1,
    },
  };
}

// Shows the result of the race on screen now, as if the last rider had just
// come in. The race was settled when it started; this only cuts its playback
// short. Returns the same state when that race is not on screen.
export function revealBmxLocalRace(
  state: BmxLocalState,
  raceNo: number,
  nowMs: number,
): BmxLocalState {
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
export function getBmxLocalHeldWinnings(
  state: BmxLocalState,
  nowMs: number,
): BmxLocalHeldWinnings | null {
  const latest = state.races[state.races.length - 1];

  if (!latest || latest.bet?.status !== "WON" || !isOnScreen(latest, nowMs)) {
    return null;
  }

  return {
    amount: latest.bet.payoutAmount,
    until: getBmxLocalRevealAt(latest),
  };
}

// When the race's result goes up: when the last rider comes in on screen, or
// earlier when the player skipped ahead.
export function getBmxLocalRevealAt(race: BmxLocalRaceRecord): number {
  const finishedAtMs = Date.parse(race.finishedAt);

  return race.revealedAt === null
    ? finishedAtMs
    : Math.min(finishedAtMs, Date.parse(race.revealedAt));
}

// The full race of a record, with its frames and playback plan, for the
// screen to play back. Null when this engine would not run it the same way
// (another engine version wrote it), so the screen shows the stored result.
export function replayBmxLocalRace(
  record: BmxLocalRaceRecord,
): BmxLocalReplay | null {
  if (record.engineVersion !== bmxEngineVersion) {
    return null;
  }

  const race = runBmxRace(record.seed, { record: true });
  const same =
    race.holeshot === record.holeshot &&
    race.results.length === record.results.length &&
    race.results.every((result, index) => {
      const stored = record.results[index];

      return (
        stored !== undefined &&
        result.id === stored.riderId &&
        result.place === stored.place &&
        result.time === stored.time &&
        result.status === stored.status
      );
    });

  return same
    ? { race, plan: planBmxPlayback(race, record.pick) }
    : null;
}

// Reads a stored state back. Returns null when the value is not one this
// version wrote; a damaged race is dropped rather than the rest.
export function parseBmxLocalState(value: unknown): BmxLocalState | null {
  if (!isRecord(value) || value.version !== BMX_LOCAL_STATE_VERSION) {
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
    version: BMX_LOCAL_STATE_VERSION,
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
    throw invalidRequest("Points need a rider to back.");
  }

  return {
    commandId,
    raceNo: request.raceNo,
    pick,
    bet:
      pick !== null && amount !== null
        ? { riderId: pick, amount: BigInt(amount) }
        : null,
    fingerprint: JSON.stringify([request.raceNo, pick, amount]),
  };
}

function readPick(value: unknown): number | null {
  if (value === null) {
    return null;
  }

  if (!isRiderId(value)) {
    throw invalidRequest(
      `pick must be a rider from 1 to ${bmxRoster.length}, or null to watch.`,
    );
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

function settleBet(
  bet: NormalizedBet,
  results: readonly BmxLocalResult[],
): BmxLocalBet {
  const odds = getBmxOdds(bet.riderId) as number;
  const won = results[0]?.riderId === bet.riderId;

  return {
    riderId: bet.riderId,
    amount: bet.amount.toString(),
    odds,
    status: won ? "WON" : "LOST",
    payoutAmount: won ? getBmxPayout(bet.amount, odds).toString() : "0",
  };
}

function isOnScreen(race: BmxLocalRaceRecord, nowMs: number) {
  return nowMs < getBmxLocalRevealAt(race);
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

function cloneRaceRecord(race: BmxLocalRaceRecord): BmxLocalRaceRecord {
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
    bet: race.bet ? { ...race.bet } : null,
    results: race.results.map((result) => ({ ...result })),
    holeshot: race.holeshot,
  };
}

function invalidRequest(message: string) {
  return new BmxLocalError("INVALID_REQUEST", message);
}

function isBet(value: unknown): value is BmxLocalBet {
  return (
    isRecord(value) &&
    isRiderId(value.riderId) &&
    isPointString(value.amount) &&
    isPositiveInteger(value.odds) &&
    (value.status === "WON" || value.status === "LOST") &&
    isPointString(value.payoutAmount)
  );
}

function isResult(value: unknown): value is BmxLocalResult {
  return (
    isRecord(value) &&
    isRiderId(value.riderId) &&
    isPositiveInteger(value.place) &&
    (value.time === null ||
      (typeof value.time === "number" && Number.isFinite(value.time))) &&
    (value.status === "fin" ||
      value.status === "dnf" ||
      value.status === "unf") &&
    isCount(value.crashes) &&
    isCount(value.mistakes) &&
    isPositiveInteger(value.lane)
  );
}

function isRaceRecord(value: unknown): value is BmxLocalRaceRecord {
  return (
    isRecord(value) &&
    typeof value.commandId === "string" &&
    typeof value.fingerprint === "string" &&
    isPositiveInteger(value.raceNo) &&
    typeof value.engineVersion === "string" &&
    typeof value.seed === "string" &&
    value.seed.trim().length > 0 &&
    isTimestamp(value.lockedAt) &&
    isTimestamp(value.startedAt) &&
    isTimestamp(value.finishedAt) &&
    (value.revealedAt === null || isTimestamp(value.revealedAt)) &&
    (value.pick === null || isRiderId(value.pick)) &&
    (value.bet === null ||
      (isBet(value.bet) && value.bet.riderId === value.pick)) &&
    Array.isArray(value.results) &&
    value.results.length === bmxRoster.length &&
    value.results.every(isResult) &&
    new Set(
      value.results.map((result) => (result as BmxLocalResult).riderId),
    ).size === bmxRoster.length &&
    isRiderId(value.holeshot)
  );
}

function isRiderId(value: unknown): value is number {
  return (
    typeof value === "number" &&
    bmxRoster.some((rider) => rider.id === value)
  );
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
