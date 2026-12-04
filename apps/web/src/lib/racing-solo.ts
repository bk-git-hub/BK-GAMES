import "server-only";

import { headers } from "next/headers";
import { unstable_rethrow } from "next/navigation";
import { NextResponse } from "next/server";
import {
  MAIN_RACING_HORSES,
  RacingBettingError,
  SoloRacingError,
  WalletMutationError,
  ensureUserGameAccount,
  getSoloRacingConfig,
  getSoloRacingState,
  listActiveRacingHorses,
  listSoloRacingBets,
  listSoloRacingRaces,
  startSoloRacingRace,
  type RacingBetHistoryResult,
  type RacingHistoryRaceResult,
  type SoloRacingBetDetail,
  type SoloRacingConfig,
  type SoloRacingRaceDetail,
  type SoloRacingTicketInput,
} from "@bk-games/db";
import type {
  RacingBetHistorySnapshot,
  RacingBetHistoryStatus,
  RacingBetType,
  RacingHorseSnapshot,
  RacingSettledRaceSnapshot,
  RacingTablePhase,
} from "@bk-games/shared/src/socket-events";
import type {
  RacingSoloBetsResponse,
  RacingSoloConfig,
  RacingSoloErrorCode,
  RacingSoloRaceSnapshot,
  RacingSoloRacesResponse,
  RacingSoloStartResponse,
  RacingSoloStateResponse,
  RacingSoloTicketSnapshot,
  RacingSoloViewer,
} from "@bk-games/shared/src/racing-solo";

import { auth } from "@/lib/auth";

// Server side of single-player BK Derby, shared by the /api/racing/solo
// routes and the page. Responses never carry auth user IDs.

export type RacingSoloSession = {
  user: {
    id: string;
    name: string;
    email: string;
  };
};

const defaultRaceHistoryLimit = 8;
const defaultBetHistoryLimit = 20;
const maxHistoryLimit = 50;
// Ticket requests beyond this are rejected before reaching the database; the
// database layer applies the real per-race limit.
const maxTicketRequestLength = 50;
const maxAmountDigits = 18;

export class RacingSoloRouteError extends Error {
  readonly status: number;
  readonly code: RacingSoloErrorCode;

  constructor(status: number, code: RacingSoloErrorCode, message: string) {
    super(message);
    this.status = status;
    this.code = code;
    this.name = "RacingSoloRouteError";
  }
}

export async function getRacingSoloSession(): Promise<RacingSoloSession | null> {
  return auth.api.getSession({
    headers: await headers(),
  });
}

export async function requireRacingSoloSession() {
  const session = await getRacingSoloSession();

  if (!session) {
    throw new RacingSoloRouteError(401, "UNAUTHORIZED", "Login is required.");
  }

  return session;
}

export async function loadRacingSoloState(
  session: RacingSoloSession | null,
): Promise<RacingSoloStateResponse> {
  const config = getSoloRacingConfig();
  const [horses, player] = await Promise.all([
    loadLineupHorses(config.fieldSize),
    session ? loadRacingSoloPlayer(session) : null,
  ]);

  return {
    serverNowMs: Date.now(),
    config: toConfigSnapshot(config),
    horses,
    viewer: player?.viewer ?? null,
    nextRaceNo: player?.state.nextRaceNo ?? 1,
    currentRace: player?.state.currentRace
      ? toRaceSnapshot(player.state.currentRace)
      : null,
  };
}

export async function startRacingSoloRace(
  session: RacingSoloSession,
  body: unknown,
): Promise<RacingSoloStartResponse> {
  const request = parseStartRequest(body);
  const result = await startSoloRacingRace({
    userId: session.user.id,
    commandId: request.commandId,
    tickets: request.tickets,
  });

  return {
    serverNowMs: Date.now(),
    walletBalance: result.walletBalance.toString(),
    nextRaceNo: result.race.race.raceNo + 1,
    replayed: result.replayed,
    race: toRaceSnapshot(result.race),
  };
}

export async function listRacingSoloRaces(
  session: RacingSoloSession,
  limitParam: string | null,
): Promise<RacingSoloRacesResponse> {
  const races = await listSoloRacingRaces({
    userId: session.user.id,
    limit: parseLimit(limitParam, defaultRaceHistoryLimit),
  });

  return {
    races: races.map(toSettledRaceSnapshot),
  };
}

export async function listRacingSoloBets(
  session: RacingSoloSession,
  limitParam: string | null,
): Promise<RacingSoloBetsResponse> {
  const bets = await listSoloRacingBets({
    userId: session.user.id,
    limit: parseLimit(limitParam, defaultBetHistoryLimit),
  });

  return {
    bets: bets.map(toBetHistorySnapshot),
  };
}

export function racingSoloJson<T>(body: T, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

// Called from route catch blocks. Next.js control flow, such as the request
// data that rejects when a build prerenders a handler, is rethrown untouched.
export function racingSoloErrorResponse(error: unknown) {
  unstable_rethrow(error);

  const { status, code, message } = describeRacingSoloError(error);

  if (status >= 500) {
    console.error("BK Derby request failed.", error);
  }

  return racingSoloJson({ error: { code, message } }, status);
}

// Starting a race spends points, so only accept JSON bodies: a cross-site
// form cannot send this content type without a CORS preflight.
export async function readRacingSoloJson(request: Request) {
  const contentType = request.headers.get("content-type") ?? "";

  if (!/^application\/json(\s*;|$)/i.test(contentType)) {
    throw new RacingSoloRouteError(
      415,
      "INVALID_REQUEST",
      "Content-Type must be application/json.",
    );
  }

  try {
    return (await request.json()) as unknown;
  } catch {
    throw new RacingSoloRouteError(
      400,
      "INVALID_REQUEST",
      "Request body must be valid JSON.",
    );
  }
}

// Database errors can name races, tables and users, so only the request
// validation messages pass through; everything else gets a fixed message.
const publicErrorMessages: Record<RacingSoloErrorCode, string> = {
  UNAUTHORIZED: "Sign in to place racing tickets.",
  INVALID_REQUEST: "The racing request is not valid.",
  TABLE_NOT_OPEN: "Racing is not open right now.",
  BET_TOO_LOW: "A ticket is below the minimum bet.",
  BET_TOO_HIGH: "A ticket is above the maximum bet.",
  INSUFFICIENT_BALANCE: "The tickets cost more points than the wallet holds.",
  WALLET_NOT_FOUND: "No wallet was found for this player.",
  WALLET_NOT_ACTIVE: "This wallet cannot be used right now.",
  IDEMPOTENCY_CONFLICT:
    "This start request was already used with different tickets.",
  RACING_UNAVAILABLE: "Racing is unavailable right now.",
  UNKNOWN_ERROR: "Unexpected BK Derby error.",
};

function describeRacingSoloError(error: unknown): {
  status: number;
  code: RacingSoloErrorCode;
  message: string;
} {
  if (error instanceof RacingSoloRouteError) {
    return error;
  }

  if (error instanceof SoloRacingError) {
    switch (error.code) {
      case "INVALID_REQUEST":
        // Ticket validation, which names only bet types and horse numbers.
        return { status: 400, code: error.code, message: error.message };
      case "TABLE_NOT_OPEN":
      case "IDEMPOTENCY_CONFLICT":
        return publicError(409, error.code);
      case "RACING_UNAVAILABLE":
        return publicError(503, error.code);
    }
  }

  if (error instanceof RacingBettingError) {
    switch (error.code) {
      case "BET_TOO_LOW":
      case "BET_TOO_HIGH":
        return publicError(400, error.code);
      case "INVALID_BET":
        return publicError(400, "INVALID_REQUEST");
      case "TABLE_NOT_OPEN":
      case "IDEMPOTENCY_CONFLICT":
        return publicError(409, error.code);
      default:
        break;
    }
  }

  if (error instanceof WalletMutationError) {
    switch (error.code) {
      case "INSUFFICIENT_BALANCE":
        return publicError(400, error.code);
      case "INVALID_MUTATION":
        return publicError(400, "INVALID_REQUEST");
      case "WALLET_NOT_FOUND":
        return publicError(404, error.code);
      case "WALLET_NOT_ACTIVE":
      case "IDEMPOTENCY_CONFLICT":
        return publicError(409, error.code);
    }
  }

  return publicError(500, "UNKNOWN_ERROR");
}

function publicError(status: number, code: RacingSoloErrorCode) {
  return { status, code, message: publicErrorMessages[code] };
}

async function loadRacingSoloPlayer(session: RacingSoloSession) {
  const [account, state] = await Promise.all([
    ensureUserGameAccount({
      userId: session.user.id,
      displayName: session.user.name,
    }),
    getSoloRacingState({ userId: session.user.id }),
  ]);
  const viewer: RacingSoloViewer = {
    nickname: session.user.name || session.user.email || "Player",
    role: account.profile.role === "ADMIN" ? "ADMIN" : "USER",
    walletBalance: account.wallet.balance.toString(),
  };

  return { viewer, state };
}

// The same horses, in the same order, that a started race lines up. Before the
// first race on an empty database the stable is not seeded yet, so show the
// horses it will be seeded with.
async function loadLineupHorses(
  fieldSize: number,
): Promise<RacingHorseSnapshot[]> {
  const horses = await listActiveRacingHorses(fieldSize);

  if (horses.length >= fieldSize) {
    return horses.map((horse, index) => ({
      horseId: horse.id,
      name: horse.name,
      silkColor: horse.silkColor,
      number: index + 1,
    }));
  }

  return MAIN_RACING_HORSES.slice(0, fieldSize).map((horse, index) => ({
    horseId: `stable-${index + 1}`,
    name: horse.name,
    silkColor: horse.silkColor,
    number: index + 1,
  }));
}

function parseStartRequest(body: unknown) {
  if (!isRecord(body)) {
    throw invalidRequest("Request body must be a JSON object.");
  }

  const { commandId, tickets } = body;

  if (typeof commandId !== "string") {
    throw invalidRequest("commandId must be a string.");
  }

  if (
    !Array.isArray(tickets) ||
    tickets.length === 0 ||
    tickets.length > maxTicketRequestLength
  ) {
    throw invalidRequest("tickets must be a non-empty array.");
  }

  return {
    commandId,
    tickets: tickets.map(parseTicket),
  };
}

function parseTicket(ticket: unknown, index: number): SoloRacingTicketInput {
  if (!isRecord(ticket)) {
    throw invalidRequest(`tickets[${index}] must be an object.`);
  }

  const { betType, entryNumbers, amount } = ticket;

  if (typeof betType !== "string") {
    throw invalidRequest(`tickets[${index}].betType must be a string.`);
  }

  if (
    !Array.isArray(entryNumbers) ||
    !entryNumbers.every((entryNumber) => typeof entryNumber === "number")
  ) {
    throw invalidRequest(
      `tickets[${index}].entryNumbers must be an array of numbers.`,
    );
  }

  if (
    typeof amount !== "string" ||
    !new RegExp(`^\\d{1,${maxAmountDigits}}$`).test(amount)
  ) {
    throw invalidRequest(`tickets[${index}].amount must be an integer string.`);
  }

  return {
    betType,
    entryNumbers,
    amount: BigInt(amount),
  };
}

function parseLimit(value: string | null, fallback: number) {
  if (value === null || value.trim() === "") {
    return fallback;
  }

  const limit = Number(value);

  if (!Number.isInteger(limit) || limit < 1) {
    throw invalidRequest("limit must be a positive integer.");
  }

  return Math.min(limit, maxHistoryLimit);
}

function invalidRequest(message: string) {
  return new RacingSoloRouteError(400, "INVALID_REQUEST", message);
}

function toConfigSnapshot(config: SoloRacingConfig): RacingSoloConfig {
  return {
    fieldSize: config.fieldSize,
    raceDistanceM: config.raceDistanceM,
    bettingLimits: {
      minBet: config.minBet.toString(),
      maxBet: config.maxBet.toString(),
    },
    payoutRateBps: config.payoutRateBps,
    maxTicketsPerRace: config.maxTicketsPerRace,
    betTypes: [...config.betTypes],
    simulation: { ...config.simulation },
  };
}

function toRaceSnapshot(detail: SoloRacingRaceDetail): RacingSoloRaceSnapshot {
  const { race } = detail;

  if (race.status !== "SETTLED" && race.status !== "CANCELLED") {
    throw new Error(`Solo race ${race.id} is still ${race.status}.`);
  }

  return {
    raceId: race.id,
    raceNo: race.raceNo,
    status: race.status,
    seed: race.seed,
    distanceM: race.distanceM,
    simulation: { ...race.simulation },
    bettingClosesAt: toIsoStringOrNull(race.bettingClosesAt),
    startedAt: toIsoStringOrNull(race.startedAt),
    finishedAt: toIsoStringOrNull(race.finishedAt),
    settledAt: toIsoStringOrNull(race.settledAt),
    cancelledAt: toIsoStringOrNull(race.cancelledAt),
    cancelReason: race.cancelReason,
    resultOrder: [...race.resultOrder],
    entries: detail.entries.map((entry) => ({
      raceEntryId: entry.raceEntryId,
      horseId: entry.horseId,
      name: entry.name,
      silkColor: entry.silkColor,
      number: entry.number,
      gateNo: entry.gateNo,
      lane: entry.lane,
      finalRank: entry.finalRank,
      finishedAtMs: entry.finishedAtMs,
    })),
    tickets: detail.bets.map(toTicketSnapshot),
  };
}

function toTicketSnapshot(bet: SoloRacingBetDetail): RacingSoloTicketSnapshot {
  return {
    betId: bet.id,
    betType: toRacingBetType(bet.betType),
    amount: bet.amount.toString(),
    status: toRacingBetHistoryStatus(bet.status),
    payoutAmount: bet.payoutAmount.toString(),
    createdAt: bet.createdAt.toISOString(),
    settledAt: toIsoStringOrNull(bet.settledAt),
    selections: [...bet.selections]
      .sort((left, right) => left.selectionOrder - right.selectionOrder)
      .map((selection) => ({
        raceEntryId: selection.raceEntryId,
        entryNo: selection.entryNo,
        displayName: selection.displayName,
      })),
  };
}

function toSettledRaceSnapshot(
  result: RacingHistoryRaceResult,
): RacingSettledRaceSnapshot {
  return {
    raceId: result.race.id,
    raceNo: result.race.raceNo,
    status: toRacingTablePhase(result.race.status),
    phase: toRacingTablePhase(result.race.phase),
    scheduledStartAt: toIsoStringOrNull(result.race.scheduledStartAt),
    bettingOpensAt: toIsoStringOrNull(result.race.bettingOpensAt),
    bettingClosesAt: toIsoStringOrNull(result.race.bettingClosesAt),
    startedAt: toIsoStringOrNull(result.race.startedAt),
    finishedAt: toIsoStringOrNull(result.race.finishedAt),
    settledAt: toIsoStringOrNull(result.race.settledAt),
    resultOrder: [...result.race.resultOrder],
    entries: result.entries.map((entry) => ({
      raceEntryId: entry.raceEntryId,
      horseId: entry.horseId,
      name: entry.name,
      silkColor: entry.silkColor,
      number: entry.number,
      gateNo: entry.gateNo,
      lane: entry.lane,
      finalRank: entry.finalRank,
      finishedAtMs: entry.finishedAtMs,
    })),
  };
}

function toBetHistorySnapshot(
  result: RacingBetHistoryResult,
): RacingBetHistorySnapshot {
  return {
    betId: result.bet.id,
    raceId: result.bet.raceId,
    raceNo: result.bet.raceNo,
    // Private table codes stay on the server.
    tableId: "solo",
    betType: toRacingBetType(result.bet.betType),
    amount: result.bet.amount.toString(),
    status: toRacingBetHistoryStatus(result.bet.status),
    payoutAmount: result.bet.payoutAmount.toString(),
    createdAt: result.bet.createdAt.toISOString(),
    settledAt: toIsoStringOrNull(result.bet.settledAt),
    selections: result.selections.map((selection) => ({
      raceEntryId: selection.raceEntryId,
      entryNo: selection.entryNo,
      displayName: selection.displayName,
    })),
  };
}

const racingBetTypes = new Set<string>([
  "WIN",
  "PLACE",
  "QUINELLA",
  "EXACTA",
  "QUINELLA_PLACE",
  "TRIO",
  "TRIFECTA",
] satisfies RacingBetType[]);

const racingBetHistoryStatuses = new Set<string>([
  "PLACED",
  "WON",
  "LOST",
  "CANCELLED",
] satisfies RacingBetHistoryStatus[]);

const racingTablePhases = new Set<string>([
  "WAITING",
  "BETTING",
  "LOCKING_BETS",
  "RUNNING",
  "FINISHING",
  "SETTLING",
  "SETTLED",
  "ROUND_END",
  "CANCELLED",
] satisfies RacingTablePhase[]);

function toRacingBetType(value: string) {
  if (!racingBetTypes.has(value)) {
    throw new Error(`Unsupported racing bet type ${value}.`);
  }

  return value as RacingBetType;
}

function toRacingBetHistoryStatus(value: string) {
  if (!racingBetHistoryStatuses.has(value)) {
    throw new Error(`Unsupported racing bet status ${value}.`);
  }

  return value as RacingBetHistoryStatus;
}

function toRacingTablePhase(value: string) {
  if (!racingTablePhases.has(value)) {
    throw new Error(`Unsupported racing phase ${value}.`);
  }

  return value as RacingTablePhase;
}

function toIsoStringOrNull(value: Date | null) {
  return value ? value.toISOString() : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
