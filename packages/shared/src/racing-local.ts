import {
  buildRacingSimulationFinal,
  isRacingSimulationUnfinishedError,
  type RacingSimulationFinalEntry,
} from "./racing-simulation.js";
import type {
  RacingSoloConfig,
  RacingSoloErrorCode,
  RacingSoloRaceSnapshot,
  RacingSoloSimulationConfig,
  RacingSoloStartResponse,
  RacingSoloStateResponse,
  RacingSoloTicketSnapshot,
} from "./racing-solo.js";
import {
  calculateRacingOddsNumerator,
  calculateRacingPayoutAmount,
  getRacingExpectedRank,
  getRacingSelectionCount,
  isRacingTicketWinner,
  orderRacingSelections,
} from "./racing-tickets.js";
import type {
  RacingBetHistorySnapshot,
  RacingBetHistoryStatus,
  RacingBetType,
  RacingHorseSnapshot,
  RacingRaceEntrySnapshot,
  RacingSettledRaceEntrySnapshot,
  RacingSettledRaceSnapshot,
} from "./socket-events.js";

// BK Derby on one device, with no account and no server. Points, the daily
// reward and the race history live in the browser. A start checks the slip
// like the server does, draws a random seed only once the tickets are fixed,
// settles with the shared ticket rules, and answers in the HTTP API's shapes,
// so the race screen replays an on-device race exactly like a server one.
//
// The device owns these points: anyone can edit browser storage, so they are
// play money for one player and never move anywhere else.

export const RACING_STABLE_HORSES = [
  { name: "Crimson Circuit", silkColor: "#d83a34" },
  { name: "Azure Relay", silkColor: "#2563eb" },
  { name: "Golden Vector", silkColor: "#d99a21" },
  { name: "Emerald Drift", silkColor: "#16834a" },
  { name: "Ivory Signal", silkColor: "#e5e1d8" },
  { name: "Violet Comet", silkColor: "#7c3aed" },
] as const;

export const RACING_LOCAL_STATE_VERSION = 1;
export const RACING_LOCAL_DAILY_REWARD_AMOUNT = "1000";
export const RACING_LOCAL_PLAYER_NAME = "Player";

// The countdown between pressing start and the gates opening. The race screen
// plays the soundtrack's intro over the standard ten seconds, so its race
// theme lands on the start, and sounds start beeps over the quick three.
export const RACING_LOCAL_COUNTDOWN_MS = {
  standard: 10_000,
  quick: 3_000,
} as const;

export type RacingLocalCountdown = keyof typeof RACING_LOCAL_COUNTDOWN_MS;

const localConfig: RacingSoloConfig = {
  fieldSize: RACING_STABLE_HORSES.length,
  raceDistanceM: 1_200,
  bettingLimits: { minBet: "100", maxBet: "6000" },
  payoutRateBps: 9_000,
  maxTicketsPerRace: 10,
  betTypes: [
    "WIN",
    "PLACE",
    "QUINELLA",
    "EXACTA",
    "QUINELLA_PLACE",
    "TRIO",
    "TRIFECTA",
  ],
  simulation: {
    // A start uses the quick countdown only when asked to, and each race
    // stores the countdown it was started with.
    prestartMs: RACING_LOCAL_COUNTDOWN_MS.standard,
    runDurationMs: 50_000,
    tickIntervalMs: 100,
    roundEndDelayMs: 10_000,
  },
};

// Races kept on the device; older ones drop off the history.
const keptRaceCount = 50;
const defaultRaceListLimit = 8;
const defaultBetListLimit = 20;
const maxListLimit = 50;
const maxSeedDraws = 8;
const maxCommandIdLength = 128;
const maxAmountDigits = 18;
// Korea has no daylight saving, so its date is UTC+9 all year.
const koreaUtcOffsetMs = 9 * 60 * 60 * 1000;
const unfinishedCancelReason = "RACING_SIMULATION_UNFINISHED";
const historyTableId = "solo";

export type RacingLocalRaceRecord = {
  // The start command that made the race, so a retried start returns it.
  commandId: string;
  fingerprint: string;
  race: RacingSoloRaceSnapshot;
};

export type RacingLocalState = {
  version: typeof RACING_LOCAL_STATE_VERSION;
  // Points on this device, as a decimal string so JSON keeps it exact.
  balance: string;
  // Korea-time date (YYYY-MM-DD) of the last daily reward.
  lastDailyRewardDate: string | null;
  nextRaceNo: number;
  // Oldest first.
  races: RacingLocalRaceRecord[];
};

export type RacingLocalDailyReward = {
  amount: string;
  // The Korea-time date the reward is for.
  date: string;
  claimedToday: boolean;
};

export type RacingLocalStartOptions = {
  nowMs: number;
  // A fresh random seed, called only after the tickets are fixed.
  createSeed: () => string;
  // A unique id for the new race.
  createRaceId: () => string;
  // The countdown to the gates opening; standard when left out. It only times
  // the race, so a retried start returns the stored race with its own.
  countdown?: RacingLocalCountdown;
};

export class RacingLocalError extends Error {
  readonly code: RacingSoloErrorCode;

  constructor(code: RacingSoloErrorCode, message: string) {
    super(message);
    this.code = code;
    this.name = "RacingLocalError";
  }
}

type NormalizedTicket = {
  betType: RacingBetType;
  entryNumbers: number[];
  amount: bigint;
};

export function getRacingLocalConfig(): RacingSoloConfig {
  return {
    ...localConfig,
    bettingLimits: { ...localConfig.bettingLimits },
    betTypes: [...localConfig.betTypes],
    simulation: { ...localConfig.simulation },
  };
}

export function getRacingLocalHorses(): RacingHorseSnapshot[] {
  return RACING_STABLE_HORSES.map((horse, index) => ({
    horseId: `stable-${index + 1}`,
    name: horse.name,
    silkColor: horse.silkColor,
    number: index + 1,
  }));
}

export function createRacingLocalState(): RacingLocalState {
  return {
    version: RACING_LOCAL_STATE_VERSION,
    balance: "0",
    lastDailyRewardDate: null,
    nextRaceNo: 1,
    races: [],
  };
}

export function getRacingLocalDate(nowMs: number) {
  return new Date(nowMs + koreaUtcOffsetMs).toISOString().slice(0, 10);
}

export function getRacingLocalDailyReward(
  state: RacingLocalState,
  nowMs: number,
): RacingLocalDailyReward {
  const date = getRacingLocalDate(nowMs);

  return {
    amount: RACING_LOCAL_DAILY_REWARD_AMOUNT,
    date,
    claimedToday: state.lastDailyRewardDate === date,
  };
}

// Pays the reward once per Korea-time day; a second claim changes nothing.
export function claimRacingLocalDailyReward(
  state: RacingLocalState,
  nowMs: number,
): { state: RacingLocalState; claimed: boolean; reward: RacingLocalDailyReward } {
  const reward = getRacingLocalDailyReward(state, nowMs);

  if (reward.claimedToday) {
    return { state, claimed: false, reward };
  }

  return {
    state: {
      ...state,
      balance: (
        BigInt(state.balance) + BigInt(RACING_LOCAL_DAILY_REWARD_AMOUNT)
      ).toString(),
      lastDailyRewardDate: reward.date,
    },
    claimed: true,
    reward: { ...reward, claimedToday: true },
  };
}

export function getRacingLocalStateResponse(
  state: RacingLocalState,
  nowMs: number,
): RacingSoloStateResponse {
  const latestRace = state.races[state.races.length - 1]?.race ?? null;

  return {
    serverNowMs: nowMs,
    config: getRacingLocalConfig(),
    horses: getRacingLocalHorses(),
    viewer: {
      nickname: RACING_LOCAL_PLAYER_NAME,
      role: "USER",
      walletBalance: state.balance,
    },
    nextRaceNo: state.nextRaceNo,
    currentRace:
      latestRace && isRaceOnScreen(latestRace, nowMs)
        ? cloneRace(latestRace)
        : null,
  };
}

// Places the slip, runs the race and settles it in one step. Throws a
// RacingLocalError with the HTTP API's error codes when the slip is refused.
export function startRacingLocalRace(
  state: RacingLocalState,
  request: unknown,
  options: RacingLocalStartOptions,
): { state: RacingLocalState; response: RacingSoloStartResponse } {
  const { commandId, tickets, fingerprint } = normalizeStartRequest(request);
  const existing = state.races.find((record) => record.commandId === commandId);

  if (existing) {
    if (existing.fingerprint !== fingerprint) {
      throw new RacingLocalError(
        "IDEMPOTENCY_CONFLICT",
        `Command ${commandId} was reused with different tickets.`,
      );
    }

    return {
      state,
      response: {
        serverNowMs: options.nowMs,
        walletBalance: state.balance,
        nextRaceNo: state.nextRaceNo,
        replayed: true,
        race: cloneRace(existing.race),
      },
    };
  }

  const balance = BigInt(state.balance);
  const totalStake = tickets.reduce(
    (total, ticket) => total + ticket.amount,
    BigInt(0),
  );

  if (totalStake > balance) {
    throw new RacingLocalError(
      "INSUFFICIENT_BALANCE",
      `The tickets total ${totalStake.toString()} points, more than the wallet holds.`,
    );
  }

  const minBet = BigInt(localConfig.bettingLimits.minBet);
  const maxBet = BigInt(localConfig.bettingLimits.maxBet);

  for (const ticket of tickets) {
    if (ticket.amount < minBet) {
      throw new RacingLocalError(
        "BET_TOO_LOW",
        `Bet amount must be at least ${minBet.toString()}.`,
      );
    }

    if (ticket.amount > maxBet) {
      throw new RacingLocalError(
        "BET_TOO_HIGH",
        `Bet amount must not exceed ${maxBet.toString()}.`,
      );
    }
  }

  const raceId = options.createRaceId();
  const raceNo = state.nextRaceNo;
  const lockedAt = new Date(options.nowMs).toISOString();
  const entries: RacingRaceEntrySnapshot[] = getRacingLocalHorses().map(
    (horse) => ({
      ...horse,
      raceEntryId: `${raceId}-entry-${horse.number}`,
      gateNo: horse.number,
      lane: horse.number,
      finalRank: null,
      finishedAtMs: null,
    }),
  );
  const draw = drawRaceResult(entries, options.createSeed);
  const simulation: RacingSoloSimulationConfig = {
    ...localConfig.simulation,
    prestartMs: getCountdownMs(options.countdown),
  };
  const race = draw
    ? buildSettledRace({
        raceId,
        raceNo,
        lockedAt,
        simulation,
        entries,
        tickets,
        draw,
      })
    : buildCancelledRace({
        raceId,
        raceNo,
        lockedAt,
        simulation,
        entries,
        tickets,
      });
  const totalPayout = draw
    ? race.tickets.reduce(
        (total, ticket) => total + BigInt(ticket.payoutAmount),
        BigInt(0),
      )
    : totalStake;
  const nextState: RacingLocalState = {
    ...state,
    balance: (balance - totalStake + totalPayout).toString(),
    nextRaceNo: raceNo + 1,
    races: [...state.races, { commandId, fingerprint, race }].slice(
      -keptRaceCount,
    ),
  };

  return {
    state: nextState,
    response: {
      serverNowMs: options.nowMs,
      walletBalance: nextState.balance,
      nextRaceNo: nextState.nextRaceNo,
      replayed: false,
      race: cloneRace(race),
    },
  };
}

// Settled races whose last horse has crossed the line, newest first.
export function listRacingLocalRaces(
  state: RacingLocalState,
  nowMs: number,
  limit = defaultRaceListLimit,
): RacingSettledRaceSnapshot[] {
  const races: RacingSettledRaceSnapshot[] = [];

  for (let index = state.races.length - 1; index >= 0; index -= 1) {
    const race = state.races[index]?.race;
    const finishedAtMs = race?.finishedAt ? Date.parse(race.finishedAt) : NaN;

    if (!race || race.status !== "SETTLED" || !(finishedAtMs <= nowMs)) {
      continue;
    }

    races.push(toSettledRaceSnapshot(race));

    if (races.length >= clampLimit(limit, defaultRaceListLimit)) {
      break;
    }
  }

  return races;
}

// Every ticket on the device, newest first. Tickets of a race still on screen
// are already settled: the race screen holds their result until the finish.
export function listRacingLocalBets(
  state: RacingLocalState,
  limit = defaultBetListLimit,
): RacingBetHistorySnapshot[] {
  const bets: RacingBetHistorySnapshot[] = [];
  const maxBets = clampLimit(limit, defaultBetListLimit);

  for (let index = state.races.length - 1; index >= 0; index -= 1) {
    const race = state.races[index]?.race;

    if (!race) {
      continue;
    }

    for (let ticketIndex = race.tickets.length - 1; ticketIndex >= 0; ticketIndex -= 1) {
      const ticket = race.tickets[ticketIndex];

      if (!ticket) {
        continue;
      }

      bets.push({
        betId: ticket.betId,
        raceId: race.raceId,
        raceNo: race.raceNo,
        tableId: historyTableId,
        betType: ticket.betType,
        amount: ticket.amount,
        status: ticket.status,
        payoutAmount: ticket.payoutAmount,
        createdAt: ticket.createdAt,
        settledAt: ticket.settledAt,
        selections: ticket.selections.map((selection) => ({ ...selection })),
      });

      if (bets.length >= maxBets) {
        return bets;
      }
    }
  }

  return bets;
}

// Reads a stored state back. Returns null when the value is not a state this
// version wrote; a damaged race record is dropped rather than the points.
export function parseRacingLocalState(value: unknown): RacingLocalState | null {
  if (
    !isRecord(value) ||
    value.version !== RACING_LOCAL_STATE_VERSION ||
    typeof value.balance !== "string" ||
    !/^\d{1,30}$/.test(value.balance) ||
    !(
      value.lastDailyRewardDate === null ||
      (typeof value.lastDailyRewardDate === "string" &&
        /^\d{4}-\d{2}-\d{2}$/.test(value.lastDailyRewardDate))
    ) ||
    !isPositiveInteger(value.nextRaceNo) ||
    !Array.isArray(value.races)
  ) {
    return null;
  }

  const races = value.races.filter(isRaceRecord).slice(-keptRaceCount);
  const lastRaceNo = races.reduce(
    (highest, record) => Math.max(highest, record.race.raceNo),
    0,
  );

  return {
    version: RACING_LOCAL_STATE_VERSION,
    balance: BigInt(value.balance).toString(),
    lastDailyRewardDate: value.lastDailyRewardDate,
    nextRaceNo: Math.max(value.nextRaceNo, lastRaceNo + 1),
    races,
  };
}

function normalizeStartRequest(request: unknown) {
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

  const { tickets } = request;

  if (
    !Array.isArray(tickets) ||
    tickets.length === 0 ||
    tickets.length > localConfig.maxTicketsPerRace
  ) {
    throw invalidRequest(
      `A race needs 1 to ${localConfig.maxTicketsPerRace} tickets.`,
    );
  }

  const normalizedTickets = tickets.map(normalizeTicket);

  return {
    commandId,
    tickets: normalizedTickets,
    fingerprint: JSON.stringify(
      normalizedTickets.map((ticket) => [
        ticket.betType,
        ticket.entryNumbers,
        ticket.amount.toString(),
      ]),
    ),
  };
}

function normalizeTicket(ticket: unknown, index: number): NormalizedTicket {
  if (!isRecord(ticket)) {
    throw invalidRequest(`tickets[${index}] must be an object.`);
  }

  const betType = localConfig.betTypes.find(
    (candidate) => candidate === ticket.betType,
  );

  if (!betType) {
    throw invalidRequest(
      `Unsupported racing bet type ${String(ticket.betType)}.`,
    );
  }

  const requiredCount = getRacingSelectionCount(betType);
  const entryNumbers: unknown[] = Array.isArray(ticket.entryNumbers)
    ? ticket.entryNumbers
    : [];

  if (
    entryNumbers.length !== requiredCount ||
    !entryNumbers.every(
      (entryNumber): entryNumber is number =>
        typeof entryNumber === "number" &&
        Number.isInteger(entryNumber) &&
        entryNumber >= 1 &&
        entryNumber <= localConfig.fieldSize,
    ) ||
    new Set(entryNumbers).size !== entryNumbers.length
  ) {
    throw invalidRequest(
      `${betType} needs ${requiredCount} different horse numbers between 1 and ${localConfig.fieldSize}.`,
    );
  }

  if (
    typeof ticket.amount !== "string" ||
    !new RegExp(`^\\d{1,${maxAmountDigits}}$`).test(ticket.amount) ||
    BigInt(ticket.amount) <= BigInt(0)
  ) {
    throw invalidRequest("Ticket amount must be a positive integer.");
  }

  return {
    betType,
    entryNumbers: orderRacingSelections(
      betType,
      entryNumbers as number[],
      (entryNumber) => entryNumber,
    ),
    amount: BigInt(ticket.amount),
  };
}

function drawRaceResult(
  entries: RacingRaceEntrySnapshot[],
  createSeed: () => string,
): { seed: string; final: RacingSimulationFinalEntry[] } | null {
  // Every horse has the same base stats and its pace comes only from the seed,
  // so redrawing a seed that left a horse short of the line keeps every
  // horse's chances equal.
  for (let draw = 1; draw <= maxSeedDraws; draw += 1) {
    const seed = createSeed();

    try {
      return {
        seed,
        final: buildRacingSimulationFinal({
          seed,
          distanceM: localConfig.raceDistanceM,
          runDurationMs: localConfig.simulation.runDurationMs,
          tickIntervalMs: localConfig.simulation.tickIntervalMs,
          entries: entries.map((entry) => ({
            raceEntryId: entry.raceEntryId,
            number: entry.number,
          })),
        }),
      };
    } catch (error) {
      if (!isRacingSimulationUnfinishedError(error)) {
        throw error;
      }
    }
  }

  return null;
}

function getCountdownMs(countdown: RacingLocalCountdown | undefined) {
  return countdown === "quick"
    ? RACING_LOCAL_COUNTDOWN_MS.quick
    : RACING_LOCAL_COUNTDOWN_MS.standard;
}

function buildSettledRace(input: {
  raceId: string;
  raceNo: number;
  lockedAt: string;
  simulation: RacingSoloSimulationConfig;
  entries: RacingRaceEntrySnapshot[];
  tickets: NormalizedTicket[];
  draw: { seed: string; final: RacingSimulationFinalEntry[] };
}): RacingSoloRaceSnapshot {
  const { simulation } = input;
  const lockedAtMs = Date.parse(input.lockedAt);
  const startedAtMs = lockedAtMs + simulation.prestartMs;
  const finalByEntryId = new Map(
    input.draw.final.map((entry) => [entry.raceEntryId, entry]),
  );
  const entries = input.entries.map((entry) => {
    const final = finalByEntryId.get(entry.raceEntryId);

    return {
      ...entry,
      finalRank: final?.finalRank ?? null,
      finishedAtMs: final?.finishedAtMs ?? null,
    };
  });
  const rankByNumber = new Map(
    entries.map((entry) => [entry.number, entry.finalRank]),
  );
  const lastFinishMs = Math.max(
    ...input.draw.final.map((entry) => entry.finishedAtMs),
  );

  return {
    raceId: input.raceId,
    raceNo: input.raceNo,
    status: "SETTLED",
    seed: input.draw.seed,
    distanceM: localConfig.raceDistanceM,
    simulation: { ...simulation },
    bettingClosesAt: input.lockedAt,
    startedAt: new Date(startedAtMs).toISOString(),
    finishedAt: new Date(startedAtMs + Math.ceil(lastFinishMs)).toISOString(),
    settledAt: input.lockedAt,
    cancelledAt: null,
    cancelReason: null,
    resultOrder: input.draw.final
      .slice()
      .sort((left, right) => left.finalRank - right.finalRank)
      .map((entry) => entry.raceEntryId),
    entries,
    tickets: input.tickets.map((ticket, index) => {
      const oddsNumerator = calculateRacingOddsNumerator(
        ticket.betType,
        localConfig.fieldSize,
        localConfig.payoutRateBps,
      );
      const isWinner = isRacingTicketWinner(
        ticket.betType,
        ticket.entryNumbers.map((entryNumber, selectionIndex) => ({
          rank: rankByNumber.get(entryNumber),
          expectedRank: getRacingExpectedRank(ticket.betType, selectionIndex),
        })),
        localConfig.fieldSize,
      );

      return buildTicket({
        raceId: input.raceId,
        index,
        ticket,
        entries,
        status: isWinner ? "WON" : "LOST",
        payoutAmount: isWinner
          ? calculateRacingPayoutAmount(ticket.amount, oddsNumerator)
          : BigInt(0),
        createdAt: input.lockedAt,
      });
    }),
  };
}

// No seed let every horse finish: the race is called off and every ticket is
// refunded in full, as the server does.
function buildCancelledRace(input: {
  raceId: string;
  raceNo: number;
  lockedAt: string;
  simulation: RacingSoloSimulationConfig;
  entries: RacingRaceEntrySnapshot[];
  tickets: NormalizedTicket[];
}): RacingSoloRaceSnapshot {
  return {
    raceId: input.raceId,
    raceNo: input.raceNo,
    status: "CANCELLED",
    seed: null,
    distanceM: localConfig.raceDistanceM,
    simulation: { ...input.simulation },
    bettingClosesAt: input.lockedAt,
    startedAt: null,
    finishedAt: null,
    settledAt: null,
    cancelledAt: input.lockedAt,
    cancelReason: unfinishedCancelReason,
    resultOrder: [],
    entries: input.entries,
    tickets: input.tickets.map((ticket, index) =>
      buildTicket({
        raceId: input.raceId,
        index,
        ticket,
        entries: input.entries,
        status: "CANCELLED",
        payoutAmount: ticket.amount,
        createdAt: input.lockedAt,
      }),
    ),
  };
}

function buildTicket(input: {
  raceId: string;
  index: number;
  ticket: NormalizedTicket;
  entries: RacingRaceEntrySnapshot[];
  status: RacingBetHistoryStatus;
  payoutAmount: bigint;
  createdAt: string;
}): RacingSoloTicketSnapshot {
  const entryByNumber = new Map(
    input.entries.map((entry) => [entry.number, entry]),
  );

  return {
    betId: `${input.raceId}-ticket-${input.index + 1}`,
    betType: input.ticket.betType,
    amount: input.ticket.amount.toString(),
    status: input.status,
    payoutAmount: input.payoutAmount.toString(),
    createdAt: input.createdAt,
    settledAt: input.createdAt,
    selections: input.ticket.entryNumbers.map((entryNumber) => {
      const entry = entryByNumber.get(entryNumber);

      return {
        raceEntryId: entry?.raceEntryId ?? `${input.raceId}-entry-${entryNumber}`,
        entryNo: entryNumber,
        displayName: entry?.name ?? `#${entryNumber}`,
      };
    }),
  };
}

function toSettledRaceSnapshot(
  race: RacingSoloRaceSnapshot,
): RacingSettledRaceSnapshot {
  return {
    raceId: race.raceId,
    raceNo: race.raceNo,
    status: "SETTLED",
    phase: "SETTLED",
    scheduledStartAt: race.startedAt,
    bettingOpensAt: race.bettingClosesAt,
    bettingClosesAt: race.bettingClosesAt,
    startedAt: race.startedAt,
    finishedAt: race.finishedAt,
    settledAt: race.settledAt,
    resultOrder: [...race.resultOrder],
    entries: race.entries.map(
      (entry): RacingSettledRaceEntrySnapshot => ({
        ...entry,
        finalRank: entry.finalRank ?? race.entries.length,
        finishedAtMs: entry.finishedAtMs ?? 0,
      }),
    ),
  };
}

function isRaceOnScreen(race: RacingSoloRaceSnapshot, nowMs: number) {
  const finishedAtMs = race.finishedAt ? Date.parse(race.finishedAt) : NaN;

  return (
    race.status === "SETTLED" &&
    Number.isFinite(finishedAtMs) &&
    nowMs < finishedAtMs + race.simulation.roundEndDelayMs
  );
}

function cloneRace(race: RacingSoloRaceSnapshot): RacingSoloRaceSnapshot {
  return {
    ...race,
    simulation: { ...race.simulation },
    resultOrder: [...race.resultOrder],
    entries: race.entries.map((entry) => ({ ...entry })),
    tickets: race.tickets.map((ticket) => ({
      ...ticket,
      selections: ticket.selections.map((selection) => ({ ...selection })),
    })),
  };
}

function clampLimit(limit: number, fallback: number) {
  return Number.isInteger(limit) && limit > 0
    ? Math.min(limit, maxListLimit)
    : fallback;
}

function invalidRequest(message: string) {
  return new RacingLocalError("INVALID_REQUEST", message);
}

function isRaceRecord(value: unknown): value is RacingLocalRaceRecord {
  return (
    isRecord(value) &&
    typeof value.commandId === "string" &&
    typeof value.fingerprint === "string" &&
    isRaceSnapshot(value.race)
  );
}

function isRaceSnapshot(value: unknown): value is RacingSoloRaceSnapshot {
  if (!isRecord(value) || !isRecord(value.simulation)) {
    return false;
  }

  const { simulation } = value;

  return (
    typeof value.raceId === "string" &&
    isPositiveInteger(value.raceNo) &&
    (value.status === "SETTLED" || value.status === "CANCELLED") &&
    isNullableString(value.seed) &&
    isPositiveNumber(value.distanceM) &&
    isPositiveNumber(simulation.prestartMs) &&
    isPositiveNumber(simulation.runDurationMs) &&
    isPositiveNumber(simulation.tickIntervalMs) &&
    isPositiveNumber(simulation.roundEndDelayMs) &&
    isNullableString(value.bettingClosesAt) &&
    isNullableString(value.startedAt) &&
    isNullableString(value.finishedAt) &&
    isNullableString(value.settledAt) &&
    isNullableString(value.cancelledAt) &&
    isNullableString(value.cancelReason) &&
    Array.isArray(value.resultOrder) &&
    value.resultOrder.every((id) => typeof id === "string") &&
    Array.isArray(value.entries) &&
    value.entries.every(isEntrySnapshot) &&
    Array.isArray(value.tickets) &&
    value.tickets.every(isTicketSnapshot)
  );
}

function isEntrySnapshot(value: unknown) {
  return (
    isRecord(value) &&
    typeof value.raceEntryId === "string" &&
    typeof value.horseId === "string" &&
    typeof value.name === "string" &&
    typeof value.silkColor === "string" &&
    isPositiveInteger(value.number) &&
    isPositiveInteger(value.gateNo) &&
    isPositiveInteger(value.lane) &&
    (value.finalRank === null || isPositiveInteger(value.finalRank)) &&
    (value.finishedAtMs === null ||
      (typeof value.finishedAtMs === "number" &&
        Number.isFinite(value.finishedAtMs)))
  );
}

function isTicketSnapshot(value: unknown) {
  return (
    isRecord(value) &&
    typeof value.betId === "string" &&
    localConfig.betTypes.some((betType) => betType === value.betType) &&
    isPointString(value.amount) &&
    (value.status === "PLACED" ||
      value.status === "WON" ||
      value.status === "LOST" ||
      value.status === "CANCELLED") &&
    isPointString(value.payoutAmount) &&
    typeof value.createdAt === "string" &&
    isNullableString(value.settledAt) &&
    Array.isArray(value.selections) &&
    value.selections.every(
      (selection) =>
        isRecord(selection) &&
        typeof selection.raceEntryId === "string" &&
        isPositiveInteger(selection.entryNo) &&
        typeof selection.displayName === "string",
    )
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isNullableString(value: unknown) {
  return value === null || typeof value === "string";
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

function isPositiveNumber(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function isPointString(value: unknown) {
  return typeof value === "string" && /^\d{1,30}$/.test(value);
}
