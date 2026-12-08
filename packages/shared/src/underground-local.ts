import {
  applyUndergroundBout,
  createUndergroundRandom,
  createUndergroundStandings,
  drawUndergroundMatchups,
  getUndergroundFighter,
  getUndergroundMatchupOdds,
  getUndergroundPayout,
  getUndergroundSlipOdds,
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

// What the screens need from the engine, so the web app reads BK Underground
// through this module alone, and the types that name the shapes this module
// already returns. Fighter stats, traits and twists stay out.
export {
  getUndergroundPayout,
  getUndergroundSlipOdds,
  rankUndergroundStandings,
  undergroundBoutRules,
  undergroundUpsetOdds,
} from "@bk-games/game-engine";
export type {
  UndergroundBout,
  UndergroundBoutEvent,
  UndergroundBoutResult,
  UndergroundBuild,
  UndergroundCorner,
  UndergroundFinishMethod,
  UndergroundFoul,
  UndergroundImpact,
  UndergroundOdds,
  UndergroundRoundStats,
  UndergroundStanding,
  UndergroundStandingBout,
  UndergroundStoppage,
  UndergroundStrike,
  UndergroundStrikeOutcome,
} from "@bk-games/game-engine";

// BK Underground on one device, with no account and no server. The league
// (every fighter's record and rating), the fight nights and the slips live in
// the device document beside the points every game shares. A fight night is
// five bouts at the same time, the first of them the main event; a slip picks
// a winner in one to all five of them and pays the product of their odds only
// if every pick wins. Starting a night checks the slip the way a server
// would, draws a random seed only once the slip is fixed, simulates every
// bout and settles at once; the screen then replays the bouts from the seed,
// and the views below hold the night's results back until the replay is over
// (or the player cuts it short).
//
// The device owns these points: anyone can edit browser storage, so they are
// play money for one player and never move anywhere else.

export const UNDERGROUND_LOCAL_STATE_VERSION = 1;
export const UNDERGROUND_LOCAL_BOUT_COUNT = 5;

export const undergroundLocalRules = {
  minBet: "100",
  maxBet: "6000",
  maxPicks: UNDERGROUND_LOCAL_BOUT_COUNT,
  // The walk-out between the slip and the opening bell.
  prestartMs: 8_000,
  // How long the results stay up after the last bout ends.
  resultMs: 10_000,
} as const;

const keptFightCount = 30;
const defaultBoutListLimit = 15;
const defaultSlipListLimit = 20;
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

// A night open for slips. Bout 1 is the main event.
export type UndergroundLocalFight = {
  fightNo: number;
  bouts: UndergroundLocalMatchup[];
};

export type UndergroundLocalBoutRecord = UndergroundLocalMatchup & {
  result: UndergroundBoutResult;
};

export type UndergroundLocalPickRequest = {
  // The bout's place on the night, from 1.
  boutNo: number;
  corner: UndergroundCorner;
};

export type UndergroundLocalPick = UndergroundLocalPickRequest & {
  // The pick's odds when the slip was placed, in hundredths.
  odds: number;
  hit: boolean;
};

export type UndergroundLocalSlip = {
  slipId: string;
  amount: string;
  // In bout order.
  picks: UndergroundLocalPick[];
  // The combined odds in hundredths, rounded down for display.
  odds: number;
  status: "WON" | "LOST";
  // Points paid back, stake included; "0" for a lost slip.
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
  // The last bout's end.
  finishedAt: string;
  // The results come down and the next night opens; earlier when skipped.
  endsAt: string;
  bouts: UndergroundLocalBoutRecord[];
  slip: UndergroundLocalSlip | null;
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
  // The night the slip was made on; a night already played is refused.
  fightNo: number;
  // Null to watch without betting.
  slip: { amount: string; picks: UndergroundLocalPickRequest[] } | null;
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
  // A fresh random seed, called only after the slip is fixed.
  createSeed: () => string;
  // Winnings on the device whose result is not shown yet, in any game, as
  // a decimal string (see getDeviceLocalHeldWinnings); "0" when left out.
  // The slip may not spend them.
  held?: string;
};

// The winnings of a slip whose outcome is not on screen yet: paid on the
// device when the night starts, but no screen shows them and no game may
// spend them until `until` (epoch ms), when the slip is decided on screen.
export type UndergroundLocalHeldWinnings = {
  // Points, as a decimal string.
  amount: string;
  until: number;
};

export type UndergroundLocalView = {
  nowMs: number;
  walletBalance: string;
  // The night on screen until its results come down. Its bouts and slip are
  // already settled; the screen holds each result until the replay reaches it.
  liveFight: UndergroundLocalFightRecord | null;
  // The night open for slips, once no night is on screen.
  nextFight: UndergroundLocalFight | null;
  // The latest night whose results have come down.
  lastFight: UndergroundLocalFightRecord | null;
  // Records as the screen may show them: a night on screen has not happened yet.
  standings: UndergroundStanding[];
};

// One bout of a finished night, for the results list.
export type UndergroundLocalBoutSummary = {
  fightNo: number;
  boutNo: number;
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

export type UndergroundLocalSlipSummary = Omit<
  UndergroundLocalSlip,
  "picks"
> & {
  fightNo: number;
  settledAt: string;
  picks: (UndergroundLocalPick & { red: string; blue: string })[];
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

type NormalizedSlip = { amount: bigint; picks: UndergroundLocalPickRequest[] };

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
  const { fights } = underground;
  const latest = fights[fights.length - 1] ?? null;
  const liveFight = latest && isOnScreen(latest, nowMs) ? latest : null;
  const lastFight = liveFight ? (fights[fights.length - 2] ?? null) : latest;

  return {
    nowMs,
    walletBalance: context.balance,
    liveFight: liveFight ? cloneFightRecord(liveFight) : null,
    nextFight: liveFight ? null : cloneFight(underground.nextFight),
    lastFight: lastFight ? cloneFightRecord(lastFight) : null,
    standings: (liveFight
      ? standingsBefore(underground.standings, liveFight)
      : underground.standings
    ).map(cloneStanding),
  };
}

// Places the slip (or none, to watch), plays every bout of the open night and
// settles it in one step. The slip may spend the balance less the winnings
// held on any screen (`options.held`). Throws an UndergroundLocalError when
// the slip is refused; a retried command returns the night it already
// played, whatever is held now.
export function startUndergroundLocalFight(
  context: UndergroundLocalContext,
  request: unknown,
  options: UndergroundLocalStartOptions,
): UndergroundLocalContext & { response: UndergroundLocalStartResponse } {
  const { commandId, fightNo, slip, fingerprint } =
    normalizeStartRequest(request);
  const state = context.underground;
  const existing = state.fights.find(
    (record) => record.commandId === commandId,
  );

  if (existing) {
    if (existing.fingerprint !== fingerprint) {
      throw new UndergroundLocalError(
        "IDEMPOTENCY_CONFLICT",
        `Command ${commandId} was reused with a different slip.`,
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
      `Fight ${fightNo} is not open for slips; fight ${fight.fightNo} is.`,
    );
  }

  const balance = BigInt(context.balance);

  if (slip) {
    const minBet = BigInt(undergroundLocalRules.minBet);
    const maxBet = BigInt(undergroundLocalRules.maxBet);
    const held = readHeld(options.held);

    if (slip.amount > balance - held) {
      throw new UndergroundLocalError(
        "INSUFFICIENT_BALANCE",
        `The slip is ${slip.amount.toString()} points, ${describeShortfall(held)}.`,
      );
    }

    if (slip.amount < minBet) {
      throw new UndergroundLocalError(
        "BET_TOO_LOW",
        `Bet amount must be at least ${minBet.toString()}.`,
      );
    }

    if (slip.amount > maxBet) {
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

  const bouts = fight.bouts.map((matchup, index) =>
    playBout(matchup, getBoutSeed(seed, index + 1)),
  );
  const standings = bouts.reduce(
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
  const settledSlip = slip ? settleSlip(fightNo, slip, bouts) : null;
  const startedAtMs = options.nowMs + undergroundLocalRules.prestartMs;
  const finishedAtMs =
    startedAtMs + Math.max(...bouts.map((bout) => bout.result.atMs));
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
    bouts,
    slip: settledSlip,
  };
  const nextFight = bookFight(standings, fightNo + 1, `${seed}:next`);
  const nextBalance =
    balance -
    (slip?.amount ?? BigInt(0)) +
    BigInt(settledSlip?.payoutAmount ?? "0");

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

// Shows the results of the night on screen now, as if its last bout had
// just ended. The night was settled when it started; this only cuts its replay
// short. Returns the same state when that night is not being replayed.
export function revealUndergroundLocalFight(
  state: UndergroundLocalState,
  fightNo: number,
  nowMs: number,
): UndergroundLocalState {
  const latest = state.fights[state.fights.length - 1];

  if (
    !latest ||
    latest.fightNo !== fightNo ||
    nowMs >= getUndergroundLocalRevealAt(latest)
  ) {
    return state;
  }

  return withLatestEndsAt(state, nowMs + undergroundLocalRules.resultMs);
}

// Takes the results of the night on screen down now, so the next night opens.
// Returns the same state while that night is still being replayed, or once
// its results are down.
export function closeUndergroundLocalFight(
  state: UndergroundLocalState,
  fightNo: number,
  nowMs: number,
): UndergroundLocalState {
  const latest = state.fights[state.fights.length - 1];

  if (
    !latest ||
    latest.fightNo !== fightNo ||
    nowMs < getUndergroundLocalRevealAt(latest) ||
    !isOnScreen(latest, nowMs)
  ) {
    return state;
  }

  return withLatestEndsAt(state, nowMs);
}

// When the night's results go up: the end of its last bout, or earlier when
// the player cut the replay short.
export function getUndergroundLocalRevealAt(
  fight: UndergroundLocalFightRecord,
): number {
  return Math.min(
    Date.parse(fight.finishedAt),
    Date.parse(fight.endsAt) - undergroundLocalRules.resultMs,
  );
}

// When the screen may show a slip's outcome: the end of the first bout it
// missed, or of the last bout it picked once every pick has won; at the latest
// when the night's results go up.
export function getUndergroundLocalSlipDecidedAt(
  fight: UndergroundLocalFightRecord,
): number | null {
  if (!fight.slip) {
    return null;
  }

  const startedAtMs = Date.parse(fight.startedAt);
  const ends = fight.slip.picks.map((pick) => ({
    hit: pick.hit,
    atMs: startedAtMs + (fight.bouts[pick.boutNo - 1]?.result.atMs ?? 0),
  }));
  const misses = ends.filter((end) => !end.hit).map((end) => end.atMs);
  const decidedAt =
    misses.length > 0
      ? Math.min(...misses)
      : Math.max(...ends.map((end) => end.atMs));

  return Math.min(decidedAt, getUndergroundLocalRevealAt(fight));
}

// The winnings of the night on screen, if its slip won, held until the slip
// is decided on screen; null when nothing is held. Only the latest night can
// be on screen, as only it is replayed.
export function getUndergroundLocalHeldWinnings(
  state: UndergroundLocalState,
  nowMs: number,
): UndergroundLocalHeldWinnings | null {
  const latest = state.fights[state.fights.length - 1];

  if (!latest || latest.slip?.status !== "WON" || !isOnScreen(latest, nowMs)) {
    return null;
  }

  const decidedAt = getUndergroundLocalSlipDecidedAt(latest);

  return decidedAt !== null && nowMs < decidedAt
    ? { amount: latest.slip.payoutAmount, until: decidedAt }
    : null;
}

// The full timeline of one bout of a played night, for the screen to replay;
// bouts count from 1. Null when this engine would not play it the same way
// (another engine version wrote it), so the screen shows the stored result.
export function replayUndergroundLocalBout(
  fight: UndergroundLocalFightRecord,
  boutNo: number,
): UndergroundBout | null {
  const bout = fight.bouts[boutNo - 1];

  if (
    !bout ||
    !Number.isInteger(boutNo) ||
    fight.engineVersion !== undergroundEngineVersion
  ) {
    return null;
  }

  const replay = simulateUndergroundBout({
    seed: getBoutSeed(fight.seed, boutNo),
    red: getUndergroundFighter(bout.red),
    blue: getUndergroundFighter(bout.blue),
  });

  return replay.result.winner === bout.result.winner &&
    replay.result.method === bout.result.method &&
    replay.result.atMs === bout.result.atMs
    ? replay
    : null;
}

// The nights whose results have come down, newest first, for the history
// screen and its replays.
export function listUndergroundLocalNights(
  state: UndergroundLocalState,
  nowMs: number,
): UndergroundLocalFightRecord[] {
  return state.fights
    .filter((fight) => !isOnScreen(fight, nowMs))
    .reverse()
    .map(cloneFightRecord);
}

// Every bout of the nights whose results have come down, newest first.
export function listUndergroundLocalBouts(
  state: UndergroundLocalState,
  nowMs: number,
  limit = defaultBoutListLimit,
): UndergroundLocalBoutSummary[] {
  const summaries: UndergroundLocalBoutSummary[] = [];
  const maxBouts = clampLimit(limit, defaultBoutListLimit);

  for (let index = state.fights.length - 1; index >= 0; index -= 1) {
    const fight = state.fights[index];

    if (!fight || isOnScreen(fight, nowMs)) {
      continue;
    }

    for (const [boutIndex, bout] of fight.bouts.entries()) {
      const winnerOdds =
        bout.result.winner === "RED" ? bout.odds.red : bout.odds.blue;

      summaries.push({
        fightNo: fight.fightNo,
        boutNo: boutIndex + 1,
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

      if (summaries.length >= maxBouts) {
        return summaries;
      }
    }
  }

  return summaries;
}

// The device's slips, newest first, once each night's results have come down.
export function listUndergroundLocalSlips(
  state: UndergroundLocalState,
  nowMs: number,
  limit = defaultSlipListLimit,
): UndergroundLocalSlipSummary[] {
  const slips: UndergroundLocalSlipSummary[] = [];
  const maxSlips = clampLimit(limit, defaultSlipListLimit);

  for (let index = state.fights.length - 1; index >= 0; index -= 1) {
    const fight = state.fights[index];

    if (!fight?.slip || isOnScreen(fight, nowMs)) {
      continue;
    }

    slips.push({
      ...fight.slip,
      fightNo: fight.fightNo,
      settledAt: fight.finishedAt,
      picks: fight.slip.picks.map((pick) => ({
        ...pick,
        red: fight.bouts[pick.boutNo - 1]?.red ?? "",
        blue: fight.bouts[pick.boutNo - 1]?.blue ?? "",
      })),
    });

    if (slips.length >= maxSlips) {
      break;
    }
  }

  return slips;
}

// Reads a stored league back. Returns null when the value is not one this
// version wrote; a damaged night or standing is dropped rather than the rest,
// and a damaged open night is booked again.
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

  const slip = normalizeSlip(request.slip);

  return {
    commandId,
    fightNo: request.fightNo,
    slip,
    fingerprint: JSON.stringify([
      request.fightNo,
      slip
        ? [
            slip.amount.toString(),
            slip.picks.map((pick) => [pick.boutNo, pick.corner]),
          ]
        : null,
    ]),
  };
}

function normalizeSlip(slip: unknown): NormalizedSlip | null {
  if (slip === null) {
    return null;
  }

  if (!isRecord(slip)) {
    throw invalidRequest("slip must be an object, or null to watch.");
  }

  if (
    typeof slip.amount !== "string" ||
    !new RegExp(`^\\d{1,${maxAmountDigits}}$`).test(slip.amount) ||
    BigInt(slip.amount) <= BigInt(0)
  ) {
    throw invalidRequest("slip.amount must be a positive integer.");
  }

  const { picks } = slip;

  if (
    !Array.isArray(picks) ||
    picks.length === 0 ||
    picks.length > undergroundLocalRules.maxPicks
  ) {
    throw invalidRequest(
      `A slip needs 1 to ${undergroundLocalRules.maxPicks} picks.`,
    );
  }

  const normalized = picks.map((pick, index): UndergroundLocalPickRequest => {
    if (
      !isRecord(pick) ||
      !isPositiveInteger(pick.boutNo) ||
      pick.boutNo > UNDERGROUND_LOCAL_BOUT_COUNT ||
      !isCorner(pick.corner)
    ) {
      throw invalidRequest(
        `picks[${index}] needs a boutNo from 1 to ${UNDERGROUND_LOCAL_BOUT_COUNT} and a corner of RED or BLUE.`,
      );
    }

    return { boutNo: pick.boutNo, corner: pick.corner };
  });

  if (
    new Set(normalized.map((pick) => pick.boutNo)).size !== normalized.length
  ) {
    throw invalidRequest("A slip picks each bout at most once.");
  }

  return {
    amount: BigInt(slip.amount),
    picks: normalized.sort((left, right) => left.boutNo - right.boutNo),
  };
}

// Books the night's bouts, the best-rated pair first as the main event.
function bookFight(
  standings: readonly UndergroundStanding[],
  fightNo: number,
  seed: string,
): UndergroundLocalFight {
  const matchups = drawUndergroundMatchups(
    standings,
    createUndergroundRandom(seed),
    UNDERGROUND_LOCAL_BOUT_COUNT,
  ).map((matchup) => toMatchup(standings, matchup));
  const weight = (matchup: UndergroundLocalMatchup) =>
    matchup.ratings.red + matchup.ratings.blue;

  return {
    fightNo,
    bouts: matchups
      .map((matchup, index) => ({ matchup, index }))
      .sort(
        (left, right) =>
          weight(right.matchup) - weight(left.matchup) ||
          left.index - right.index,
      )
      .map(({ matchup }) => matchup),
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
    Array.isArray(value.bouts) &&
    value.bouts.length === UNDERGROUND_LOCAL_BOUT_COUNT &&
    value.bouts.every(isMatchupShape)
  ) {
    const bouts = value.bouts as UndergroundMatchup[];
    const fighters = bouts.flatMap((matchup) => [matchup.red, matchup.blue]);

    if (new Set(fighters).size === fighters.length) {
      return {
        fightNo,
        bouts: bouts.map((matchup) => toMatchup(standings, matchup)),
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

function settleSlip(
  fightNo: number,
  slip: NormalizedSlip,
  bouts: readonly UndergroundLocalBoutRecord[],
): UndergroundLocalSlip {
  const picks = slip.picks.map((pick): UndergroundLocalPick => {
    const bout = bouts[pick.boutNo - 1] as UndergroundLocalBoutRecord;

    return {
      boutNo: pick.boutNo,
      corner: pick.corner,
      odds: pick.corner === "RED" ? bout.odds.red : bout.odds.blue,
      hit: bout.result.winner === pick.corner,
    };
  });
  const odds = picks.map((pick) => pick.odds);
  const won = picks.every((pick) => pick.hit);

  return {
    slipId: `underground-${fightNo}`,
    amount: slip.amount.toString(),
    picks,
    odds: getUndergroundSlipOdds(odds),
    status: won ? "WON" : "LOST",
    payoutAmount: won
      ? getUndergroundPayout(slip.amount, odds).toString()
      : "0",
  };
}

// The standings as they were before a night: its bouts are taken back out.
function standingsBefore(
  standings: readonly UndergroundStanding[],
  fight: UndergroundLocalFightRecord,
): UndergroundStanding[] {
  return standings.map((standing) => {
    for (const bout of fight.bouts) {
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

function withLatestEndsAt(
  state: UndergroundLocalState,
  endsAtMs: number,
): UndergroundLocalState {
  const latest = state.fights[
    state.fights.length - 1
  ] as UndergroundLocalFightRecord;

  return {
    ...state,
    fights: [
      ...state.fights.slice(0, -1),
      { ...latest, endsAt: new Date(endsAtMs).toISOString() },
    ],
  };
}

function getBoutSeed(seed: string, boutNo: number) {
  return `${seed}:bout:${boutNo}`;
}

function isOnScreen(fight: UndergroundLocalFightRecord, nowMs: number) {
  return nowMs < Date.parse(fight.endsAt);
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

// Why a slip is more than the wallet can spend.
function describeShortfall(held: bigint) {
  return held > BigInt(0)
    ? `more than the wallet can spend while ${held.toString()} of its points are winnings held until their result is shown`
    : "more than the wallet holds";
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
  return { fightNo: fight.fightNo, bouts: fight.bouts.map(cloneMatchup) };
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

function cloneSlip(slip: UndergroundLocalSlip): UndergroundLocalSlip {
  return {
    slipId: slip.slipId,
    amount: slip.amount,
    picks: slip.picks.map((pick) => ({
      boutNo: pick.boutNo,
      corner: pick.corner,
      odds: pick.odds,
      hit: pick.hit,
    })),
    odds: slip.odds,
    status: slip.status,
    payoutAmount: slip.payoutAmount,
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
    bouts: fight.bouts.map(cloneBoutRecord),
    slip: fight.slip ? cloneSlip(fight.slip) : null,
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

function isSlip(
  value: unknown,
  boutCount: number,
): value is UndergroundLocalSlip {
  if (
    !isRecord(value) ||
    typeof value.slipId !== "string" ||
    !isPointString(value.amount) ||
    !isPositiveInteger(value.odds) ||
    (value.status !== "WON" && value.status !== "LOST") ||
    !isPointString(value.payoutAmount) ||
    !Array.isArray(value.picks) ||
    value.picks.length === 0 ||
    value.picks.length > boutCount
  ) {
    return false;
  }

  const picks = value.picks as unknown[];

  return (
    picks.every(
      (pick) =>
        isRecord(pick) &&
        isPositiveInteger(pick.boutNo) &&
        pick.boutNo <= boutCount &&
        isCorner(pick.corner) &&
        isUndergroundOdds(pick.odds) &&
        typeof pick.hit === "boolean",
    ) &&
    new Set(picks.map((pick) => (pick as { boutNo: number }).boutNo)).size ===
      picks.length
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
    Array.isArray(value.bouts) &&
    value.bouts.length > 0 &&
    value.bouts.length <= UNDERGROUND_LOCAL_BOUT_COUNT &&
    value.bouts.every(isBoutRecord) &&
    (value.slip === null || isSlip(value.slip, value.bouts.length))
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
