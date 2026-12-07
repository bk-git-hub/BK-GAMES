import {
  RACING_CARD_FIELD_SIZE,
  buildRacingCard,
  buildRacingCardOddsBoard,
  getRacingCardOddsNumerator,
  type RacingCard,
  type RacingCardCondition,
  type RacingCardOddsBoard,
  type RacingCardPace,
} from "./racing-card.js";
import {
  RACING_CARD_RACE_MODEL,
  drawRacingCardRaceResult,
} from "./racing-card-simulation.js";
import type { RacingSimulationFinalEntry } from "./racing-simulation.js";
import type {
  RacingSoloConfig,
  RacingSoloErrorCode,
  RacingSoloRaceSnapshot,
  RacingSoloStartRequest,
  RacingSoloStartResponse,
  RacingSoloStateResponse,
  RacingSoloTicketSnapshot,
} from "./racing-solo.js";
import {
  isRacingRunningStyle,
  type RacingRunningStyle,
} from "./racing-stable.js";
import {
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
// reward and the race history live in the browser. Each race runs from a race
// card: six of the stable's forty horses, with odds from their stats (see
// racing-card.ts). A start checks the slip like the server does, sells every
// ticket at the card's odds, draws a random seed only once the tickets are
// fixed, settles with the shared ticket rules, and answers in the HTTP API's
// shapes plus the card, so the race screen replays the race exactly.
//
// The device owns these points: anyone can edit browser storage, so they are
// play money for one player and never move anywhere else.

export const RACING_LOCAL_STATE_VERSION = 1;
export const RACING_LOCAL_DAILY_REWARD_AMOUNT = "1000";
export const RACING_LOCAL_PLAYER_NAME = "Player";

const localConfig: RacingSoloConfig = {
  fieldSize: RACING_CARD_FIELD_SIZE,
  // The standard distance; each card sets its own.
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
    // The race screen counts these ten seconds down and plays the
    // soundtrack's intro over them, so its race theme lands on the start.
    prestartMs: 10_000,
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
const maxCommandIdLength = 128;
const maxAmountDigits = 18;
// Korea has no daylight saving, so its date is UTC+9 all year.
const koreaUtcOffsetMs = 9 * 60 * 60 * 1000;
const historyTableId = "solo";

export type RacingLocalTicketSnapshot = RacingSoloTicketSnapshot & {
  // The odds the ticket was sold at, over RACING_ODDS_DENOMINATOR. Missing on
  // tickets from before race cards, which paid fixed odds.
  oddsNumerator?: number;
};

export type RacingLocalRaceCardEntry = {
  number: number;
  style: RacingRunningStyle;
  condition: RacingCardCondition;
  // The win odds on the card, over RACING_ODDS_DENOMINATOR.
  winOddsNumerator: number;
};

// What a race ran from, enough to replay it and to show its card.
export type RacingLocalRaceCardSnapshot = {
  model: typeof RACING_CARD_RACE_MODEL;
  pace: RacingCardPace;
  // In number order.
  entries: RacingLocalRaceCardEntry[];
};

export type RacingLocalRaceSnapshot = Omit<
  RacingSoloRaceSnapshot,
  "tickets"
> & {
  tickets: RacingLocalTicketSnapshot[];
  // Missing on races from before race cards; those replay with the original
  // simulation.
  card?: RacingLocalRaceCardSnapshot;
};

export type RacingLocalRaceRecord = {
  // The start command that made the race, so a retried start returns it.
  commandId: string;
  fingerprint: string;
  race: RacingLocalRaceSnapshot;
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
};

export type RacingLocalStartRequest = RacingSoloStartRequest & {
  // The race whose card the tickets were picked from.
  raceNo: number;
};

export type RacingLocalStateResponse = Omit<
  RacingSoloStateResponse,
  "currentRace"
> & {
  // The next race's card; `horses` is its lineup.
  card: RacingCard;
  currentRace: RacingLocalRaceSnapshot | null;
};

export type RacingLocalStartResponse = Omit<RacingSoloStartResponse, "race"> & {
  race: RacingLocalRaceSnapshot;
};

export type RacingLocalBetHistorySnapshot = RacingBetHistorySnapshot & {
  // Missing on tickets from before race cards.
  oddsNumerator?: number;
};

// RACE_CARD_CHANGED: the slip was picked from a card another race has since
// used; the player needs to look at the new card.
export type RacingLocalErrorCode = RacingSoloErrorCode | "RACE_CARD_CHANGED";

export class RacingLocalError extends Error {
  readonly code: RacingLocalErrorCode;

  constructor(code: RacingLocalErrorCode, message: string) {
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

type CardTicket = NormalizedTicket & { oddsNumerator: number };

export function getRacingLocalConfig(): RacingSoloConfig {
  return {
    ...localConfig,
    bettingLimits: { ...localConfig.bettingLimits },
    betTypes: [...localConfig.betTypes],
    simulation: { ...localConfig.simulation },
  };
}

export function getRacingLocalCard(raceNo: number): RacingCard {
  return buildRacingCard(raceNo);
}

export function getRacingLocalHorses(card: RacingCard): RacingHorseSnapshot[] {
  return card.entries.map((entry) => ({
    horseId: entry.horseId,
    name: entry.name,
    silkColor: entry.silkColor,
    number: entry.number,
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
): RacingLocalStateResponse {
  const latestRace = state.races[state.races.length - 1]?.race ?? null;
  const card = getRacingLocalCard(state.nextRaceNo);

  return {
    serverNowMs: nowMs,
    config: getRacingLocalConfig(),
    horses: getRacingLocalHorses(card),
    card,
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
// RacingLocalError with the HTTP API's error codes, or RACE_CARD_CHANGED,
// when the slip is refused.
export function startRacingLocalRace(
  state: RacingLocalState,
  request: unknown,
  options: RacingLocalStartOptions,
): { state: RacingLocalState; response: RacingLocalStartResponse } {
  const { commandId, raceNo, tickets, fingerprint } =
    normalizeStartRequest(request);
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

  if (raceNo !== state.nextRaceNo) {
    throw new RacingLocalError(
      "RACE_CARD_CHANGED",
      `The tickets were picked for race ${raceNo}; the next race is ${state.nextRaceNo}.`,
    );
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

  // Every ticket is sold at the card's odds before the seed exists.
  const card = getRacingLocalCard(raceNo);
  const oddsBoard = buildRacingCardOddsBoard(card, localConfig.payoutRateBps);
  const cardTickets: CardTicket[] = tickets.map((ticket) => ({
    ...ticket,
    oddsNumerator: requireOdds(oddsBoard, ticket.betType, ticket.entryNumbers),
  }));
  const raceId = options.createRaceId();
  const lockedAt = new Date(options.nowMs).toISOString();
  const entries: RacingRaceEntrySnapshot[] = getRacingLocalHorses(card).map(
    (horse) => ({
      ...horse,
      raceEntryId: `${raceId}-entry-${horse.number}`,
      gateNo: horse.number,
      lane: horse.number,
      finalRank: null,
      finishedAtMs: null,
    }),
  );
  const seed = options.createSeed();
  const final = drawRacingCardRaceResult({
    seed,
    distanceM: card.distanceM,
    entries: entries.map((entry, index) => ({
      raceEntryId: entry.raceEntryId,
      number: entry.number,
      strength: card.entries[index]?.winProbability ?? 0,
    })),
  });
  const race = buildSettledRace({
    raceId,
    raceNo,
    lockedAt,
    card,
    oddsBoard,
    entries,
    tickets: cardTickets,
    draw: { seed, final },
  });
  const totalPayout = race.tickets.reduce(
    (total, ticket) => total + BigInt(ticket.payoutAmount),
    BigInt(0),
  );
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
): RacingLocalBetHistorySnapshot[] {
  const bets: RacingLocalBetHistorySnapshot[] = [];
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
        ...(ticket.oddsNumerator === undefined
          ? {}
          : { oddsNumerator: ticket.oddsNumerator }),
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

  const { raceNo } = request;

  if (!isPositiveInteger(raceNo)) {
    throw invalidRequest("raceNo must be the race number of the card.");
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
    raceNo,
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

function buildSettledRace(input: {
  raceId: string;
  raceNo: number;
  lockedAt: string;
  card: RacingCard;
  oddsBoard: RacingCardOddsBoard;
  entries: RacingRaceEntrySnapshot[];
  tickets: CardTicket[];
  draw: { seed: string; final: RacingSimulationFinalEntry[] };
}): RacingLocalRaceSnapshot {
  const { simulation } = localConfig;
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
    distanceM: input.card.distanceM,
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
    card: {
      model: RACING_CARD_RACE_MODEL,
      pace: input.card.pace,
      entries: input.card.entries.map((entry) => ({
        number: entry.number,
        style: entry.style,
        condition: entry.condition,
        winOddsNumerator: requireOdds(input.oddsBoard, "WIN", [entry.number]),
      })),
    },
    tickets: input.tickets.map((ticket, index) => {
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
          ? calculateRacingPayoutAmount(ticket.amount, ticket.oddsNumerator)
          : BigInt(0),
        createdAt: input.lockedAt,
      });
    }),
  };
}

function buildTicket(input: {
  raceId: string;
  index: number;
  ticket: CardTicket;
  entries: RacingRaceEntrySnapshot[];
  status: RacingBetHistoryStatus;
  payoutAmount: bigint;
  createdAt: string;
}): RacingLocalTicketSnapshot {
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
    oddsNumerator: input.ticket.oddsNumerator,
  };
}

function toSettledRaceSnapshot(
  race: RacingLocalRaceSnapshot,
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

function isRaceOnScreen(race: RacingLocalRaceSnapshot, nowMs: number) {
  const finishedAtMs = race.finishedAt ? Date.parse(race.finishedAt) : NaN;

  return (
    race.status === "SETTLED" &&
    Number.isFinite(finishedAtMs) &&
    nowMs < finishedAtMs + race.simulation.roundEndDelayMs
  );
}

function cloneRace(race: RacingLocalRaceSnapshot): RacingLocalRaceSnapshot {
  return {
    ...race,
    simulation: { ...race.simulation },
    resultOrder: [...race.resultOrder],
    entries: race.entries.map((entry) => ({ ...entry })),
    tickets: race.tickets.map((ticket) => ({
      ...ticket,
      selections: ticket.selections.map((selection) => ({ ...selection })),
    })),
    ...(race.card
      ? {
          card: {
            ...race.card,
            entries: race.card.entries.map((entry) => ({ ...entry })),
          },
        }
      : {}),
  };
}

// Every valid selection has odds on the card.
function requireOdds(
  board: RacingCardOddsBoard,
  betType: RacingBetType,
  entryNumbers: number[],
) {
  const oddsNumerator = getRacingCardOddsNumerator(
    board,
    betType,
    entryNumbers,
  );

  if (oddsNumerator === null) {
    throw invalidRequest(
      `The card has no ${betType} odds for ${entryNumbers.join("-")}.`,
    );
  }

  return oddsNumerator;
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

function isRaceSnapshot(value: unknown): value is RacingLocalRaceSnapshot {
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
    value.tickets.every(isTicketSnapshot) &&
    (value.card === undefined || isCardSnapshot(value.card, value.entries))
  );
}

function isCardSnapshot(value: unknown, raceEntries: unknown[]) {
  return (
    isRecord(value) &&
    value.model === RACING_CARD_RACE_MODEL &&
    (value.pace === "SLOW" || value.pace === "EVEN" || value.pace === "FAST") &&
    Array.isArray(value.entries) &&
    value.entries.length === raceEntries.length &&
    value.entries.every(
      (entry, index) =>
        isRecord(entry) &&
        entry.number === index + 1 &&
        isRacingRunningStyle(entry.style) &&
        typeof entry.condition === "number" &&
        Number.isInteger(entry.condition) &&
        entry.condition >= -2 &&
        entry.condition <= 2 &&
        isPositiveInteger(entry.winOddsNumerator),
    )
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
    (value.oddsNumerator === undefined ||
      isPositiveInteger(value.oddsNumerator)) &&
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
