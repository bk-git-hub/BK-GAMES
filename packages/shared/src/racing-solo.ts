import type {
  RacingBetHistorySelectionSnapshot,
  RacingBetHistorySnapshot,
  RacingBetHistoryStatus,
  RacingBetType,
  RacingHorseSnapshot,
  RacingRaceEntrySnapshot,
  RacingSettledRaceSnapshot,
} from "./socket-events.js";

// Single-player BK Derby over plain HTTP. The player starts each race: the
// server places the tickets, draws a random seed only after they are locked,
// settles, and returns the seed so the browser can replay the deterministic
// simulation as the race animation.

export const RACING_SOLO_API_PATH = "/api/racing/solo";

export const RACING_BET_SELECTION_COUNTS: Record<RacingBetType, number> = {
  WIN: 1,
  PLACE: 1,
  QUINELLA: 2,
  EXACTA: 2,
  QUINELLA_PLACE: 2,
  TRIO: 3,
  TRIFECTA: 3,
};

export type RacingSoloSimulationConfig = {
  // Countdown between pressing start and the gates opening.
  prestartMs: number;
  // Window the simulation must finish in; horses usually finish well before.
  runDurationMs: number;
  tickIntervalMs: number;
  // How long the result stays on screen after the last horse finishes.
  roundEndDelayMs: number;
};

export type RacingSoloConfig = {
  fieldSize: number;
  raceDistanceM: number;
  bettingLimits: {
    minBet: string;
    // Null when a ticket may stake the whole wallet (the on-device races).
    maxBet: string | null;
  };
  payoutRateBps: number;
  maxTicketsPerRace: number;
  betTypes: RacingBetType[];
  simulation: RacingSoloSimulationConfig;
};

export type RacingSoloViewer = {
  nickname: string;
  role: "USER" | "ADMIN";
  walletBalance: string;
};

export type RacingSoloTicketSnapshot = {
  betId: string;
  betType: RacingBetType;
  amount: string;
  status: RacingBetHistoryStatus;
  payoutAmount: string;
  createdAt: string;
  settledAt: string | null;
  selections: RacingBetHistorySelectionSnapshot[];
};

export type RacingSoloRaceStatus = "SETTLED" | "CANCELLED";

export type RacingSoloRaceSnapshot = {
  raceId: string;
  raceNo: number;
  status: RacingSoloRaceStatus;
  // Null only when the race was cancelled and refunded before a seed held.
  seed: string | null;
  distanceM: number;
  simulation: RacingSoloSimulationConfig;
  // When the player pressed start; the countdown runs from here.
  bettingClosesAt: string | null;
  // When the gates open.
  startedAt: string | null;
  // When the last horse crosses the line.
  finishedAt: string | null;
  settledAt: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  resultOrder: string[];
  entries: RacingRaceEntrySnapshot[];
  tickets: RacingSoloTicketSnapshot[];
};

export type RacingSoloStateResponse = {
  serverNowMs: number;
  config: RacingSoloConfig;
  horses: RacingHorseSnapshot[];
  // Null for guests, who can only run practice races in the browser.
  viewer: RacingSoloViewer | null;
  nextRaceNo: number;
  // The latest race until its result screen is over, so a reload resumes it.
  currentRace: RacingSoloRaceSnapshot | null;
};

export type RacingSoloTicketRequest = {
  betType: RacingBetType;
  // Horse numbers in selection order.
  entryNumbers: number[];
  amount: string;
};

export type RacingSoloStartRequest = {
  // Reuse the same id to retry a start safely; it is charged once.
  commandId: string;
  tickets: RacingSoloTicketRequest[];
};

export type RacingSoloStartResponse = {
  serverNowMs: number;
  walletBalance: string;
  nextRaceNo: number;
  replayed: boolean;
  race: RacingSoloRaceSnapshot;
};

export type RacingSoloRacesResponse = {
  races: RacingSettledRaceSnapshot[];
};

export type RacingSoloBetsResponse = {
  bets: RacingBetHistorySnapshot[];
};

export type RacingSoloErrorCode =
  | "UNAUTHORIZED"
  | "INVALID_REQUEST"
  | "TABLE_NOT_OPEN"
  | "BET_TOO_LOW"
  | "BET_TOO_HIGH"
  | "INSUFFICIENT_BALANCE"
  | "WALLET_NOT_FOUND"
  | "WALLET_NOT_ACTIVE"
  | "IDEMPOTENCY_CONFLICT"
  | "RACING_UNAVAILABLE"
  | "UNKNOWN_ERROR";

export type RacingSoloErrorResponse = {
  error: {
    code: RacingSoloErrorCode;
    message: string;
  };
};

export type RacingSoloRaceTimeline = {
  countdownStartMs: number;
  startMs: number;
  finishMs: number;
  roundEndMs: number;
};

export type RacingSoloRacePhase = "COUNTDOWN" | "RUNNING" | "RESULT" | "DONE";

// Milliseconds on the clock the timestamps were written in. Pass a clock
// offset to move them onto another clock.
export function getRacingSoloRaceTimeline(
  race: Pick<
    RacingSoloRaceSnapshot,
    "bettingClosesAt" | "startedAt" | "finishedAt" | "simulation"
  >,
  clockOffsetMs = 0,
): RacingSoloRaceTimeline | null {
  const startMs = parseTimestamp(race.startedAt);
  const finishMs = parseTimestamp(race.finishedAt);

  if (startMs === null || finishMs === null || finishMs < startMs) {
    return null;
  }

  const countdownStartMs =
    parseTimestamp(race.bettingClosesAt) ??
    startMs - race.simulation.prestartMs;

  return {
    countdownStartMs: countdownStartMs - clockOffsetMs,
    startMs: startMs - clockOffsetMs,
    finishMs: finishMs - clockOffsetMs,
    roundEndMs: finishMs + race.simulation.roundEndDelayMs - clockOffsetMs,
  };
}

export function getRacingSoloRacePhase(
  timeline: RacingSoloRaceTimeline,
  nowMs: number,
): RacingSoloRacePhase {
  if (nowMs < timeline.startMs) {
    return "COUNTDOWN";
  }

  if (nowMs < timeline.finishMs) {
    return "RUNNING";
  }

  if (nowMs < timeline.roundEndMs) {
    return "RESULT";
  }

  return "DONE";
}

function parseTimestamp(value: string | null) {
  if (!value) {
    return null;
  }

  const timestamp = Date.parse(value);

  return Number.isFinite(timestamp) ? timestamp : null;
}
