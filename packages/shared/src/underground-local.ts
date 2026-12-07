import {
  applyUndergroundBout,
  createUndergroundRandom,
  createUndergroundStandings,
  drawUndergroundMatchups,
  getUndergroundFighter,
  getUndergroundMatchupOdds,
  getUndergroundPayout,
  isUndergroundOdds,
  simulateUndergroundBout,
  undergroundBoutRules,
  undergroundEngineVersion,
  undergroundRecentBoutLimit,
  undergroundRoster,
  undergroundUpsetOdds,
  type UndergroundBout,
  type UndergroundBoutResult,
  type UndergroundCorner,
  type UndergroundFighter,
  type UndergroundFinishMethod,
  type UndergroundMatchup,
  type UndergroundOdds,
  type UndergroundStanding,
  type UndergroundStandingBout,
} from "@bk-games/game-engine";

// BK Underground on one device, with no account and no server. The league
// (every fighter's record and rating), the fights and the bets live in the
// device document beside the points every game shares. A fight night is one
// main bout to bet on and side bouts that run at the same time and only move
// the records. Starting a night checks the bet the way a server would, draws
// a random seed only once the bet is fixed, simulates every bout and settles
// at once; the screen then replays the main bout from its seed, and the views
// below hold the night's results back until the replay is over.
//
// The device owns these points: anyone can edit browser storage, so they are
// play money for one player and never move anywhere else.

export const UNDERGROUND_LOCAL_STATE_VERSION = 1;
export const UNDERGROUND_LOCAL_SIDE_BOUT_COUNT = 3;

export const undergroundLocalRules = {
  minBet: "100",
  maxBet: "6000",
  // The walk-out between the bet and the opening bell.
  prestartMs: 8_000,
  // How long the result stays up after the main bout ends.
  resultMs: 8_000,
} as const;

const keptFightCount = 30;
const defaultBoutListLimit = 12;
const defaultBetListLimit = 20;
const maxListLimit = 50;
const maxCommandIdLength = 128;
const maxAmountDigits = 18;
const openingSeed = "bk-underground:opening";

export type UndergroundLocalMatchup = UndergroundMatchup & {
  // Fixed when the night was booked, in hundredths (142 is x1.42).
  odds: UndergroundOdds;
  // Each side's rating and streak when the night was booked.
  ratings: { red: number; blue: number };
  streaks: { red: number; blue: number };
};

// A night open for bets.
export type UndergroundLocalFight = {
  fightNo: number;
  main: UndergroundLocalMatchup;
  side: UndergroundLocalMatchup[];
};

export type UndergroundLocalBoutRecord = UndergroundLocalMatchup & {
  result: UndergroundBoutResult;
};

export type UndergroundLocalBet = {
  betId: string;
  corner: UndergroundCorner;
  amount: string;
  odds: number;
  status: "WON" | "LOST";
  // Points paid back, stake included; "0" for a lost bet.
  payoutAmount: string;
};

// A night that has been played.
export type UndergroundLocalFightRecord = {
  // The start command that played it, so a retried start returns it.
  commandId: string;
  fingerprint: string;
  fightNo: number;
  engineVersion: string;
  // Each bout replays from this seed; see replayUndergroundLocalBout.
  seed: string;
  lockedAt: string;
  // The opening bell of every bout of the night.
  startedAt: string;
  // The main bout's end.
  finishedAt: string;
  // The result comes down and the next night opens.
  endsAt: string;
  main: UndergroundLocalBoutRecord;
  side: UndergroundLocalBoutRecord[];
  bet: UndergroundLocalBet | null;
};

export type UndergroundLocalState = {
  version: typeof UNDERGROUND_LOCAL_STATE_VERSION;
  nextFight: UndergroundLocalFight;
  // In roster order.
  standings: UndergroundStanding[];
  // Oldest first.
  fights: UndergroundLocalFightRecord[];
};

export type UndergroundLocalContext = {
  // Device points, as a decimal string.
  balance: string;
  underground: UndergroundLocalState;
};

export type UndergroundLocalStartRequest = {
  commandId: string;
  // The night the bet was made on; a night already played is refused.
  fightNo: number;
  // Null to watch without betting.
  bet: { corner: UndergroundCorner; amount: string } | null;
};

export type UndergroundLocalStartResponse = {
  nowMs: number;
  walletBalance: string;
  replayed: boolean;
  fight: UndergroundLocalFightRecord;
  nextFightNo: number;
};

export type UndergroundLocalStartOptions = {
  nowMs: number;
  // A fresh random seed, called only after the bet is fixed.
  createSeed: () => string;
};

export type UndergroundLocalView = {
  nowMs: number;
  walletBalance: string;
  // The night on screen until its result comes down. Its bouts are already
  // settled; the screen holds the result until the replay reaches it.
  liveFight: UndergroundLocalFightRecord | null;
  // The night open for bets, once no night is on screen.
  nextFight: UndergroundLocalFight | null;
  // Records as the screen may show them: a night on screen has not happened yet.
  standings: UndergroundStanding[];
};

// One bout of a finished night, for the results list.
export type UndergroundLocalBoutSummary = {
  fightNo: number;
  main: boolean;
  red: string;
  blue: string;
  odds: UndergroundOdds;
  winner: UndergroundCorner;
  method: UndergroundFinishMethod;
  round: number;
  clockMs: number;
  lucky: boolean;
  // The winner was paid at undergroundUpsetOdds or longer.
  upset: boolean;
};

export type UndergroundLocalBetSummary = UndergroundLocalBet & {
  fightNo: number;
  red: string;
  blue: string;
  settledAt: string;
};

export type UndergroundLocalFighterProfile = Pick<
  UndergroundFighter,
  "id" | "ringName" | "realName" | "country" | "background" | "build"
>;

export type UndergroundLocalErrorCode =
  | "INVALID_REQUEST"
  | "INSUFFICIENT_BALANCE"
  | "BET_TOO_LOW"
  | "BET_TOO_HIGH"
  | "IDEMPOTENCY_CONFLICT"
  | "FIGHT_CLOSED";

export class UndergroundLocalError extends Error {
  readonly code: UndergroundLocalErrorCode;

  constructor(code: UndergroundLocalErrorCode, message: string) {
    super(message);
    this.code = code;
    this.name = "UndergroundLocalError";
  }
}

type NormalizedBet = { corner: UndergroundCorner; amount: bigint };

export function createUndergroundLocalState(): UndergroundLocalState {
  const standings = createUndergroundStandings();

  return {
    version: UNDERGROUND_LOCAL_STATE_VERSION,
    nextFight: bookFight(standings, 1, openingSeed),
    standings,
    fights: [],
  };
}

// Every fighter as the screens may show them: names, country, background and
// look. Stats, traits and twists stay hidden.
export function getUndergroundLocalRoster(): UndergroundLocalFighterProfile[] {
  return undergroundRoster.map((fighter) => ({
    id: fighter.id,
    ringName: fighter.ringName,
    realName: fighter.realName,
    country: fighter.country,
    background: fighter.background,
    build: fighter.build,
  }));
}

export function getUndergroundLocalView(
  context: UndergroundLocalContext,
  nowMs: number,
): UndergroundLocalView {
  const { underground } = context;
  const latest = underground.fights[underground.fights.length - 1] ?? null;
  const liveFight = latest && isOnScreen(latest, nowMs) ? latest : null;

  return {
    nowMs,
    walletBalance: context.balance,
    liveFight: liveFight ? cloneFightRecord(liveFight) : null,
    nextFight: liveFight ? null : cloneFight(underground.nextFight),
    standings: (liveFight
      ? standingsBefore(underground.standings, liveFight)
      : underground.standings
    ).map(cloneStanding),
  };
}

// Places the bet (or none, to watch), plays every bout of the open night and
// settles it in one step. Throws an UndergroundLocalError when the bet is
// refused; a retried command returns the night it already played.
export function startUndergroundLocalFight(
  context: UndergroundLocalContext,
  request: unknown,
  options: UndergroundLocalStartOptions,
): UndergroundLocalContext & { response: UndergroundLocalStartResponse } {
  const { commandId, fightNo, bet, fingerprint } =
    normalizeStartRequest(request);
  const state = context.underground;
  const existing = state.fights.find(
    (record) => record.commandId === commandId,
  );

  if (existing) {
    if (existing.fingerprint !== fingerprint) {
      throw new UndergroundLocalError(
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
        fight: cloneFightRecord(existing),
        nextFightNo: state.nextFight.fightNo,
      },
    };
  }

  const fight = state.nextFight;

  if (fightNo !== fight.fightNo) {
    throw new UndergroundLocalError(
      "FIGHT_CLOSED",
      `Fight ${fightNo} is not open for bets; fight ${fight.fightNo} is.`,
    );
  }

  const balance = BigInt(context.balance);

  if (bet) {
    const minBet = BigInt(undergroundLocalRules.minBet);
    const maxBet = BigInt(undergroundLocalRules.maxBet);

    if (bet.amount > balance) {
      throw new UndergroundLocalError(
        "INSUFFICIENT_BALANCE",
        `The bet is ${bet.amount.toString()} points, more than the wallet holds.`,
      );
    }

    if (bet.amount < minBet) {
      throw new UndergroundLocalError(
        "BET_TOO_LOW",
        `Bet amount must be at least ${minBet.toString()}.`,
      );
    }

    if (bet.amount > maxBet) {
      throw new UndergroundLocalError(
        "BET_TOO_HIGH",
        `Bet amount must not exceed ${maxBet.toString()}.`,
      );
    }
  }

  const seed = options.createSeed().trim();

  if (!seed) {
    throw new Error("createSeed returned an empty seed.");
  }

  const main = playBout(fight.main, getBoutSeed(seed, 0));
  const side = fight.side.map((matchup, index) =>
    playBout(matchup, getBoutSeed(seed, index + 1)),
  );
  const standings = [main, ...side].reduce(
    (current, bout) =>
      applyUndergroundBout(current, {
        fightNo,
        red: bout.red,
        blue: bout.blue,
        odds: bout.odds,
        result: bout.result,
      }),
    state.standings,
  );
  const settledBet = bet ? settleBet(fightNo, bet, main) : null;
  const startedAtMs = options.nowMs + undergroundLocalRules.prestartMs;
  const finishedAtMs = startedAtMs + main.result.atMs;
  const record: UndergroundLocalFightRecord = {
    commandId,
    fingerprint,
    fightNo,
    engineVersion: undergroundEngineVersion,
    seed,
    lockedAt: new Date(options.nowMs).toISOString(),
    startedAt: new Date(startedAtMs).toISOString(),
    finishedAt: new Date(finishedAtMs).toISOString(),
    endsAt: new Date(
      finishedAtMs + undergroundLocalRules.resultMs,
    ).toISOString(),
    main,
    side,
    bet: settledBet,
  };
  const nextFight = bookFight(standings, fightNo + 1, `${seed}:next`);
  const nextBalance =
    balance -
    (bet?.amount ?? BigInt(0)) +
    BigInt(settledBet?.payoutAmount ?? "0");

  return {
    balance: nextBalance.toString(),
    underground: {
      version: UNDERGROUND_LOCAL_STATE_VERSION,
      nextFight,
      standings,
      fights: [...state.fights, record].slice(-keptFightCount),
    },
    response: {
      nowMs: options.nowMs,
      walletBalance: nextBalance.toString(),
      replayed: false,
      fight: cloneFightRecord(record),
      nextFightNo: nextFight.fightNo,
    },
  };
}

// The full timeline of one bout of a played night, for the screen to replay:
// 0 is the main bout, 1 and up the side bouts. Null when this engine would
// not play it the same way (another engine version wrote it), so the screen
// shows the stored result instead.
export function replayUndergroundLocalBout(
  fight: UndergroundLocalFightRecord,
  index: number,
): UndergroundBout | null {
  const bout = index === 0 ? fight.main : fight.side[index - 1];

  if (!bout || fight.engineVersion !== undergroundEngineVersion) {
    return null;
  }

  const replay = simulateUndergroundBout({
    seed: getBoutSeed(fight.seed, index),
    red: getUndergroundFighter(bout.red),
    blue: getUndergroundFighter(bout.blue),
  });

  return replay.result.winner === bout.result.winner &&
    replay.result.method === bout.result.method &&
    replay.result.atMs === bout.result.atMs
    ? replay
    : null;
}

// Every bout of the nights whose result has come down, newest first.
export function listUndergroundLocalBouts(
  state: UndergroundLocalState,
  nowMs: number,
  limit = defaultBoutListLimit,
): UndergroundLocalBoutSummary[] {
  const bouts: UndergroundLocalBoutSummary[] = [];
  const maxBouts = clampLimit(limit, defaultBoutListLimit);

  for (let index = state.fights.length - 1; index >= 0; index -= 1) {
    const fight = state.fights[index];

    if (!fight || isOnScreen(fight, nowMs)) {
      continue;
    }

    for (const [boutIndex, bout] of [fight.main, ...fight.side].entries()) {
      const winnerOdds =
        bout.result.winner === "RED" ? bout.odds.red : bout.odds.blue;

      bouts.push({
        fightNo: fight.fightNo,
        main: boutIndex === 0,
        red: bout.red,
        blue: bout.blue,
        odds: { ...bout.odds },
        winner: bout.result.winner,
        method: bout.result.method,
        round: bout.result.round,
        clockMs: bout.result.clockMs,
        lucky: bout.result.lucky,
        upset: winnerOdds >= undergroundUpsetOdds,
      });

      if (bouts.length >= maxBouts) {
        return bouts;
      }
    }
  }

  return bouts;
}

// The device's bets, newest first, once each night's result has come down.
export function listUndergroundLocalBets(
  state: UndergroundLocalState,
  nowMs: number,
  limit = defaultBetListLimit,
): UndergroundLocalBetSummary[] {
  const bets: UndergroundLocalBetSummary[] = [];
  const maxBets = clampLimit(limit, defaultBetListLimit);

  for (let index = state.fights.length - 1; index >= 0; index -= 1) {
    const fight = state.fights[index];

    if (!fight?.bet || isOnScreen(fight, nowMs)) {
      continue;
    }

    bets.push({
      ...fight.bet,
      fightNo: fight.fightNo,
      red: fight.main.red,
      blue: fight.main.blue,
      settledAt: fight.finishedAt,
    });

    if (bets.length >= maxBets) {
      break;
    }
  }

  return bets;
}

// Reads a stored league back. Returns null when the value is not one this
// version wrote; a damaged fight record or standing is dropped rather than the
// rest, and a damaged open night is booked again.
export function parseUndergroundLocalState(
  value: unknown,
): UndergroundLocalState | null {
  if (!isRecord(value) || value.version !== UNDERGROUND_LOCAL_STATE_VERSION) {
    return null;
  }

  const storedStandings = Array.isArray(value.standings)
    ? value.standings.filter(isStanding)
    : [];
  const standings = createUndergroundStandings().map((fresh) => {
    const stored = storedStandings.find(
      (standing) => standing.fighterId === fresh.fighterId,
    );

    return stored ? cloneStanding(stored) : fresh;
  });
  const fights = (
    Array.isArray(value.fights) ? value.fights.filter(isFightRecord) : []
  )
    .slice(-keptFightCount)
    .map(cloneFightRecord);
  const lastFightNo = fights.reduce(
    (highest, fight) => Math.max(highest, fight.fightNo),
    0,
  );

  return {
    version: UNDERGROUND_LOCAL_STATE_VERSION,
    nextFight: readNextFight(value.nextFight, standings, lastFightNo),
    standings,
    fights,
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

  if (!isPositiveInteger(request.fightNo)) {
    throw invalidRequest("fightNo must be a positive integer.");
  }

  const bet = normalizeBet(request.bet);

  return {
    commandId,
    fightNo: request.fightNo,
    bet,
    fingerprint: JSON.stringify([
      request.fightNo,
      bet ? [bet.corner, bet.amount.toString()] : null,
    ]),
  };
}

function normalizeBet(bet: unknown): NormalizedBet | null {
  if (bet === null) {
    return null;
  }

  if (!isRecord(bet)) {
    throw invalidRequest("bet must be an object, or null to watch.");
  }

  if (bet.corner !== "RED" && bet.corner !== "BLUE") {
    throw invalidRequest("bet.corner must be RED or BLUE.");
  }

  if (
    typeof bet.amount !== "string" ||
    !new RegExp(`^\\d{1,${maxAmountDigits}}$`).test(bet.amount) ||
    BigInt(bet.amount) <= BigInt(0)
  ) {
    throw invalidRequest("bet.amount must be a positive integer.");
  }

  return { corner: bet.corner, amount: BigInt(bet.amount) };
}

function bookFight(
  standings: readonly UndergroundStanding[],
  fightNo: number,
  seed: string,
): UndergroundLocalFight {
  const random = createUndergroundRandom(seed);
  const matchups = drawUndergroundMatchups(
    standings,
    random,
    1 + UNDERGROUND_LOCAL_SIDE_BOUT_COUNT,
  );
  const mainIndex = Math.floor(random() * matchups.length);

  return {
    fightNo,
    main: toMatchup(standings, matchups[mainIndex] as UndergroundMatchup),
    side: matchups
      .filter((_, index) => index !== mainIndex)
      .map((matchup) => toMatchup(standings, matchup)),
  };
}

function toMatchup(
  standings: readonly UndergroundStanding[],
  matchup: UndergroundMatchup,
): UndergroundLocalMatchup {
  const red = requireStanding(standings, matchup.red);
  const blue = requireStanding(standings, matchup.blue);

  return {
    red: matchup.red,
    blue: matchup.blue,
    odds: getUndergroundMatchupOdds(standings, matchup),
    ratings: { red: red.rating, blue: blue.rating },
    streaks: { red: red.streak, blue: blue.streak },
  };
}

// The stored open night, with its prices read again from the standings, or a
// new booking when the stored one cannot be used.
function readNextFight(
  value: unknown,
  standings: readonly UndergroundStanding[],
  lastFightNo: number,
): UndergroundLocalFight {
  const fightNo = lastFightNo + 1;

  if (
    isRecord(value) &&
    value.fightNo === fightNo &&
    isMatchupShape(value.main) &&
    Array.isArray(value.side) &&
    value.side.length === UNDERGROUND_LOCAL_SIDE_BOUT_COUNT &&
    value.side.every(isMatchupShape)
  ) {
    const matchups = [value.main, ...value.side];
    const fighters = matchups.flatMap((matchup) => [matchup.red, matchup.blue]);

    if (
      new Set(fighters).size === fighters.length &&
      fighters.every((id) =>
        standings.some((standing) => standing.fighterId === id),
      )
    ) {
      return {
        fightNo,
        main: toMatchup(standings, value.main),
        side: value.side.map((matchup) => toMatchup(standings, matchup)),
      };
    }
  }

  return bookFight(standings, fightNo, `bk-underground:rebook:${fightNo}`);
}

function playBout(
  matchup: UndergroundLocalMatchup,
  seed: string,
): UndergroundLocalBoutRecord {
  const bout = simulateUndergroundBout({
    seed,
    red: getUndergroundFighter(matchup.red),
    blue: getUndergroundFighter(matchup.blue),
  });

  return { ...cloneMatchup(matchup), result: bout.result };
}

function settleBet(
  fightNo: number,
  bet: NormalizedBet,
  main: UndergroundLocalBoutRecord,
): UndergroundLocalBet {
  const odds = bet.corner === "RED" ? main.odds.red : main.odds.blue;
  const won = main.result.winner === bet.corner;

  return {
    betId: `underground-${fightNo}`,
    corner: bet.corner,
    amount: bet.amount.toString(),
    odds,
    status: won ? "WON" : "LOST",
    payoutAmount: won ? getUndergroundPayout(bet.amount, odds).toString() : "0",
  };
}

// The standings as they were before a night: its bouts are taken back out.
function standingsBefore(
  standings: readonly UndergroundStanding[],
  fight: UndergroundLocalFightRecord,
): UndergroundStanding[] {
  const bouts = [fight.main, ...fight.side];

  return standings.map((standing) => {
    for (const bout of bouts) {
      const side =
        bout.red === standing.fighterId
          ? "red"
          : bout.blue === standing.fighterId
            ? "blue"
            : null;

      if (!side) {
        continue;
      }

      const won = (bout.result.winner === "RED") === (side === "red");
      const stoppage = bout.result.method !== "DECISION";

      return {
        ...standing,
        rating: bout.ratings[side],
        streak: bout.streaks[side],
        wins: Math.max(0, standing.wins - (won ? 1 : 0)),
        losses: Math.max(0, standing.losses - (won ? 0 : 1)),
        koWins: Math.max(0, standing.koWins - (won && stoppage ? 1 : 0)),
        koLosses: Math.max(0, standing.koLosses - (!won && stoppage ? 1 : 0)),
        recent: standing.recent.filter(
          (entry) => entry.fightNo !== fight.fightNo,
        ),
      };
    }

    return standing;
  });
}

function getBoutSeed(seed: string, index: number) {
  return index === 0 ? `${seed}:main` : `${seed}:side:${index}`;
}

function isOnScreen(fight: UndergroundLocalFightRecord, nowMs: number) {
  return nowMs < Date.parse(fight.endsAt);
}

function requireStanding(
  standings: readonly UndergroundStanding[],
  fighterId: string,
) {
  const standing = standings.find(
    (candidate) => candidate.fighterId === fighterId,
  );

  if (!standing) {
    throw new Error(`No standing for underground fighter: ${fighterId}`);
  }

  return standing;
}

function cloneMatchup(
  matchup: UndergroundLocalMatchup,
): UndergroundLocalMatchup {
  return {
    red: matchup.red,
    blue: matchup.blue,
    odds: { red: matchup.odds.red, blue: matchup.odds.blue },
    ratings: { red: matchup.ratings.red, blue: matchup.ratings.blue },
    streaks: { red: matchup.streaks.red, blue: matchup.streaks.blue },
  };
}

function cloneFight(fight: UndergroundLocalFight): UndergroundLocalFight {
  return {
    fightNo: fight.fightNo,
    main: cloneMatchup(fight.main),
    side: fight.side.map(cloneMatchup),
  };
}

function cloneBoutRecord(
  bout: UndergroundLocalBoutRecord,
): UndergroundLocalBoutRecord {
  const { result } = bout;

  return {
    ...cloneMatchup(bout),
    result: {
      winner: result.winner,
      method: result.method,
      stoppage: result.stoppage,
      round: result.round,
      clockMs: result.clockMs,
      atMs: result.atMs,
      lucky: result.lucky,
      scorecards: result.scorecards
        ? result.scorecards.map((card) => ({
            red: card.red,
            blue: card.blue,
            winner: card.winner,
          }))
        : null,
      decision: result.decision,
    },
  };
}

function cloneFightRecord(
  fight: UndergroundLocalFightRecord,
): UndergroundLocalFightRecord {
  return {
    commandId: fight.commandId,
    fingerprint: fight.fingerprint,
    fightNo: fight.fightNo,
    engineVersion: fight.engineVersion,
    seed: fight.seed,
    lockedAt: fight.lockedAt,
    startedAt: fight.startedAt,
    finishedAt: fight.finishedAt,
    endsAt: fight.endsAt,
    main: cloneBoutRecord(fight.main),
    side: fight.side.map(cloneBoutRecord),
    bet: fight.bet ? { ...fight.bet } : null,
  };
}

function cloneStanding(standing: UndergroundStanding): UndergroundStanding {
  return {
    fighterId: standing.fighterId,
    rating: standing.rating,
    wins: standing.wins,
    losses: standing.losses,
    koWins: standing.koWins,
    koLosses: standing.koLosses,
    streak: standing.streak,
    recent: standing.recent.map((entry) => ({ ...entry })),
  };
}

function clampLimit(limit: number, fallback: number) {
  return Number.isInteger(limit) && limit > 0
    ? Math.min(limit, maxListLimit)
    : fallback;
}

function invalidRequest(message: string) {
  return new UndergroundLocalError("INVALID_REQUEST", message);
}

function isStanding(value: unknown): value is UndergroundStanding {
  return (
    isRecord(value) &&
    typeof value.fighterId === "string" &&
    isFiniteNumber(value.rating) &&
    isCount(value.wins) &&
    isCount(value.losses) &&
    isCount(value.koWins) &&
    isCount(value.koLosses) &&
    value.koWins <= value.wins &&
    value.koLosses <= value.losses &&
    typeof value.streak === "number" &&
    Number.isSafeInteger(value.streak) &&
    Math.abs(value.streak) <= value.wins + value.losses &&
    Array.isArray(value.recent) &&
    value.recent.length <= undergroundRecentBoutLimit &&
    value.recent.every(isStandingBout)
  );
}

function isStandingBout(value: unknown): value is UndergroundStandingBout {
  return (
    isRecord(value) &&
    isPositiveInteger(value.fightNo) &&
    typeof value.opponentId === "string" &&
    (value.result === "W" || value.result === "L") &&
    isMethod(value.method) &&
    isRound(value.round) &&
    isUndergroundOdds(value.odds)
  );
}

// Two different fighters of the roster.
function isMatchupShape(value: unknown): value is UndergroundMatchup {
  return (
    isRecord(value) &&
    isKnownFighter(value.red) &&
    isKnownFighter(value.blue) &&
    value.red !== value.blue
  );
}

function isMatchup(value: unknown): value is UndergroundLocalMatchup {
  if (!isRecord(value) || !isMatchupShape(value)) {
    return false;
  }

  const { odds, ratings, streaks } = value as Record<string, unknown>;

  return (
    isRecord(odds) &&
    isUndergroundOdds(odds.red) &&
    isUndergroundOdds(odds.blue) &&
    isRecord(ratings) &&
    isFiniteNumber(ratings.red) &&
    isFiniteNumber(ratings.blue) &&
    isRecord(streaks) &&
    Number.isSafeInteger(streaks.red) &&
    Number.isSafeInteger(streaks.blue)
  );
}

function isBoutRecord(value: unknown): value is UndergroundLocalBoutRecord {
  return (
    isMatchup(value) && isBoutResult((value as Record<string, unknown>).result)
  );
}

function isKnownFighter(value: unknown): value is string {
  return (
    typeof value === "string" &&
    undergroundRoster.some((fighter) => fighter.id === value)
  );
}

function isBoutResult(value: unknown): value is UndergroundBoutResult {
  if (
    !isRecord(value) ||
    !isCorner(value.winner) ||
    !isMethod(value.method) ||
    !isRound(value.round) ||
    !isFiniteNumber(value.clockMs) ||
    value.clockMs < 0 ||
    value.clockMs > undergroundBoutRules.roundMs ||
    !isFiniteNumber(value.atMs) ||
    value.atMs < 0 ||
    typeof value.lucky !== "boolean"
  ) {
    return false;
  }

  if (value.method === "DECISION") {
    return (
      value.stoppage === null &&
      (value.decision === "UNANIMOUS" || value.decision === "SPLIT") &&
      Array.isArray(value.scorecards) &&
      value.scorecards.length === 3 &&
      value.scorecards.every(
        (card) =>
          isRecord(card) &&
          isFiniteNumber(card.red) &&
          isFiniteNumber(card.blue) &&
          isCorner(card.winner),
      )
    );
  }

  return (
    (value.stoppage === "TEN_COUNT" ||
      value.stoppage === "THREE_KNOCKDOWNS" ||
      value.stoppage === "REFEREE" ||
      value.stoppage === "CORNER") &&
    value.scorecards === null &&
    value.decision === null
  );
}

function isBet(value: unknown): value is UndergroundLocalBet {
  return (
    isRecord(value) &&
    typeof value.betId === "string" &&
    isCorner(value.corner) &&
    isPointString(value.amount) &&
    isUndergroundOdds(value.odds) &&
    (value.status === "WON" || value.status === "LOST") &&
    isPointString(value.payoutAmount)
  );
}

function isFightRecord(value: unknown): value is UndergroundLocalFightRecord {
  return (
    isRecord(value) &&
    typeof value.commandId === "string" &&
    typeof value.fingerprint === "string" &&
    isPositiveInteger(value.fightNo) &&
    typeof value.engineVersion === "string" &&
    typeof value.seed === "string" &&
    value.seed.trim().length > 0 &&
    isTimestamp(value.lockedAt) &&
    isTimestamp(value.startedAt) &&
    isTimestamp(value.finishedAt) &&
    isTimestamp(value.endsAt) &&
    isBoutRecord(value.main) &&
    Array.isArray(value.side) &&
    value.side.every(isBoutRecord) &&
    (value.bet === null || isBet(value.bet))
  );
}

function isCorner(value: unknown): value is UndergroundCorner {
  return value === "RED" || value === "BLUE";
}

function isMethod(value: unknown): value is UndergroundFinishMethod {
  return value === "KO" || value === "TKO" || value === "DECISION";
}

function isRound(value: unknown): value is number {
  return isPositiveInteger(value) && value <= undergroundBoutRules.rounds;
}

function isTimestamp(value: unknown) {
  return typeof value === "string" && Number.isFinite(Date.parse(value));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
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
