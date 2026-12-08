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
import {
  RACING_RECORD_RECENT_COUNT,
  addRacingRaceToRecords,
  buildRacingMarketOddsBoard,
  createRacingHorseRecord,
  getRacingDistanceBand,
  getRacingMarketChances,
  getRacingPreseasonRecords,
  parseRacingStableRecords,
  type RacingHorseRecord,
  type RacingStableRecords,
} from "./racing-form.js";
import type { RacingSimulationFinalEntry } from "./racing-simulation.js";
import type {
  RacingSoloConfig,
  RacingSoloErrorCode,
  RacingSoloRaceSnapshot,
  RacingSoloSimulationConfig,
  RacingSoloStartRequest,
  RacingSoloStartResponse,
  RacingSoloStateResponse,
  RacingSoloTicketSnapshot,
} from "./racing-solo.js";
import {
  getRacingStableHorse,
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
import {
  RACING_TIPSTERS,
  RACING_TIPSTER_RECORD_RACE_COUNT,
  getRacingTips,
  getRacingTipster,
  isRacingTipsterId,
  scoreRacingTipsters,
  type RacingScoredRace,
  type RacingTip,
  type RacingTipster,
  type RacingTipsterId,
  type RacingTipsterRecord,
} from "./racing-tipsters.js";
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
// reward, the race history and the horses' records live in the browser. Each
// race runs from a race card: six of the stable's forty horses (see
// racing-card.ts), at odds the crowd sets from their records (racing-form.ts).
//
// A race's result comes from a random seed drawn when the race first needs
// one: when its tickets are fixed, or earlier, when a tipster's pick for it is
// bought, because a pick reads the result (racing-tipsters.ts). Either way the
// odds are set before the seed exists. A start checks the slip like the server
// does, sells every ticket at the card's odds, settles with the shared ticket
// rules, and answers in the HTTP API's shapes plus the card, so the race
// screen replays the race exactly.
//
// The device owns these points: anyone can edit browser storage, so they are
// play money for one player and never move anywhere else.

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
const maxCommandIdLength = 128;
const maxSeedLength = 256;
const maxAmountDigits = 18;
// Korea has no daylight saving, so its date is UTC+9 all year.
const koreaUtcOffsetMs = 9 * 60 * 60 * 1000;
const historyTableId = "solo";

export type RacingLocalTicketSnapshot = RacingSoloTicketSnapshot & {
  // The odds the ticket was sold at, over RACING_ODDS_DENOMINATOR. Missing on
  // tickets from before race cards, which paid fixed odds.
  oddsNumerator?: number;
};

// A horse's record as a card shows it, at the race's distance band.
export type RacingLocalEntryForm = {
  starts: number;
  wins: number;
  // Every finishing rank added up, for the average.
  rankTotal: number;
  bandStarts: number;
  bandRankTotal: number;
  // Newest first, at most RACING_RECORD_RECENT_COUNT.
  recent: Array<{ rank: number; distanceM: number }>;
};

export type RacingLocalRaceCardEntry = {
  number: number;
  style: RacingRunningStyle;
  condition: RacingCardCondition;
  // The win odds on the card, over RACING_ODDS_DENOMINATOR.
  winOddsNumerator: number;
  // The horse's record before the race. Missing on races from before
  // records.
  form?: RacingLocalEntryForm;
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
  // Every tipster's pick for the race. Missing on races from before
  // tipsters.
  tips?: RacingLocalRaceTip[];
};

// A tipster's pick, kept with its race to score the tipster.
export type RacingLocalRaceTip = RacingTip & {
  // Set when the player bought the pick before the race.
  purchase?: { commandId: string; price: string };
};

export type RacingLocalTipPurchase = {
  // The buy command, so a retried buy returns the pick instead of charging
  // again.
  commandId: string;
  tipsterId: RacingTipsterId;
  price: string;
  boughtAt: string;
};

// The next race, once a pick for it has been bought: the seed drawn then,
// which the race runs from, and the picks bought.
export type RacingLocalNextRace = {
  raceNo: number;
  seed: string;
  // Oldest first.
  purchases: RacingLocalTipPurchase[];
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
  // Every stable horse's record: the pre-season, then this device's races.
  records: RacingStableRecords;
  nextRace: RacingLocalNextRace | null;
};

export type RacingLocalDailyReward = {
  amount: string;
  // The Korea-time date the reward is for.
  date: string;
  claimedToday: boolean;
};

export type RacingLocalStartOptions = {
  nowMs: number;
  // A fresh random seed, called once the tickets are fixed unless a bought
  // pick has already drawn the race's seed.
  createSeed: () => string;
  // A unique id for the new race.
  createRaceId: () => string;
  // The countdown to the gates opening; standard when left out. It only times
  // the race, so a retried start returns the stored race with its own.
  countdown?: RacingLocalCountdown;
  // Winnings on the device whose result is not shown yet, in any game, as
  // a decimal string (see getDeviceLocalHeldWinnings); "0" when left out.
  // The tickets may not spend them.
  held?: string;
};

// The winnings of races whose result is not on screen yet: paid on the
// device at the start, but no screen shows them and no game may spend them
// until each race's last horse crosses the line. `until` (epoch ms) is the
// first of those finishes, when the amount drops.
export type RacingLocalHeldWinnings = {
  // Points, as a decimal string.
  amount: string;
  until: number;
};

export type RacingLocalStartRequest = RacingSoloStartRequest & {
  // The race whose card the tickets were picked from.
  raceNo: number;
};

// A horse on the next race's card as the player sees it: never its stats,
// its day or its form, only its record and the crowd's chance.
export type RacingLocalCardEntryView = RacingHorseSnapshot & {
  style: RacingRunningStyle;
  // The crowd's chance to win, which the card's odds come from.
  marketChance: number;
  form: RacingLocalEntryForm;
};

export type RacingLocalCardView = {
  raceNo: number;
  distanceM: number;
  pace: RacingCardPace;
  // In number order.
  entries: RacingLocalCardEntryView[];
};

export type RacingLocalTipsterView = RacingTipster & {
  // Over this device's last finished races.
  record: RacingTipsterRecord;
  // The pick for the next race, once bought.
  tip: RacingTip | null;
};

export type RacingLocalStateResponse = Omit<
  RacingSoloStateResponse,
  "currentRace"
> & {
  // The next race's card; `horses` is its lineup.
  card: RacingLocalCardView;
  tipsters: RacingLocalTipsterView[];
  currentRace: RacingLocalRaceSnapshot | null;
};

export type RacingLocalBuyTipRequest = {
  commandId: string;
  // The race whose card the pick is for.
  raceNo: number;
  tipsterId: RacingTipsterId;
};

export type RacingLocalBuyTipOptions = {
  nowMs: number;
  // A fresh random seed, called only when the race has none yet.
  createSeed: () => string;
  // Winnings on the device whose result is not shown yet, in any game, as
  // a decimal string (see getDeviceLocalHeldWinnings); "0" when left out.
  // The pick may not spend them.
  held?: string;
};

export type RacingLocalBuyTipResponse = {
  serverNowMs: number;
  walletBalance: string;
  // True when the pick was bought before: nothing was charged again.
  replayed: boolean;
  tip: RacingTip;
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

// The odds of a card the player sees, as the race sells them.
export function buildRacingLocalOddsBoard(
  card: Pick<RacingLocalCardView, "entries">,
  payoutRateBps: number,
): RacingCardOddsBoard {
  return buildRacingCardOddsBoard(
    {
      entries: card.entries.map((entry) => ({
        number: entry.number,
        winProbability: entry.marketChance,
      })),
    },
    payoutRateBps,
  );
}

function getLineup(card: RacingCard): RacingHorseSnapshot[] {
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
    records: getRacingPreseasonRecords(),
    nextRace: null,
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
  const card = buildRacingCard(state.nextRaceNo);

  return {
    serverNowMs: nowMs,
    config: getRacingLocalConfig(),
    horses: getLineup(card),
    card: getCardView(card, state.records),
    tipsters: getTipsterViews(state, card, nowMs),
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

// The winnings of the races still running on screen, the sum of their
// winning tickets, each race's held until its own last horse crosses the
// line; `until` is the first of those finishes. Null when nothing is held.
// A screen starts the next race only once its race is over, but a second tab
// can start one while the first still runs, and a quick countdown or a
// shorter race can finish first; so every race counts by its own finish, as
// the race history does.
export function getRacingLocalHeldWinnings(
  state: Pick<RacingLocalState, "races">,
  nowMs: number,
): RacingLocalHeldWinnings | null {
  let amount = BigInt(0);
  let until: number | null = null;

  for (const { race } of state.races) {
    const finishedAtMs = race.finishedAt ? Date.parse(race.finishedAt) : NaN;

    if (
      race.status !== "SETTLED" ||
      !Number.isFinite(finishedAtMs) ||
      nowMs >= finishedAtMs
    ) {
      continue;
    }

    const won = race.tickets.reduce(
      (total, ticket) =>
        ticket.status === "WON" ? total + BigInt(ticket.payoutAmount) : total,
      BigInt(0),
    );

    if (won > BigInt(0)) {
      amount += won;
      until = until === null ? finishedAtMs : Math.min(until, finishedAtMs);
    }
  }

  return until === null ? null : { amount: amount.toString(), until };
}

// Places the slip, runs the race and settles it in one step. The slip may
// spend the balance less the winnings held on any screen (`options.held`).
// Throws a RacingLocalError with the HTTP API's error codes, or
// RACE_CARD_CHANGED, when the slip is refused; a retried start returns the
// race it made, whatever is held now.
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
  const held = readHeld(options.held);

  if (totalStake > balance - held) {
    throw new RacingLocalError(
      "INSUFFICIENT_BALANCE",
      `The tickets total ${totalStake.toString()} points, ${describeShortfall(held)}.`,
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

  // Every ticket is sold at the crowd's odds, set before the race's seed
  // exists.
  const card = buildRacingCard(raceNo);
  const { oddsBoard } = buildRacingMarketOddsBoard(
    card,
    state.records,
    localConfig.payoutRateBps,
  );
  const cardTickets: CardTicket[] = tickets.map((ticket) => ({
    ...ticket,
    oddsNumerator: requireOdds(oddsBoard, ticket.betType, ticket.entryNumbers),
  }));
  const raceId = options.createRaceId();
  const lockedAt = new Date(options.nowMs).toISOString();
  const entries: RacingRaceEntrySnapshot[] = getLineup(card).map((horse) => ({
    ...horse,
    raceEntryId: `${raceId}-entry-${horse.number}`,
    gateNo: horse.number,
    lane: horse.number,
    finalRank: null,
    finishedAtMs: null,
  }));
  // A bought pick has drawn the seed already; otherwise it is drawn now.
  const nextRace = state.nextRace?.raceNo === raceNo ? state.nextRace : null;
  const seed = nextRace?.seed ?? options.createSeed();
  const final = drawCardResult(
    card,
    seed,
    (number) => `${raceId}-entry-${number}`,
  );
  const entryById = new Map(entries.map((entry) => [entry.raceEntryId, entry]));
  const finishOrder = getFinishOrder(
    final.map((entry) => ({
      number: entryById.get(entry.raceEntryId)?.number ?? 0,
      finalRank: entry.finalRank,
    })),
  );
  const purchaseByTipster = new Map(
    (nextRace?.purchases ?? []).map((purchase) => [
      purchase.tipsterId,
      purchase,
    ]),
  );
  const tips = getRacingTips({
    card,
    records: state.records,
    seed,
    finishOrder,
  }).map((tip): RacingLocalRaceTip => {
    const purchase = purchaseByTipster.get(tip.tipsterId);

    return purchase
      ? {
          ...tip,
          purchase: { commandId: purchase.commandId, price: purchase.price },
        }
      : tip;
  });
  const race = buildSettledRace({
    raceId,
    raceNo,
    lockedAt,
    simulation: {
      ...localConfig.simulation,
      prestartMs: getCountdownMs(options.countdown),
    },
    card,
    oddsBoard,
    records: state.records,
    entries,
    tickets: cardTickets,
    tips,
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
    records: addRacingRaceToRecords(state.records, {
      raceNo,
      distanceM: card.distanceM,
      results: final.map((entry) => ({
        horseId: entryById.get(entry.raceEntryId)?.horseId ?? "",
        rank: entry.finalRank,
      })),
    }),
    nextRace: null,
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

// Sells a tipster's pick for the next race. The first pick bought for a race
// draws the race's seed, so the pick can read its result; the race then runs
// from that seed. A pick already bought is returned without charging again,
// whatever is held now; a new one may spend the balance less the winnings
// held on any screen (`options.held`). Throws a RacingLocalError with the
// HTTP API's error codes, or RACE_CARD_CHANGED, when the purchase is refused.
export function buyRacingLocalTip(
  state: RacingLocalState,
  request: unknown,
  options: RacingLocalBuyTipOptions,
): { state: RacingLocalState; response: RacingLocalBuyTipResponse } {
  const { commandId, raceNo, tipster } = normalizeBuyTipRequest(request);
  const bought = findTipPurchase(state, commandId);

  if (bought) {
    if (bought.raceNo !== raceNo || bought.tip.tipsterId !== tipster.id) {
      throw new RacingLocalError(
        "IDEMPOTENCY_CONFLICT",
        `Command ${commandId} was reused for another pick.`,
      );
    }

    return {
      state,
      response: {
        serverNowMs: options.nowMs,
        walletBalance: state.balance,
        replayed: true,
        tip: bought.tip,
      },
    };
  }

  if (raceNo !== state.nextRaceNo) {
    throw new RacingLocalError(
      "RACE_CARD_CHANGED",
      `The pick was asked for race ${raceNo}; the next race is ${state.nextRaceNo}.`,
    );
  }

  const card = buildRacingCard(raceNo);
  const nextRace = state.nextRace?.raceNo === raceNo ? state.nextRace : null;

  if (
    nextRace?.purchases.some((purchase) => purchase.tipsterId === tipster.id)
  ) {
    return {
      state,
      response: {
        serverNowMs: options.nowMs,
        walletBalance: state.balance,
        replayed: true,
        tip: requireTip(
          getRaceTips(card, state.records, nextRace.seed),
          tipster.id,
        ),
      },
    };
  }

  const balance = BigInt(state.balance);
  const price = BigInt(tipster.price);
  const held = readHeld(options.held);

  if (price > balance - held) {
    throw new RacingLocalError(
      "INSUFFICIENT_BALANCE",
      `The pick costs ${tipster.price} points, ${describeShortfall(held)}.`,
    );
  }

  const seed = nextRace?.seed ?? options.createSeed();
  const tip = requireTip(getRaceTips(card, state.records, seed), tipster.id);
  const nextState: RacingLocalState = {
    ...state,
    balance: (balance - price).toString(),
    nextRace: {
      raceNo,
      seed,
      purchases: [
        ...(nextRace?.purchases ?? []).map((purchase) => ({ ...purchase })),
        {
          commandId,
          tipsterId: tipster.id,
          price: tipster.price,
          boughtAt: new Date(options.nowMs).toISOString(),
        },
      ],
    },
  };

  return {
    state: nextState,
    response: {
      serverNowMs: options.nowMs,
      walletBalance: nextState.balance,
      replayed: false,
      tip,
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

    if (!race || !isRaceFinished(race, nowMs)) {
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
  const nextRaceNo = Math.max(value.nextRaceNo, lastRaceNo + 1);

  return {
    version: RACING_LOCAL_STATE_VERSION,
    balance: BigInt(value.balance).toString(),
    lastDailyRewardDate: value.lastDailyRewardDate,
    nextRaceNo,
    races,
    // A device from before records starts from the pre-season and the races
    // it kept.
    records: parseRacingStableRecords(value.records) ?? rebuildRecords(races),
    nextRace: parseNextRace(value.nextRace, nextRaceNo),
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

function normalizeBuyTipRequest(request: unknown) {
  if (!isRecord(request)) {
    throw invalidRequest("The pick request must be an object.");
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

  const tipster =
    typeof request.tipsterId === "string"
      ? getRacingTipster(request.tipsterId)
      : null;

  if (!tipster) {
    throw invalidRequest(`Unknown tipster ${String(request.tipsterId)}.`);
  }

  return { commandId, raceNo, tipster };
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
  card: RacingCard;
  oddsBoard: RacingCardOddsBoard;
  // The horses' records before the race.
  records: RacingStableRecords;
  entries: RacingRaceEntrySnapshot[];
  tickets: CardTicket[];
  tips: RacingLocalRaceTip[];
  draw: { seed: string; final: RacingSimulationFinalEntry[] };
}): RacingLocalRaceSnapshot {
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
        form: getEntryForm(input.records[entry.horseId], input.card.distanceM),
      })),
    },
    tips: input.tips,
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

// The race's last horse has crossed the line.
function isRaceFinished(race: RacingLocalRaceSnapshot, nowMs: number) {
  const finishedAtMs = race.finishedAt ? Date.parse(race.finishedAt) : NaN;

  return race.status === "SETTLED" && finishedAtMs <= nowMs;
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
            entries: race.card.entries.map((entry) => ({
              ...entry,
              ...(entry.form ? { form: cloneEntryForm(entry.form) } : {}),
            })),
          },
        }
      : {}),
    ...(race.tips ? { tips: race.tips.map(cloneRaceTip) } : {}),
  };
}

function cloneEntryForm(form: RacingLocalEntryForm): RacingLocalEntryForm {
  return { ...form, recent: form.recent.map((run) => ({ ...run })) };
}

function cloneRaceTip(tip: RacingLocalRaceTip): RacingLocalRaceTip {
  return {
    ...tip,
    entryNumbers: [...tip.entryNumbers],
    ...(tip.purchase ? { purchase: { ...tip.purchase } } : {}),
  };
}

// A horse's record before a race, at the race's distance band.
function getEntryForm(
  record: RacingHorseRecord | undefined,
  distanceM: number,
): RacingLocalEntryForm {
  const horseRecord = record ?? createRacingHorseRecord();
  const band = horseRecord.bands[getRacingDistanceBand(distanceM)];

  return {
    starts: horseRecord.starts,
    wins: horseRecord.wins,
    rankTotal: horseRecord.rankTotal,
    bandStarts: band.starts,
    bandRankTotal: band.rankTotal,
    recent: horseRecord.recent.map((run) => ({
      rank: run.rank,
      distanceM: run.distanceM,
    })),
  };
}

function getCardView(
  card: RacingCard,
  records: RacingStableRecords,
): RacingLocalCardView {
  const chances = getRacingMarketChances(
    card.entries.map((entry) => entry.horseId),
    records,
    card.distanceM,
  );

  return {
    raceNo: card.raceNo,
    distanceM: card.distanceM,
    pace: card.pace,
    entries: card.entries.map((entry, index) => ({
      horseId: entry.horseId,
      name: entry.name,
      silkColor: entry.silkColor,
      number: entry.number,
      style: entry.style,
      marketChance: chances[index] as number,
      form: getEntryForm(records[entry.horseId], card.distanceM),
    })),
  };
}

// The tipsters as the next race's card offers them: their records over this
// device's finished races, and the picks bought for the race.
function getTipsterViews(
  state: RacingLocalState,
  card: RacingCard,
  nowMs: number,
): RacingLocalTipsterView[] {
  const scored: RacingScoredRace[] = [];

  for (
    let index = state.races.length - 1;
    index >= 0 && scored.length < RACING_TIPSTER_RECORD_RACE_COUNT;
    index -= 1
  ) {
    const race = state.races[index]?.race;

    // A race on screen counts once its last horse has crossed the line.
    if (race?.tips && isRaceFinished(race, nowMs)) {
      scored.push({
        finishOrder: getFinishOrder(
          race.entries.map((entry) => ({
            number: entry.number,
            finalRank: entry.finalRank ?? race.entries.length,
          })),
        ),
        tips: race.tips,
      });
    }
  }

  const records = scoreRacingTipsters(scored);
  const nextRace =
    state.nextRace?.raceNo === card.raceNo ? state.nextRace : null;
  const boughtIds = new Set(
    nextRace?.purchases.map((purchase) => purchase.tipsterId) ?? [],
  );
  const tips = nextRace ? getRaceTips(card, state.records, nextRace.seed) : [];

  return RACING_TIPSTERS.map((tipster) => ({
    ...tipster,
    record: records.find(
      (record) => record.tipsterId === tipster.id,
    ) as RacingTipsterRecord,
    tip: boughtIds.has(tipster.id)
      ? (tips.find((tip) => tip.tipsterId === tipster.id) ?? null)
      : null,
  }));
}

// Every tipster's pick for a race, from its seed.
function getRaceTips(
  card: RacingCard,
  records: RacingStableRecords,
  seed: string,
) {
  const final = drawCardResult(card, seed, String);

  return getRacingTips({
    card,
    records,
    seed,
    finishOrder: getFinishOrder(
      final.map((entry) => ({
        number: Number(entry.raceEntryId),
        finalRank: entry.finalRank,
      })),
    ),
  });
}

function requireTip(tips: RacingTip[], tipsterId: RacingTipsterId) {
  const tip = tips.find((candidate) => candidate.tipsterId === tipsterId);

  if (!tip) {
    throw invalidRequest(`Unknown tipster ${tipsterId}.`);
  }

  return tip;
}

// The pick a buy command bought, in the next race or a kept one.
function findTipPurchase(state: RacingLocalState, commandId: string) {
  const nextRace = state.nextRace;

  if (
    nextRace?.raceNo === state.nextRaceNo &&
    nextRace.purchases.some((purchase) => purchase.commandId === commandId)
  ) {
    const purchase = nextRace.purchases.find(
      (candidate) => candidate.commandId === commandId,
    ) as RacingLocalTipPurchase;

    return {
      raceNo: nextRace.raceNo,
      tip: requireTip(
        getRaceTips(
          buildRacingCard(nextRace.raceNo),
          state.records,
          nextRace.seed,
        ),
        purchase.tipsterId,
      ),
    };
  }

  for (const { race } of state.races) {
    const tip = race.tips?.find(
      (candidate) => candidate.purchase?.commandId === commandId,
    );

    if (tip) {
      return {
        raceNo: race.raceNo,
        tip: {
          tipsterId: tip.tipsterId,
          entryNumbers: [...tip.entryNumbers],
          line: tip.line,
        },
      };
    }
  }

  return null;
}

// The card's result from a seed. The draw depends only on the seed and the
// card, so every caller gets the same result.
function drawCardResult(
  card: RacingCard,
  seed: string,
  getEntryId: (number: number) => string,
) {
  return drawRacingCardRaceResult({
    seed,
    distanceM: card.distanceM,
    entries: card.entries.map((entry) => ({
      raceEntryId: getEntryId(entry.number),
      number: entry.number,
      strength: entry.winProbability,
    })),
  });
}

// Entry numbers, winner first.
function getFinishOrder(
  entries: ReadonlyArray<{ number: number; finalRank: number }>,
) {
  return entries
    .slice()
    .sort((left, right) => left.finalRank - right.finalRank)
    .map((entry) => entry.number);
}

// The pre-season, then the kept races run from cards.
function rebuildRecords(races: RacingLocalRaceRecord[]) {
  let records = getRacingPreseasonRecords();

  for (const { race } of races) {
    const results = race.entries.flatMap((entry) =>
      entry.finalRank !== null && getRacingStableHorse(entry.horseId)
        ? [{ horseId: entry.horseId, rank: entry.finalRank }]
        : [],
    );

    if (
      race.card &&
      race.status === "SETTLED" &&
      results.length === race.entries.length
    ) {
      records = addRacingRaceToRecords(records, {
        raceNo: race.raceNo,
        distanceM: race.distanceM,
        results,
      });
    }
  }

  return records;
}

// The stored next race, when it is still the next race and whole.
function parseNextRace(
  value: unknown,
  nextRaceNo: number,
): RacingLocalNextRace | null {
  if (
    !isRecord(value) ||
    value.raceNo !== nextRaceNo ||
    typeof value.seed !== "string" ||
    value.seed.length === 0 ||
    value.seed.length > maxSeedLength ||
    !Array.isArray(value.purchases)
  ) {
    return null;
  }

  const purchases: RacingLocalTipPurchase[] = [];

  for (const purchase of value.purchases as unknown[]) {
    if (
      !isRecord(purchase) ||
      typeof purchase.commandId !== "string" ||
      purchase.commandId.length === 0 ||
      purchase.commandId.length > maxCommandIdLength ||
      !isRacingTipsterId(purchase.tipsterId) ||
      !isPointString(purchase.price) ||
      typeof purchase.boughtAt !== "string" ||
      purchases.some(
        (other) =>
          other.tipsterId === purchase.tipsterId ||
          other.commandId === purchase.commandId,
      )
    ) {
      return null;
    }

    purchases.push({
      commandId: purchase.commandId,
      tipsterId: purchase.tipsterId,
      price: purchase.price,
      boughtAt: purchase.boughtAt,
    });
  }

  return { raceNo: nextRaceNo, seed: value.seed, purchases };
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
    (value.card === undefined || isCardSnapshot(value.card, value.entries)) &&
    (value.tips === undefined || isRaceTips(value.tips, value.entries.length))
  );
}

function isRaceTips(value: unknown, fieldSize: number) {
  if (!Array.isArray(value)) {
    return false;
  }

  const tipsterIds = new Set<unknown>();

  return value.every((tip: unknown) => {
    if (
      !isRecord(tip) ||
      !isRacingTipsterId(tip.tipsterId) ||
      tipsterIds.has(tip.tipsterId) ||
      !Array.isArray(tip.entryNumbers) ||
      tip.entryNumbers.length !== 3 ||
      new Set(tip.entryNumbers).size !== 3 ||
      !tip.entryNumbers.every(
        (number: unknown) => isPositiveInteger(number) && number <= fieldSize,
      ) ||
      typeof tip.line !== "string" ||
      !(
        tip.purchase === undefined ||
        (isRecord(tip.purchase) &&
          typeof tip.purchase.commandId === "string" &&
          tip.purchase.commandId.length > 0 &&
          isPointString(tip.purchase.price))
      )
    ) {
      return false;
    }

    tipsterIds.add(tip.tipsterId);

    return true;
  });
}

function isEntryForm(value: unknown) {
  return (
    isRecord(value) &&
    isCount(value.starts) &&
    isCount(value.wins) &&
    isCount(value.rankTotal) &&
    isCount(value.bandStarts) &&
    isCount(value.bandRankTotal) &&
    value.wins <= value.starts &&
    value.rankTotal >= value.starts &&
    value.rankTotal <= value.starts * RACING_CARD_FIELD_SIZE &&
    value.bandStarts <= value.starts &&
    value.bandRankTotal >= value.bandStarts &&
    value.bandRankTotal <= value.bandStarts * RACING_CARD_FIELD_SIZE &&
    Array.isArray(value.recent) &&
    value.recent.length <= RACING_RECORD_RECENT_COUNT &&
    value.recent.length <= value.starts &&
    value.recent.every(
      (run: unknown) =>
        isRecord(run) &&
        isPositiveInteger(run.rank) &&
        run.rank <= RACING_CARD_FIELD_SIZE &&
        isPositiveNumber(run.distanceM),
    )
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
        isPositiveInteger(entry.winOddsNumerator) &&
        (entry.form === undefined || isEntryForm(entry.form)),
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

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isPositiveNumber(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function isPointString(value: unknown): value is string {
  return typeof value === "string" && /^\d{1,30}$/.test(value);
}

// Winnings held until their result is shown, as a start's or a pick's
// options carry them.
function readHeld(value: string | undefined) {
  if (value === undefined) {
    return BigInt(0);
  }

  if (!isPointString(value)) {
    throw new Error("held must be a whole number of points as a string.");
  }

  return BigInt(value);
}

// Why a slip or a pick is more than the wallet can spend.
function describeShortfall(held: bigint) {
  return held > BigInt(0)
    ? `more than the wallet can spend while ${held.toString()} of its points are winnings held until their result is shown`
    : "more than the wallet holds";
}
