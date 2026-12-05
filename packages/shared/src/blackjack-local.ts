import {
  createDeck,
  evaluateHand,
  getAvailablePlayerActions,
  shouldDealerHit,
  shuffleDeck,
  type BlackjackCard,
  type BlackjackHandEvaluation,
  type RandomSource,
} from "@bk-games/game-engine";

import type {
  BlackjackCardEventTarget,
  BlackjackCardSnapshot,
  BlackjackHandOutcome,
  BlackjackHandOutcomeReason,
  BlackjackHandSnapshot,
  BlackjackHandStatus,
  BlackjackPlayerAction,
  BlackjackSeatSnapshot,
  BlackjackSeatStatus,
  BlackjackSocketErrorCode,
  BlackjackTableEventPayload,
  BlackjackTablePhase,
  BlackjackTableState,
  BlackjackWalletUpdatedPayload,
} from "./socket-events.js";

// Blackjack on one device, with no account and no server. The table plays the
// server's main-table rules with the shared game engine: six decks shuffled
// fresh every round, dealer stands on soft 17, blackjack pays 3:2, late
// surrender, split up to four hands, no insurance. Every command answers with
// the socket contract's table snapshots, in the order and at the pace the
// server would have sent them, so the table screen replays a device round
// exactly like a server one.
//
// The dealing and the dealer's turn run inside the command that starts them,
// so the stored table only ever rests between rounds or on a player decision;
// closing the page mid-animation never leaves a round half dealt.
//
// The device owns these points: anyone can edit browser storage, so they are
// play money for one player and never move anywhere else.

export const BLACKJACK_LOCAL_STATE_VERSION = 1;
export const BLACKJACK_LOCAL_TABLE_ID = "main";
export const BLACKJACK_LOCAL_PLAYER = {
  userId: "local-player",
  nickname: "Player",
} as const;
// The server table's pacing: one initial card every 650 ms, one dealer step
// every 750 ms.
export const BLACKJACK_LOCAL_DEALING_STEP_MS = 650;
export const BLACKJACK_LOCAL_DEALER_STEP_MS = 750;

const rules = {
  maxSeats: 7,
  maxSeatsPerUser: 7,
  minInitialBet: BigInt(100),
  maxInitialBet: BigInt(6000),
  maxTotalBetPerSeat: BigInt(24000),
  maxTotalBetPerUser: BigInt(42000),
  deckCount: 6,
  dealerHitsSoft17: false,
  doubleAllowed: true,
  splitAllowed: true,
  doubleAfterSplitAllowed: false,
  allowTenValueSplit: true,
  maxSplitHands: 4,
  resplitAcesAllowed: false,
  hitSplitAcesAllowed: false,
  surrenderAllowed: true,
  blackjackPayoutNumerator: BigInt(3),
  blackjackPayoutDenominator: BigInt(2),
} as const;

const keptCommandIdCount = 32;
const maxCommandIdLength = 128;
const maxAmountDigits = 18;
const systemActor = "system";
const dealerActor = "dealer";
const cardRanks = [
  "A",
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
  "10",
  "J",
  "Q",
  "K",
] as const;
const suitCodes = {
  clubs: "C",
  diamonds: "D",
  hearts: "H",
  spades: "S",
} as const;
const storedHandStatuses: readonly BlackjackHandStatus[] = [
  "PLAYING",
  "STOOD",
  "DOUBLED",
  "SURRENDERED",
  "BUSTED",
  "BLACKJACK",
];

// A card as stored on the device: rank then suit letter, like "10H" or "AS".
type CardCode = string;

export type BlackjackLocalHand = {
  handNo: number;
  cards: CardCode[];
  status: BlackjackHandStatus;
  betAmount: string;
  isSplitHand: boolean;
  isSplitAces: boolean;
  doubleCommandId: string | null;
  splitCommandId: string | null;
};

export type BlackjackLocalSeat = {
  seatNo: number;
  status: BlackjackSeatStatus;
  bet: { amount: string; commandId: string } | null;
  hands: BlackjackLocalHand[] | null;
};

export type BlackjackLocalRound = {
  roundId: string;
  currentTurnSeatNo: number | null;
  currentTurnHandNo: number | null;
  dealerCards: CardCode[];
  dealerHoleCardRevealed: boolean;
  // The rest of this round's shoe, next card first.
  shoe: CardCode[];
};

export type BlackjackLocalState = {
  version: typeof BLACKJACK_LOCAL_STATE_VERSION;
  // Always a resting phase: between rounds, or waiting on a player decision.
  phase: "WAITING" | "WAITING_BETS" | "PLAYER_TURNS";
  seats: BlackjackLocalSeat[];
  round: BlackjackLocalRound | null;
  // Recent command ids, so a retried command changes nothing.
  recentCommandIds: string[];
  stateVersion: number;
  updatedAt: string;
};

// One table update for the screen, due at `atMs`.
export type BlackjackLocalStep = {
  atMs: number;
  state: BlackjackTableState;
  event: BlackjackTableEventPayload | null;
  walletUpdates: BlackjackWalletUpdatedPayload[];
};

export type BlackjackLocalContext = {
  // Device points, as a decimal string.
  balance: string;
  table: BlackjackLocalState;
};

export type BlackjackLocalResult = BlackjackLocalContext & {
  // Empty when the command was a retry of one already applied.
  steps: BlackjackLocalStep[];
};

export type BlackjackLocalOptions = {
  nowMs: number;
  // A unique id for a new round or ledger line.
  createId: () => string;
  // Shuffles the fresh shoe; tests can stack it instead with `createShoe`.
  random?: RandomSource;
  createShoe?: () => BlackjackCard[];
};

export class BlackjackLocalError extends Error {
  readonly code: BlackjackSocketErrorCode;

  constructor(code: BlackjackSocketErrorCode, message: string) {
    super(message);
    this.code = code;
    this.name = "BlackjackLocalError";
  }
}

type RuntimeHand = {
  handNo: number;
  cards: BlackjackCard[];
  status: BlackjackHandStatus;
  betAmount: bigint;
  isSplitHand: boolean;
  isSplitAces: boolean;
  doubleCommandId: string | null;
  splitCommandId: string | null;
  outcome: BlackjackHandOutcome | null;
  outcomeReason: BlackjackHandOutcomeReason | null;
  payoutAmount: bigint | null;
  netAmount: bigint | null;
};

type RuntimeSeat = {
  seatNo: number;
  status: BlackjackSeatStatus;
  bet: { amount: bigint; commandId: string } | null;
  hands: RuntimeHand[] | null;
};

type RuntimeRound = {
  roundId: string;
  currentTurnSeatNo: number | null;
  currentTurnHandNo: number | null;
  dealerCards: BlackjackCard[];
  dealerHoleCardRevealed: boolean;
  shoe: BlackjackCard[];
};

// The actions this table offers: no insurance or even money.
type TableAction = "HIT" | "STAND" | "DOUBLE" | "SPLIT" | "SURRENDER";

type InitialDealStep =
  | { type: "PLAYER_CARD"; seatNo: number; handNo: number }
  | { type: "DEALER_UPCARD" }
  | { type: "DEALER_HOLE_CARD" };

type PendingEvent = {
  type: BlackjackTableEventPayload["type"];
  actorUserId: string;
  seatNo?: number;
  card?: BlackjackCardSnapshot;
  cardTarget?: BlackjackCardEventTarget;
};

type Runtime = {
  phase: BlackjackTablePhase;
  seats: Map<number, RuntimeSeat>;
  round: RuntimeRound | null;
  recentCommandIds: string[];
  version: number;
  updatedAt: string;
  balance: bigint;
  clockMs: number;
  steps: BlackjackLocalStep[];
  pendingWalletUpdates: BlackjackWalletUpdatedPayload[];
  createId: () => string;
};

export function createBlackjackLocalState(): BlackjackLocalState {
  return {
    version: BLACKJACK_LOCAL_STATE_VERSION,
    phase: "WAITING",
    seats: [],
    round: null,
    recentCommandIds: [],
    stateVersion: 0,
    updatedAt: new Date(0).toISOString(),
  };
}

// The table as the screen shows it when nothing is animating.
export function getBlackjackLocalTableState(
  table: BlackjackLocalState,
): BlackjackTableState {
  return toTableState(toRuntime({ balance: "0", table }, idleOptions));
}

export function takeBlackjackLocalSeat(
  context: BlackjackLocalContext,
  input: { seatNo: number },
  options: BlackjackLocalOptions,
): BlackjackLocalResult {
  const runtime = toRuntime(context, options);
  const seatNo = normalizeSeatNo(input.seatNo);

  if (runtime.phase !== "WAITING" && runtime.phase !== "WAITING_BETS") {
    throw new BlackjackLocalError(
      "BETTING_CLOSED",
      "The table is not accepting new seats.",
    );
  }

  const currentSeat = runtime.seats.get(seatNo);

  if (currentSeat) {
    currentSeat.status = "OCCUPIED";
  } else {
    if (runtime.seats.size >= rules.maxSeatsPerUser) {
      throw new BlackjackLocalError(
        "SEAT_LIMIT_REACHED",
        "You have reached the seat limit for this table.",
      );
    }

    runtime.seats.set(seatNo, {
      seatNo,
      status: "OCCUPIED",
      bet: null,
      hands: null,
    });
  }

  runtime.phase = "WAITING_BETS";
  commit(runtime, {
    type: "SEAT_TAKEN",
    actorUserId: BLACKJACK_LOCAL_PLAYER.userId,
    seatNo,
  });

  return toResult(runtime);
}

export function leaveBlackjackLocalSeat(
  context: BlackjackLocalContext,
  input: { seatNo: number },
  options: BlackjackLocalOptions,
): BlackjackLocalResult {
  const runtime = toRuntime(context, options);
  const seatNo = normalizeSeatNo(input.seatNo);
  const seat = runtime.seats.get(seatNo);

  if (!seat) {
    throw new BlackjackLocalError(
      "SEAT_NOT_OCCUPIED",
      `Seat ${seatNo} is not occupied.`,
    );
  }

  if (seat.bet) {
    throw new BlackjackLocalError(
      "SEAT_HAS_ACTIVE_BET",
      `Seat ${seatNo} has an active bet.`,
    );
  }

  runtime.seats.delete(seatNo);

  if (runtime.seats.size === 0) {
    runtime.phase = "WAITING";
  }

  commit(runtime, {
    type: "SEAT_LEFT",
    actorUserId: BLACKJACK_LOCAL_PLAYER.userId,
    seatNo,
  });

  return toResult(runtime);
}

export function placeBlackjackLocalBet(
  context: BlackjackLocalContext,
  input: { commandId: string; seatNo: number; amount: string },
  options: BlackjackLocalOptions,
): BlackjackLocalResult {
  const commandId = normalizeCommandId(input.commandId);

  if (context.table.recentCommandIds.includes(commandId)) {
    return { ...context, steps: [] };
  }

  const runtime = toRuntime(context, options);
  const seatNo = normalizeSeatNo(input.seatNo);
  const amount = normalizeAmount(input.amount);
  const seat = runtime.seats.get(seatNo);

  if (runtime.phase !== "WAITING_BETS") {
    throw new BlackjackLocalError(
      "BETTING_CLOSED",
      "Betting is closed for this round.",
    );
  }

  if (!seat) {
    throw new BlackjackLocalError(
      "SEAT_NOT_OCCUPIED",
      `Seat ${seatNo} is not occupied.`,
    );
  }

  if (seat.bet) {
    throw new BlackjackLocalError(
      "BET_ALREADY_PLACED",
      `Seat ${seatNo} already has a bet.`,
    );
  }

  if (amount < rules.minInitialBet) {
    throw new BlackjackLocalError(
      "BET_TOO_LOW",
      `Bet amount must be at least ${rules.minInitialBet}.`,
    );
  }

  if (amount > rules.maxInitialBet || amount > rules.maxTotalBetPerSeat) {
    throw new BlackjackLocalError(
      "BET_TOO_HIGH",
      `Bet amount must not exceed ${rules.maxInitialBet}.`,
    );
  }

  if (getTotalWager(runtime) + amount > rules.maxTotalBetPerUser) {
    throw new BlackjackLocalError(
      "BET_TOO_HIGH",
      `Total wager must not exceed ${rules.maxTotalBetPerUser}.`,
    );
  }

  debit(runtime, amount, "BET_PLACED");
  seat.bet = { amount, commandId };
  rememberCommand(runtime, commandId);
  commit(runtime, {
    type: "BET_PLACED",
    actorUserId: BLACKJACK_LOCAL_PLAYER.userId,
    seatNo,
  });

  return toResult(runtime);
}

// Deals the round once the bets are in. On the server a betting timer does
// this; here the player chooses when.
export function startBlackjackLocalRound(
  context: BlackjackLocalContext,
  input: { commandId: string },
  options: BlackjackLocalOptions,
): BlackjackLocalResult {
  const commandId = normalizeCommandId(input.commandId);

  if (context.table.recentCommandIds.includes(commandId)) {
    return { ...context, steps: [] };
  }

  const runtime = toRuntime(context, options);

  if (runtime.phase !== "WAITING_BETS") {
    throw new BlackjackLocalError(
      "BETTING_CLOSED",
      "A round is already in progress.",
    );
  }

  const seats = getSortedSeats(runtime);
  const betSeats = seats.filter((seat) => seat.bet !== null);

  if (betSeats.length === 0) {
    throw new BlackjackLocalError(
      "ACTION_NOT_ALLOWED",
      "Place a bet before dealing.",
    );
  }

  rememberCommand(runtime, commandId);
  runtime.phase = "DEALING";
  runtime.round = {
    roundId: options.createId(),
    currentTurnSeatNo: null,
    currentTurnHandNo: null,
    dealerCards: [],
    dealerHoleCardRevealed: false,
    shoe: createRoundShoe(options),
  };

  for (const seat of seats) {
    if (!seat.bet) {
      seat.status = "SITTING_OUT";
    }
  }

  for (const seat of betSeats) {
    seat.hands = [
      {
        handNo: 1,
        cards: [],
        status: "PLAYING",
        betAmount: seat.bet?.amount ?? BigInt(0),
        isSplitHand: false,
        isSplitAces: false,
        doubleCommandId: null,
        splitCommandId: null,
        outcome: null,
        outcomeReason: null,
        payoutAmount: null,
        netAmount: null,
      },
    ];
  }

  commit(runtime, { type: "ROUND_STARTED", actorUserId: systemActor });

  const dealSteps = buildInitialDealSteps(betSeats);

  dealSteps.forEach((step, index) => {
    runtime.clockMs += BLACKJACK_LOCAL_DEALING_STEP_MS;

    const event = applyInitialDealStep(runtime, step);

    if (index === dealSteps.length - 1) {
      finishInitialDeal(runtime);
    }

    commit(runtime, event);
  });

  playAutomaticSteps(runtime);

  return toResult(runtime);
}

export function actBlackjackLocal(
  context: BlackjackLocalContext,
  input: {
    commandId: string;
    seatNo: number;
    action: BlackjackPlayerAction;
    handNo?: number;
  },
  options: BlackjackLocalOptions,
): BlackjackLocalResult {
  const commandId = normalizeCommandId(input.commandId);

  if (context.table.recentCommandIds.includes(commandId)) {
    return { ...context, steps: [] };
  }

  const runtime = toRuntime(context, options);
  const seatNo = normalizeSeatNo(input.seatNo);
  const action = input.action;
  const seat = runtime.seats.get(seatNo);
  const round = runtime.round;

  if (!round || runtime.phase !== "PLAYER_TURNS") {
    throw new BlackjackLocalError(
      "ROUND_NOT_ACTIVE",
      "There is no player turn to act on.",
    );
  }

  if (!seat || !seat.hands?.length) {
    throw new BlackjackLocalError(
      "SEAT_NOT_OCCUPIED",
      `Seat ${seatNo} does not have an active hand.`,
    );
  }

  const hand = getCurrentTurnHand(runtime, seat);

  if (
    !hand ||
    (input.handNo !== undefined && input.handNo !== hand.handNo)
  ) {
    throw new BlackjackLocalError(
      "NOT_YOUR_TURN",
      `Seat ${seatNo} is not the current turn.`,
    );
  }

  if (!getAvailableHandActions(runtime, seat, hand).includes(action)) {
    throw new BlackjackLocalError(
      "ACTION_NOT_ALLOWED",
      `${action} is not available for seat ${seatNo}.`,
    );
  }

  rememberCommand(runtime, commandId);

  if (action === "HIT") {
    hand.cards.push(drawCard(runtime));

    const evaluatedHand = evaluateHand(hand.cards);

    if (evaluatedHand.isBust) {
      hand.status = "BUSTED";
    } else if (evaluatedHand.total === 21) {
      hand.status = "STOOD";
    }
  } else if (action === "SURRENDER") {
    hand.status = "SURRENDERED";
  } else if (action === "DOUBLE") {
    const amount = hand.betAmount;

    assertExtraWagerAllowed(runtime, seat, amount);
    debit(runtime, amount, "DOUBLE_BET");

    if (seat.bet) {
      seat.bet.amount += amount;
    }

    hand.betAmount += amount;
    hand.cards.push(drawCard(runtime));
    hand.status = evaluateHand(hand.cards).isBust ? "BUSTED" : "DOUBLED";
    hand.doubleCommandId = commandId;
  } else if (action === "SPLIT") {
    splitHand(runtime, seat, hand, commandId);
  } else {
    hand.status = "STOOD";
  }

  advanceTurnOrPlayDealer(runtime);
  commit(runtime, {
    type: "PLAYER_ACTED",
    actorUserId: BLACKJACK_LOCAL_PLAYER.userId,
    seatNo,
  });
  playAutomaticSteps(runtime);

  return toResult(runtime);
}

// Reads a stored table back. Returns null when the value is not a table this
// version wrote, so the caller can start a fresh one.
export function parseBlackjackLocalState(
  value: unknown,
): BlackjackLocalState | null {
  if (
    !isRecord(value) ||
    value.version !== BLACKJACK_LOCAL_STATE_VERSION ||
    (value.phase !== "WAITING" &&
      value.phase !== "WAITING_BETS" &&
      value.phase !== "PLAYER_TURNS") ||
    !Array.isArray(value.seats) ||
    !Array.isArray(value.recentCommandIds) ||
    !value.recentCommandIds.every(isCommandId) ||
    !isNonNegativeInteger(value.stateVersion) ||
    typeof value.updatedAt !== "string" ||
    Number.isNaN(Date.parse(value.updatedAt))
  ) {
    return null;
  }

  const seats = value.seats.map(parseSeat);

  if (
    seats.some((seat) => seat === null) ||
    seats.length > rules.maxSeats ||
    new Set(seats.map((seat) => seat?.seatNo)).size !== seats.length
  ) {
    return null;
  }

  const round = value.round === null ? null : parseRound(value.round);

  if (value.round !== null && round === null) {
    return null;
  }

  const phase = value.phase;
  const validSeats = seats as BlackjackLocalSeat[];

  if (phase === "PLAYER_TURNS") {
    if (!round || !isPlayerTurnConsistent(validSeats, round)) {
      return null;
    }
  } else if (
    round !== null ||
    validSeats.some((seat) => seat.hands !== null || seat.status !== "OCCUPIED") ||
    (phase === "WAITING") !== (validSeats.length === 0)
  ) {
    return null;
  }

  return {
    version: BLACKJACK_LOCAL_STATE_VERSION,
    phase,
    seats: validSeats.sort((left, right) => left.seatNo - right.seatNo),
    round,
    recentCommandIds: value.recentCommandIds.slice(-keptCommandIdCount),
    stateVersion: value.stateVersion,
    updatedAt: value.updatedAt,
  };
}

const idleOptions: BlackjackLocalOptions = {
  nowMs: 0,
  createId: () => {
    throw new Error("An idle table never creates ids.");
  },
};

function toRuntime(
  context: BlackjackLocalContext,
  options: BlackjackLocalOptions,
): Runtime {
  const { table } = context;

  return {
    phase: table.phase,
    seats: new Map(
      table.seats.map((seat) => [
        seat.seatNo,
        {
          seatNo: seat.seatNo,
          status: seat.status,
          bet: seat.bet
            ? { amount: BigInt(seat.bet.amount), commandId: seat.bet.commandId }
            : null,
          hands: seat.hands?.map(toRuntimeHand) ?? null,
        },
      ]),
    ),
    round: table.round
      ? {
          roundId: table.round.roundId,
          currentTurnSeatNo: table.round.currentTurnSeatNo,
          currentTurnHandNo: table.round.currentTurnHandNo,
          dealerCards: table.round.dealerCards.map(decodeCard),
          dealerHoleCardRevealed: table.round.dealerHoleCardRevealed,
          shoe: table.round.shoe.map(decodeCard),
        }
      : null,
    recentCommandIds: [...table.recentCommandIds],
    version: table.stateVersion,
    updatedAt: table.updatedAt,
    balance: BigInt(context.balance),
    clockMs: options.nowMs,
    steps: [],
    pendingWalletUpdates: [],
    createId: options.createId,
  };
}

function toRuntimeHand(hand: BlackjackLocalHand): RuntimeHand {
  return {
    handNo: hand.handNo,
    cards: hand.cards.map(decodeCard),
    status: hand.status,
    betAmount: BigInt(hand.betAmount),
    isSplitHand: hand.isSplitHand,
    isSplitAces: hand.isSplitAces,
    doubleCommandId: hand.doubleCommandId,
    splitCommandId: hand.splitCommandId,
    outcome: null,
    outcomeReason: null,
    payoutAmount: null,
    netAmount: null,
  };
}

function toResult(runtime: Runtime): BlackjackLocalResult {
  if (
    runtime.phase !== "WAITING" &&
    runtime.phase !== "WAITING_BETS" &&
    runtime.phase !== "PLAYER_TURNS"
  ) {
    throw new Error(`Blackjack table cannot rest in ${runtime.phase}.`);
  }

  const round = runtime.round;

  return {
    balance: runtime.balance.toString(),
    table: {
      version: BLACKJACK_LOCAL_STATE_VERSION,
      phase: runtime.phase,
      seats: getSortedSeats(runtime).map((seat) => ({
        seatNo: seat.seatNo,
        status: seat.status,
        bet: seat.bet
          ? { amount: seat.bet.amount.toString(), commandId: seat.bet.commandId }
          : null,
        hands:
          seat.hands?.map((hand) => ({
            handNo: hand.handNo,
            cards: hand.cards.map(encodeCard),
            status: hand.status,
            betAmount: hand.betAmount.toString(),
            isSplitHand: hand.isSplitHand,
            isSplitAces: hand.isSplitAces,
            doubleCommandId: hand.doubleCommandId,
            splitCommandId: hand.splitCommandId,
          })) ?? null,
      })),
      round: round
        ? {
            roundId: round.roundId,
            currentTurnSeatNo: round.currentTurnSeatNo,
            currentTurnHandNo: round.currentTurnHandNo,
            dealerCards: round.dealerCards.map(encodeCard),
            dealerHoleCardRevealed: round.dealerHoleCardRevealed,
            shoe: round.shoe.map(encodeCard),
          }
        : null,
      recentCommandIds: runtime.recentCommandIds.slice(-keptCommandIdCount),
      stateVersion: runtime.version,
      updatedAt: runtime.updatedAt,
    },
    steps: runtime.steps,
  };
}

// Records one table update for the screen, like the server's bump and emit.
function commit(runtime: Runtime, pendingEvent: PendingEvent | null) {
  runtime.version += 1;
  runtime.updatedAt = new Date(runtime.clockMs).toISOString();

  const event: BlackjackTableEventPayload | null = pendingEvent
    ? {
        tableId: BLACKJACK_LOCAL_TABLE_ID,
        type: pendingEvent.type,
        actorUserId: pendingEvent.actorUserId,
        seatNo: pendingEvent.seatNo,
        ...(pendingEvent.card ? { card: pendingEvent.card } : {}),
        ...(pendingEvent.cardTarget
          ? { cardTarget: pendingEvent.cardTarget }
          : {}),
        stateVersion: runtime.version,
        createdAt: runtime.updatedAt,
      }
    : null;

  runtime.steps.push({
    atMs: runtime.clockMs,
    state: toTableState(runtime),
    event,
    walletUpdates: runtime.pendingWalletUpdates.splice(0),
  });
}

function debit(
  runtime: Runtime,
  amount: bigint,
  reason: BlackjackWalletUpdatedPayload["reason"],
) {
  if (runtime.balance < amount) {
    throw new BlackjackLocalError(
      "INSUFFICIENT_BALANCE",
      "Not enough points on this device.",
    );
  }

  runtime.balance -= amount;
  runtime.pendingWalletUpdates.push({
    balance: runtime.balance.toString(),
    delta: (-amount).toString(),
    reason,
    ledgerId: `local-${runtime.createId()}`,
  });
}

function credit(
  runtime: Runtime,
  amount: bigint,
  reason: BlackjackWalletUpdatedPayload["reason"],
) {
  runtime.balance += amount;
  runtime.pendingWalletUpdates.push({
    balance: runtime.balance.toString(),
    delta: amount.toString(),
    reason,
    ledgerId: `local-${runtime.createId()}`,
  });
}

function rememberCommand(runtime: Runtime, commandId: string) {
  runtime.recentCommandIds = [...runtime.recentCommandIds, commandId].slice(
    -keptCommandIdCount,
  );
}

function getTotalWager(runtime: Runtime) {
  return Array.from(runtime.seats.values()).reduce(
    (total, seat) => total + (seat.bet?.amount ?? BigInt(0)),
    BigInt(0),
  );
}

function assertExtraWagerAllowed(
  runtime: Runtime,
  seat: RuntimeSeat,
  amount: bigint,
) {
  if ((seat.bet?.amount ?? BigInt(0)) + amount > rules.maxTotalBetPerSeat) {
    throw new BlackjackLocalError(
      "BET_TOO_HIGH",
      `Total seat wager must not exceed ${rules.maxTotalBetPerSeat}.`,
    );
  }

  if (getTotalWager(runtime) + amount > rules.maxTotalBetPerUser) {
    throw new BlackjackLocalError(
      "BET_TOO_HIGH",
      `Total wager must not exceed ${rules.maxTotalBetPerUser}.`,
    );
  }
}

function createRoundShoe(options: BlackjackLocalOptions) {
  if (options.createShoe) {
    return [...options.createShoe()];
  }

  return shuffleDeck(createDeck(rules.deckCount), options.random);
}

function drawCard(runtime: Runtime) {
  const card = runtime.round?.shoe.shift();

  if (!card) {
    throw new BlackjackLocalError("UNKNOWN_ERROR", "The shoe is empty.");
  }

  return card;
}

function buildInitialDealSteps(seats: readonly RuntimeSeat[]): InitialDealStep[] {
  const playerSteps = seats.map(
    (seat): InitialDealStep => ({
      type: "PLAYER_CARD",
      seatNo: seat.seatNo,
      handNo: 1,
    }),
  );

  return [
    ...playerSteps,
    { type: "DEALER_UPCARD" },
    ...playerSteps,
    { type: "DEALER_HOLE_CARD" },
  ];
}

function applyInitialDealStep(
  runtime: Runtime,
  step: InitialDealStep,
): PendingEvent {
  const round = requireRound(runtime);

  if (step.type === "PLAYER_CARD") {
    const seat = runtime.seats.get(step.seatNo);
    const hand = seat ? findHandByNo(seat, step.handNo) : undefined;

    if (!seat || !hand) {
      throw new BlackjackLocalError(
        "ROUND_SEAT_NOT_FOUND",
        `Seat ${step.seatNo} hand ${step.handNo} is not in this round.`,
      );
    }

    const card = drawCard(runtime);

    hand.cards.push(card);

    return {
      type: "CARD_DEALT",
      actorUserId: dealerActor,
      seatNo: seat.seatNo,
      card: toCardSnapshot(card),
      cardTarget: {
        type: "PLAYER",
        seatNo: seat.seatNo,
        handNo: hand.handNo,
        cardIndex: hand.cards.length - 1,
      },
    };
  }

  const card = drawCard(runtime);

  round.dealerCards.push(card);

  if (step.type === "DEALER_HOLE_CARD") {
    return {
      type: "DEALER_HOLE_CARD_DEALT",
      actorUserId: dealerActor,
      card: toCardSnapshot(card, true),
      cardTarget: {
        type: "DEALER",
        cardIndex: round.dealerCards.length - 1,
        hidden: true,
      },
    };
  }

  return {
    type: "CARD_DEALT",
    actorUserId: dealerActor,
    card: toCardSnapshot(card),
    cardTarget: {
      type: "DEALER",
      cardIndex: round.dealerCards.length - 1,
      hidden: false,
    },
  };
}

function finishInitialDeal(runtime: Runtime) {
  for (const seat of getSortedSeats(runtime)) {
    const hand = seat.hands?.[0];

    if (hand && evaluateHand(hand.cards).isBlackjack) {
      hand.status = "BLACKJACK";
    }
  }

  if (maybeResolveDealerPeek(runtime)) {
    return;
  }

  if (maybeSettleNaturalBlackjacksWithoutDealerPlay(runtime)) {
    return;
  }

  advanceTurnOrPlayDealer(runtime);
}

// The dealer checks for blackjack under an ace or a ten-value upcard.
function maybeResolveDealerPeek(runtime: Runtime) {
  const round = requireRound(runtime);
  const upcardRank = round.dealerCards[0]?.rank;
  const isPeekUpcard =
    upcardRank === "A" ||
    upcardRank === "10" ||
    upcardRank === "J" ||
    upcardRank === "Q" ||
    upcardRank === "K";

  if (!isPeekUpcard || !evaluateHand(round.dealerCards).isBlackjack) {
    return false;
  }

  startDealerTurn(runtime);

  return true;
}

function maybeSettleNaturalBlackjacksWithoutDealerPlay(runtime: Runtime) {
  const round = requireRound(runtime);
  const activeHands = getSortedSeats(runtime).flatMap((seat) =>
    seat.bet ? (seat.hands ?? []) : [],
  );

  if (
    activeHands.length === 0 ||
    !activeHands.every(
      (hand) => hand.status === "BLACKJACK" && !hand.isSplitHand,
    ) ||
    evaluateHand(round.dealerCards).isBlackjack
  ) {
    return false;
  }

  runtime.phase = "SETTLING";
  round.currentTurnSeatNo = null;
  round.currentTurnHandNo = null;
  round.dealerHoleCardRevealed = true;

  return true;
}

function advanceTurnOrPlayDealer(runtime: Runtime) {
  const round = requireRound(runtime);
  const nextTurn = getSortedSeats(runtime)
    .flatMap((seat) => (seat.hands ?? []).map((hand) => ({ seat, hand })))
    .find(({ hand }) => hand.status === "PLAYING");

  if (nextTurn) {
    runtime.phase = "PLAYER_TURNS";
    round.currentTurnSeatNo = nextTurn.seat.seatNo;
    round.currentTurnHandNo = nextTurn.hand.handNo;
    return;
  }

  startDealerTurn(runtime);
}

function startDealerTurn(runtime: Runtime) {
  const round = requireRound(runtime);

  runtime.phase = "DEALER_TURN";
  round.currentTurnSeatNo = null;
  round.currentTurnHandNo = null;
}

function splitHand(
  runtime: Runtime,
  seat: RuntimeSeat,
  hand: RuntimeHand,
  commandId: string,
) {
  const amount = hand.betAmount;
  const [leftCard, rightCard] = hand.cards;
  const hands = seat.hands ?? [];
  const newHandNo = Math.max(0, ...hands.map((entry) => entry.handNo)) + 1;

  if (!leftCard || !rightCard || hand.cards.length !== 2 || newHandNo > 4) {
    throw new BlackjackLocalError(
      "ACTION_NOT_ALLOWED",
      `Hand ${hand.handNo} cannot be split.`,
    );
  }

  assertExtraWagerAllowed(runtime, seat, amount);
  debit(runtime, amount, "SPLIT_BET");

  const splitAces = leftCard.rank === "A" && rightCard.rank === "A";
  // The new hand draws first, as on the server.
  const newHand: RuntimeHand = {
    handNo: newHandNo,
    cards: [rightCard, drawCard(runtime)],
    status: "PLAYING",
    betAmount: amount,
    isSplitHand: true,
    isSplitAces: splitAces,
    doubleCommandId: null,
    splitCommandId: null,
    outcome: null,
    outcomeReason: null,
    payoutAmount: null,
    netAmount: null,
  };

  if (seat.bet) {
    seat.bet.amount += amount;
  }

  hand.cards = [leftCard, drawCard(runtime)];
  hand.isSplitHand = true;
  hand.isSplitAces = splitAces;
  hand.splitCommandId = commandId;

  applyPostSplitInitialStatus(hand);
  applyPostSplitInitialStatus(newHand);
  seat.hands = [...hands, newHand].sort(
    (left, right) => left.handNo - right.handNo,
  );
}

function applyPostSplitInitialStatus(hand: RuntimeHand) {
  const evaluatedHand = evaluateHand(hand.cards);

  if (evaluatedHand.isBust) {
    hand.status = "BUSTED";
    return;
  }

  if (
    evaluatedHand.total === 21 ||
    (hand.isSplitAces && !rules.hitSplitAcesAllowed)
  ) {
    hand.status = "STOOD";
  }
}

// Runs the dealer's turn and the settlement that follow a deal or an action,
// one paced step at a time, until the table rests again.
function playAutomaticSteps(runtime: Runtime) {
  while (runtime.phase === "DEALER_TURN") {
    runtime.clockMs += BLACKJACK_LOCAL_DEALER_STEP_MS;
    commit(runtime, advanceDealerTurn(runtime));
  }

  if (runtime.phase === "SETTLING") {
    settleRound(runtime);
    commit(runtime, { type: "ROUND_SETTLED", actorUserId: systemActor });
    resetSettledRound(runtime);
    commit(runtime, { type: "ROUND_RESET", actorUserId: systemActor });
  }
}

function advanceDealerTurn(runtime: Runtime): PendingEvent {
  const round = requireRound(runtime);

  if (!round.dealerHoleCardRevealed) {
    const holeCard = round.dealerCards[1];

    round.dealerHoleCardRevealed = true;

    if (holeCard) {
      return {
        type: "DEALER_HOLE_CARD_REVEALED",
        actorUserId: dealerActor,
        card: toCardSnapshot(holeCard),
        cardTarget: { type: "DEALER", cardIndex: 1, hidden: false },
      };
    }
  }

  if (
    shouldDealerHit(round.dealerCards, {
      dealerHitsSoft17: rules.dealerHitsSoft17,
    })
  ) {
    const card = drawCard(runtime);

    round.dealerCards.push(card);

    return {
      type: "DEALER_CARD_DEALT",
      actorUserId: dealerActor,
      card: toCardSnapshot(card),
      cardTarget: {
        type: "DEALER",
        cardIndex: round.dealerCards.length - 1,
        hidden: false,
      },
    };
  }

  runtime.phase = "SETTLING";
  round.currentTurnSeatNo = null;
  round.currentTurnHandNo = null;

  return { type: "DEALER_PLAYED", actorUserId: dealerActor };
}

function settleRound(runtime: Runtime) {
  const round = requireRound(runtime);
  const dealerHand = evaluateHand(round.dealerCards);

  for (const seat of getSortedSeats(runtime)) {
    if (!seat.bet) {
      continue;
    }

    for (const hand of seat.hands ?? []) {
      const result = calculateHandOutcome(
        hand.status,
        evaluateHand(hand.cards),
        dealerHand,
        hand.isSplitHand,
      );
      const payoutAmount = calculatePayoutAmount(
        hand.betAmount,
        result.outcome,
        result.outcomeReason,
      );

      hand.outcome = result.outcome;
      hand.outcomeReason = result.outcomeReason;
      hand.payoutAmount = payoutAmount;
      hand.netAmount = payoutAmount - hand.betAmount;

      if (payoutAmount > BigInt(0)) {
        credit(
          runtime,
          payoutAmount,
          result.outcomeReason === "SURRENDER"
            ? "SURRENDER_REFUND"
            : result.outcome === "PUSH"
              ? "PUSH_REFUND"
              : "PAYOUT",
        );
      }
    }
  }

  runtime.phase = "SETTLED";
  round.currentTurnSeatNo = null;
  round.currentTurnHandNo = null;
}

function resetSettledRound(runtime: Runtime) {
  runtime.round = null;

  for (const seat of runtime.seats.values()) {
    seat.status = "OCCUPIED";
    seat.bet = null;
    seat.hands = null;
  }

  runtime.phase = runtime.seats.size > 0 ? "WAITING_BETS" : "WAITING";
}

function calculateHandOutcome(
  status: BlackjackHandStatus,
  player: BlackjackHandEvaluation,
  dealer: BlackjackHandEvaluation,
  isSplitHand: boolean,
): { outcome: BlackjackHandOutcome; outcomeReason: BlackjackHandOutcomeReason } {
  if (status === "SURRENDERED") {
    return { outcome: "LOSE", outcomeReason: "SURRENDER" };
  }

  if (player.isBust) {
    return { outcome: "LOSE", outcomeReason: "PLAYER_BUST" };
  }

  const isNaturalBlackjack = player.isBlackjack && !isSplitHand;

  if (dealer.isBlackjack && !isNaturalBlackjack) {
    return { outcome: "LOSE", outcomeReason: "DEALER_BLACKJACK" };
  }

  if (isNaturalBlackjack && dealer.isBlackjack) {
    return { outcome: "PUSH", outcomeReason: "DEALER_BLACKJACK" };
  }

  if (isNaturalBlackjack) {
    return { outcome: "WIN", outcomeReason: "NATURAL_BLACKJACK" };
  }

  if (dealer.isBust) {
    return { outcome: "WIN", outcomeReason: "DEALER_BUST" };
  }

  if (player.total > dealer.total) {
    return { outcome: "WIN", outcomeReason: "STANDARD" };
  }

  if (player.total < dealer.total) {
    return { outcome: "LOSE", outcomeReason: "STANDARD" };
  }

  return { outcome: "PUSH", outcomeReason: "STANDARD" };
}

function calculatePayoutAmount(
  wagerAmount: bigint,
  outcome: BlackjackHandOutcome,
  outcomeReason: BlackjackHandOutcomeReason,
) {
  if (outcomeReason === "SURRENDER") {
    return wagerAmount / BigInt(2);
  }

  if (outcome === "LOSE") {
    return BigInt(0);
  }

  if (outcome === "PUSH") {
    return wagerAmount;
  }

  if (outcomeReason === "NATURAL_BLACKJACK") {
    return (
      wagerAmount +
      (wagerAmount * rules.blackjackPayoutNumerator) /
        rules.blackjackPayoutDenominator
    );
  }

  return wagerAmount * BigInt(2);
}

function getAvailableHandActions(
  runtime: Runtime,
  seat: RuntimeSeat,
  hand: RuntimeHand,
): BlackjackPlayerAction[] {
  const round = runtime.round;

  if (
    !round ||
    runtime.phase !== "PLAYER_TURNS" ||
    round.currentTurnSeatNo !== seat.seatNo ||
    round.currentTurnHandNo !== hand.handNo ||
    hand.status !== "PLAYING"
  ) {
    return [];
  }

  return getAvailablePlayerActions(
    {
      cards: hand.cards,
      isAfterSplit: hand.isSplitHand,
      isSplitAces: hand.isSplitAces,
      currentHandCount: seat.hands?.length ?? 0,
      hitSplitAcesAllowed: rules.hitSplitAcesAllowed,
    },
    {
      doubleAllowed: rules.doubleAllowed && !hand.isSplitHand,
      doubleAfterSplitAllowed: rules.doubleAfterSplitAllowed,
      splitAllowed:
        rules.splitAllowed && (!hand.isSplitAces || rules.resplitAcesAllowed),
      allowTenValueSplit: rules.allowTenValueSplit,
      surrenderAllowed: rules.surrenderAllowed && !hand.isSplitHand,
      maxSplitHands: rules.maxSplitHands,
    },
  ).filter(
    (action): action is TableAction =>
      action === "HIT" ||
      action === "STAND" ||
      action === "DOUBLE" ||
      action === "SPLIT" ||
      action === "SURRENDER",
  );
}

function getCurrentTurnHand(runtime: Runtime, seat: RuntimeSeat) {
  const round = runtime.round;

  if (!round || round.currentTurnSeatNo !== seat.seatNo) {
    return null;
  }

  return findHandByNo(seat, round.currentTurnHandNo) ?? null;
}

function findHandByNo(seat: RuntimeSeat, handNo: number | null) {
  if (handNo === null) {
    return undefined;
  }

  return (seat.hands ?? []).find((hand) => hand.handNo === handNo);
}

function getSortedSeats(runtime: Runtime) {
  return Array.from(runtime.seats.values()).sort(
    (left, right) => left.seatNo - right.seatNo,
  );
}

function requireRound(runtime: Runtime) {
  if (!runtime.round) {
    throw new BlackjackLocalError(
      "ROUND_NOT_ACTIVE",
      "There is no round in progress.",
    );
  }

  return runtime.round;
}

function toTableState(runtime: Runtime): BlackjackTableState {
  const round = runtime.round;

  return {
    tableId: BLACKJACK_LOCAL_TABLE_ID,
    status: "OPEN",
    phase: runtime.phase,
    seats: getSortedSeats(runtime).map((seat) =>
      toSeatSnapshot(runtime, seat),
    ),
    bettingLimits: {
      minInitialBet: rules.minInitialBet.toString(),
      maxInitialBet: rules.maxInitialBet.toString(),
      maxTotalBetPerSeat: rules.maxTotalBetPerSeat.toString(),
      maxTotalBetPerUser: rules.maxTotalBetPerUser.toString(),
    },
    dealer: toDealerSnapshot(runtime),
    round: round
      ? {
          roundId: round.roundId,
          currentTurnSeatNo: round.currentTurnSeatNo,
          currentTurnHandNo: round.currentTurnHandNo,
        }
      : null,
    // No betting countdown on the device: the player deals when ready.
    timers: { phaseEndsAt: null, turnEndsAt: null },
    version: runtime.version,
    updatedAt: runtime.updatedAt,
  };
}

function toSeatSnapshot(
  runtime: Runtime,
  seat: RuntimeSeat,
): BlackjackSeatSnapshot {
  const hands = seat.hands ?? [];
  const projectedHand = getCurrentTurnHand(runtime, seat) ?? hands[0] ?? null;
  const evaluatedHand = projectedHand?.cards.length
    ? evaluateHand(projectedHand.cards)
    : null;
  const isCurrentTurn = runtime.round?.currentTurnSeatNo === seat.seatNo;

  return {
    seatNo: seat.seatNo,
    userId: BLACKJACK_LOCAL_PLAYER.userId,
    nickname: BLACKJACK_LOCAL_PLAYER.nickname,
    status: seat.status,
    connected: true,
    betAmount: seat.bet?.amount.toString() ?? null,
    handStatus: hands[0]?.status ?? (seat.bet ? "BET_PLACED" : "WAITING_BET"),
    cards: projectedHand?.cards.map((card) => toCardSnapshot(card)) ?? [],
    score: evaluatedHand?.total ?? null,
    isSoft: evaluatedHand?.isSoft ?? false,
    isCurrentTurn,
    availableActions: projectedHand?.cards.length
      ? getAvailableHandActions(runtime, seat, projectedHand)
      : [],
    activeHandNo: isCurrentTurn
      ? (runtime.round?.currentTurnHandNo ?? null)
      : null,
    hands: hands.map((hand) => toHandSnapshot(runtime, seat, hand)),
    outcome: projectedHand?.outcome ?? null,
    outcomeReason: projectedHand?.outcomeReason ?? null,
    payoutAmount: projectedHand?.payoutAmount?.toString() ?? null,
    netAmount: projectedHand?.netAmount?.toString() ?? null,
  };
}

function toHandSnapshot(
  runtime: Runtime,
  seat: RuntimeSeat,
  hand: RuntimeHand,
): BlackjackHandSnapshot {
  const evaluatedHand = hand.cards.length ? evaluateHand(hand.cards) : null;

  return {
    handNo: hand.handNo,
    betAmount: hand.betAmount.toString(),
    handStatus: hand.status,
    cards: hand.cards.map((card) => toCardSnapshot(card)),
    score: evaluatedHand?.total ?? null,
    isSoft: evaluatedHand?.isSoft ?? false,
    isCurrentTurn:
      runtime.round?.currentTurnSeatNo === seat.seatNo &&
      runtime.round.currentTurnHandNo === hand.handNo,
    availableActions: hand.cards.length
      ? getAvailableHandActions(runtime, seat, hand)
      : [],
    outcome: hand.outcome,
    outcomeReason: hand.outcomeReason,
    payoutAmount: hand.payoutAmount?.toString() ?? null,
    netAmount: hand.netAmount?.toString() ?? null,
  };
}

function toDealerSnapshot(runtime: Runtime): BlackjackTableState["dealer"] {
  const round = runtime.round;

  if (!round || round.dealerCards.length === 0) {
    return { cards: [], visibleScore: null, score: null };
  }

  const holeCardHidden = !round.dealerHoleCardRevealed;
  const visibleCards = holeCardHidden
    ? round.dealerCards.slice(0, 1)
    : round.dealerCards;

  return {
    cards: round.dealerCards.map((card, index) =>
      toCardSnapshot(card, holeCardHidden && index > 0),
    ),
    visibleScore:
      visibleCards.length > 0 ? evaluateHand(visibleCards).total : null,
    score: holeCardHidden ? null : evaluateHand(round.dealerCards).total,
  };
}

function toCardSnapshot(
  card: BlackjackCard,
  hidden = false,
): BlackjackCardSnapshot {
  return hidden ? { hidden: true } : { rank: card.rank, suit: card.suit };
}

function encodeCard(card: BlackjackCard): CardCode {
  return `${card.rank}${suitCodes[card.suit]}`;
}

function decodeCard(code: CardCode): BlackjackCard {
  const card = parseCardCode(code);

  if (!card) {
    throw new BlackjackLocalError("UNKNOWN_ERROR", `Unknown card ${code}.`);
  }

  return card;
}

function parseCardCode(code: unknown): BlackjackCard | null {
  if (typeof code !== "string" || code.length < 2 || code.length > 3) {
    return null;
  }

  const rank = cardRanks.find((candidate) => candidate === code.slice(0, -1));
  const suitCode = code.slice(-1);
  const suit = (
    Object.keys(suitCodes) as (keyof typeof suitCodes)[]
  ).find((candidate) => suitCodes[candidate] === suitCode);

  return rank && suit ? { rank, suit } : null;
}

function normalizeSeatNo(seatNo: unknown) {
  if (
    typeof seatNo !== "number" ||
    !Number.isInteger(seatNo) ||
    seatNo < 1 ||
    seatNo > rules.maxSeats
  ) {
    throw new BlackjackLocalError(
      "INVALID_SEAT_NO",
      `Seat number must be between 1 and ${rules.maxSeats}.`,
    );
  }

  return seatNo;
}

function normalizeCommandId(commandId: unknown) {
  if (!isCommandId(commandId)) {
    throw new BlackjackLocalError(
      "INVALID_COMMAND_ID",
      "A command id is required.",
    );
  }

  return commandId;
}

function normalizeAmount(amount: unknown) {
  if (
    typeof amount !== "string" ||
    !new RegExp(`^\\d{1,${maxAmountDigits}}$`).test(amount)
  ) {
    throw new BlackjackLocalError(
      "INVALID_BET_AMOUNT",
      "Bet amount must be a whole number of points.",
    );
  }

  return BigInt(amount);
}

function parseSeat(value: unknown): BlackjackLocalSeat | null {
  if (
    !isRecord(value) ||
    !isSeatNo(value.seatNo) ||
    (value.status !== "OCCUPIED" && value.status !== "SITTING_OUT")
  ) {
    return null;
  }

  let bet: BlackjackLocalSeat["bet"] = null;

  if (value.bet !== null) {
    if (
      !isRecord(value.bet) ||
      !isPositivePointString(value.bet.amount) ||
      !isCommandId(value.bet.commandId)
    ) {
      return null;
    }

    bet = { amount: value.bet.amount, commandId: value.bet.commandId };
  }

  let hands: BlackjackLocalHand[] | null = null;

  if (value.hands !== null) {
    if (!Array.isArray(value.hands) || value.hands.length === 0) {
      return null;
    }

    const parsedHands = value.hands.map(parseHand);

    if (parsedHands.some((hand) => hand === null)) {
      return null;
    }

    hands = parsedHands as BlackjackLocalHand[];
  }

  return { seatNo: value.seatNo, status: value.status, bet, hands };
}

function parseHand(value: unknown): BlackjackLocalHand | null {
  if (
    !isRecord(value) ||
    !isPositiveInteger(value.handNo) ||
    value.handNo > rules.maxSplitHands ||
    !Array.isArray(value.cards) ||
    !value.cards.every((card) => parseCardCode(card) !== null) ||
    !storedHandStatuses.includes(value.status as BlackjackHandStatus) ||
    !isPositivePointString(value.betAmount) ||
    typeof value.isSplitHand !== "boolean" ||
    typeof value.isSplitAces !== "boolean" ||
    !(value.doubleCommandId === null || isCommandId(value.doubleCommandId)) ||
    !(value.splitCommandId === null || isCommandId(value.splitCommandId))
  ) {
    return null;
  }

  return {
    handNo: value.handNo,
    cards: value.cards as CardCode[],
    status: value.status as BlackjackHandStatus,
    betAmount: value.betAmount,
    isSplitHand: value.isSplitHand,
    isSplitAces: value.isSplitAces,
    doubleCommandId: value.doubleCommandId,
    splitCommandId: value.splitCommandId,
  };
}

function parseRound(value: unknown): BlackjackLocalRound | null {
  if (
    !isRecord(value) ||
    typeof value.roundId !== "string" ||
    value.roundId.length === 0 ||
    !(value.currentTurnSeatNo === null || isSeatNo(value.currentTurnSeatNo)) ||
    !(
      value.currentTurnHandNo === null ||
      isPositiveInteger(value.currentTurnHandNo)
    ) ||
    !Array.isArray(value.dealerCards) ||
    !value.dealerCards.every((card) => parseCardCode(card) !== null) ||
    typeof value.dealerHoleCardRevealed !== "boolean" ||
    !Array.isArray(value.shoe) ||
    !value.shoe.every((card) => parseCardCode(card) !== null)
  ) {
    return null;
  }

  return {
    roundId: value.roundId,
    currentTurnSeatNo: value.currentTurnSeatNo,
    currentTurnHandNo: value.currentTurnHandNo,
    dealerCards: value.dealerCards as CardCode[],
    dealerHoleCardRevealed: value.dealerHoleCardRevealed,
    shoe: value.shoe as CardCode[],
  };
}

// A stored player turn must point at a hand that can still act, with the
// dealer's two cards out and the hole card still down.
function isPlayerTurnConsistent(
  seats: readonly BlackjackLocalSeat[],
  round: BlackjackLocalRound,
) {
  const seat = seats.find(
    (candidate) => candidate.seatNo === round.currentTurnSeatNo,
  );
  const hand = seat?.hands?.find(
    (candidate) => candidate.handNo === round.currentTurnHandNo,
  );

  return (
    hand?.status === "PLAYING" &&
    round.dealerCards.length === 2 &&
    !round.dealerHoleCardRevealed &&
    seats.every(
      (candidate) =>
        (candidate.bet === null) === (candidate.hands === null) &&
        (candidate.bet !== null || candidate.status === "SITTING_OUT"),
    )
  );
}

function isSeatNo(value: unknown): value is number {
  return isPositiveInteger(value) && value <= rules.maxSeats;
}

function isCommandId(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    value.length <= maxCommandIdLength
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isPositivePointString(value: unknown): value is string {
  return (
    typeof value === "string" &&
    new RegExp(`^\\d{1,${maxAmountDigits}}$`).test(value) &&
    BigInt(value) > BigInt(0)
  );
}
