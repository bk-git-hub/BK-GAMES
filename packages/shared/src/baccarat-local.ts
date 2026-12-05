import {
  buildBaccaratRoadmaps,
  calculateBaccaratPayout,
  createDeck,
  dealBaccaratRound,
  getBaccaratCardValue,
  shuffleDeck,
  type BaccaratCard,
  type RandomSource,
} from "@bk-games/game-engine";

import type {
  BaccaratBetAcceptedPayload,
  BaccaratBetType,
  BaccaratCardRevealedPayload,
  BaccaratCardValue,
  BaccaratCardView,
  BaccaratHandSnapshot,
  BaccaratMyBetSnapshot,
  BaccaratRevealSlot,
  BaccaratRevealSnapshot,
  BaccaratRoadmapSnapshot,
  BaccaratRoundOutcome,
  BaccaratRoundResultView,
  BaccaratRoundSettledPayload,
  BaccaratRoundStatus,
  BaccaratShoeSnapshot,
  BaccaratSocketErrorCode,
  BaccaratTableEventPayload,
  BaccaratTablePhase,
  BaccaratTableState,
  BaccaratVisibleCardView,
  BaccaratWalletUpdatedPayload,
} from "./socket-events.js";

// Baccarat on one device, with no account and no server. The table keeps the
// server's main-table rules: an eight-deck shoe with the cut card at 75%, a
// fresh shoe when it runs low, one main bet per round, tie pays 8:1, banker
// pays 0.95:1, and player and banker bets push on a tie. The shared game
// engine deals and pays; this module answers in the socket contract's shapes,
// in the order and at the pace the server sends them, so the table screen
// replays a device round exactly like a server one.
//
// A round runs whole inside the command that places its bet: the stored table
// already holds the settled result while the screen reveals the cards one by
// one, so closing the page mid-round never loses a bet or a payout.
//
// The device owns these points: anyone can edit browser storage, so they are
// play money for one player and never move anywhere else.

export const BACCARAT_LOCAL_STATE_VERSION = 1;
export const BACCARAT_LOCAL_TABLE_ID = "main";
export const BACCARAT_LOCAL_PLAYER = {
  userId: "local-player",
  nickname: "Player",
} as const;
// The server table's pacing.
export const BACCARAT_LOCAL_DEALING_DELAY_MS = 350;
export const BACCARAT_LOCAL_REVEAL_MS = 1_500;
export const BACCARAT_LOCAL_SETTLED_DISPLAY_MS = 750;
export const BACCARAT_LOCAL_ROUND_END_MS = 5_000;
// The beat between an accepted bet and the deal. The server waits out a
// fifteen-second betting window for other players; alone, a short pause lets
// the chips land before the cards come out.
export const BACCARAT_LOCAL_BET_SETTLE_MS = 600;

const rules = {
  minBet: BigInt(100),
  maxMainBet: BigInt(6000),
  maxTotalBetPerUser: BigInt(6000),
  deckCount: 8,
  shoePenetrationPercent: 75,
  minimumCardsBeforeRound: 6,
  resultHistoryLimit: 72,
  betTypes: ["PLAYER", "BANKER", "TIE"] as BaccaratBetType[],
} as const;

const keptCommandIdCount = 32;
const maxCommandIdLength = 128;
const maxAmountDigits = 18;
const systemActor = "SYSTEM";
const cardsPerDeck = 52;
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
const outcomes: readonly BaccaratRoundOutcome[] = ["PLAYER", "BANKER", "TIE"];

// A card as stored on the device: rank then suit letter, like "10H" or "AS".
type CardCode = string;

export type BaccaratLocalShoe = {
  shoeNo: number;
  // The whole shoe in dealing order.
  cards: CardCode[];
  cardsDealt: number;
  cutCardPosition: number;
};

export type BaccaratLocalState = {
  version: typeof BACCARAT_LOCAL_STATE_VERSION;
  // Null until the first deal.
  shoe: BaccaratLocalShoe | null;
  // The round now open for bets.
  nextRoundNo: number;
  // Settled rounds for the roadmaps, oldest first.
  recentRounds: BaccaratRoundResultView[];
  // Recent command ids, so a retried bet changes nothing.
  recentCommandIds: string[];
  stateVersion: number;
  updatedAt: string;
};

// One table update for the screen, due at `atMs`, with the socket events the
// server would have sent alongside it.
export type BaccaratLocalStep = {
  atMs: number;
  state: BaccaratTableState;
  event: BaccaratTableEventPayload | null;
  betAccepted: BaccaratBetAcceptedPayload | null;
  cardRevealed: BaccaratCardRevealedPayload | null;
  roundSettled: BaccaratRoundSettledPayload | null;
  walletUpdates: BaccaratWalletUpdatedPayload[];
};

export type BaccaratLocalContext = {
  // Device points, as a decimal string.
  balance: string;
  table: BaccaratLocalState;
};

export type BaccaratLocalResult = BaccaratLocalContext & {
  // Empty when the command was a retry of one already applied.
  steps: BaccaratLocalStep[];
};

export type BaccaratLocalOptions = {
  nowMs: number;
  // Shuffles a new shoe; tests can stack it instead with `createShoe`.
  random?: RandomSource;
  createShoe?: () => BaccaratCard[];
};

export class BaccaratLocalError extends Error {
  readonly code: BaccaratSocketErrorCode;

  constructor(code: BaccaratSocketErrorCode, message: string) {
    super(message);
    this.code = code;
    this.name = "BaccaratLocalError";
  }
}

type RuntimeShoe = {
  shoeNo: number;
  cards: BaccaratCard[];
  cardsDealt: number;
  cutCardPosition: number;
};

type RuntimeCard = BaccaratCard & { revealed: boolean };

type RuntimeRound = {
  roundId: string;
  roundNo: number;
  shoeId: string;
  status: BaccaratRoundStatus;
  playerCards: RuntimeCard[];
  bankerCards: RuntimeCard[];
  playerTotal: number | null;
  bankerTotal: number | null;
  outcome: BaccaratRoundOutcome | null;
  isNatural: boolean;
  totalCards: number | null;
};

type RuntimeReveal = {
  revealId: string;
  slot: BaccaratRevealSlot;
  status: "PENDING" | "ACTIVE" | "REVEALED";
  startedAt: string | null;
  endsAt: string | null;
  revealedAt: string | null;
  progress: number;
};

type RuntimeBet = {
  betId: string;
  commandId: string;
  betType: BaccaratBetType;
  amount: bigint;
  status: "PLACED" | "SETTLED";
  payoutAmount: bigint | null;
  netAmount: bigint | null;
};

type Runtime = {
  phase: BaccaratTablePhase;
  shoe: RuntimeShoe | null;
  round: RuntimeRound;
  reveals: RuntimeReveal[];
  bet: RuntimeBet | null;
  recentRounds: BaccaratRoundResultView[];
  roadmaps: BaccaratRoadmapSnapshot;
  roundEndsAt: string | null;
  recentCommandIds: string[];
  version: number;
  updatedAt: string;
  balance: bigint;
  clockMs: number;
  steps: BaccaratLocalStep[];
  pendingWalletUpdates: BaccaratWalletUpdatedPayload[];
};

type StepExtras = Partial<
  Pick<BaccaratLocalStep, "betAccepted" | "cardRevealed" | "roundSettled">
>;

type EventDetail = Omit<
  BaccaratTableEventPayload,
  "tableId" | "type" | "actorUserId" | "stateVersion" | "createdAt"
>;

export function createBaccaratLocalState(): BaccaratLocalState {
  return {
    version: BACCARAT_LOCAL_STATE_VERSION,
    shoe: null,
    nextRoundNo: 1,
    recentRounds: [],
    recentCommandIds: [],
    stateVersion: 0,
    updatedAt: new Date(0).toISOString(),
  };
}

// The table as the screen shows it between rounds: open for the next bet.
export function getBaccaratLocalTableState(
  table: BaccaratLocalState,
): BaccaratTableState {
  return toTableState(toRuntime({ balance: "0", table }, 0));
}

// Places the bet (or none, to watch a round), deals the round from the shoe,
// reveals it card by card and settles it, in one step. Throws a
// BaccaratLocalError with the socket contract's codes when the bet is refused.
export function playBaccaratLocalRound(
  context: BaccaratLocalContext,
  input: {
    commandId: string;
    bet: { betType: BaccaratBetType; amount: string } | null;
  },
  options: BaccaratLocalOptions,
): BaccaratLocalResult {
  const commandId = normalizeCommandId(input.commandId);

  if (context.table.recentCommandIds.includes(commandId)) {
    return { ...context, steps: [] };
  }

  const runtime = toRuntime(context, options.nowMs);

  runtime.recentCommandIds = [...runtime.recentCommandIds, commandId].slice(
    -keptCommandIdCount,
  );

  if (input.bet) {
    placeBet(runtime, commandId, input.bet);
    runtime.clockMs += BACCARAT_LOCAL_BET_SETTLE_MS;
  }

  startDealing(runtime, options);
  runtime.clockMs += BACCARAT_LOCAL_DEALING_DELAY_MS;
  startNextReveal(runtime);

  while (runtime.phase === "SQUEEZE") {
    const activeReveal = requireActiveReveal(runtime);

    runtime.clockMs = Date.parse(activeReveal.endsAt ?? "");
    completeActiveReveal(runtime, activeReveal);

    if (runtime.phase === "SQUEEZE") {
      startNextReveal(runtime);
    }
  }

  settleRound(runtime);
  runtime.clockMs += BACCARAT_LOCAL_SETTLED_DISPLAY_MS;
  runtime.phase = "ROUND_END";
  runtime.roundEndsAt = new Date(
    runtime.clockMs + BACCARAT_LOCAL_ROUND_END_MS,
  ).toISOString();
  commit(runtime, null);
  runtime.clockMs += BACCARAT_LOCAL_ROUND_END_MS;
  resetRound(runtime, options);

  return toResult(runtime);
}

// Reads a stored table back. Returns null when the value is not a table this
// version wrote, so the caller can start a fresh one.
export function parseBaccaratLocalState(
  value: unknown,
): BaccaratLocalState | null {
  if (
    !isRecord(value) ||
    value.version !== BACCARAT_LOCAL_STATE_VERSION ||
    !isPositiveInteger(value.nextRoundNo) ||
    !Array.isArray(value.recentRounds) ||
    !value.recentRounds.every(isRoundResultView) ||
    !Array.isArray(value.recentCommandIds) ||
    !value.recentCommandIds.every(isCommandId) ||
    !isNonNegativeInteger(value.stateVersion) ||
    typeof value.updatedAt !== "string" ||
    Number.isNaN(Date.parse(value.updatedAt))
  ) {
    return null;
  }

  const shoe = value.shoe === null ? null : parseShoe(value.shoe);

  if (value.shoe !== null && shoe === null) {
    return null;
  }

  const recentRounds = (value.recentRounds as BaccaratRoundResultView[])
    .slice(-rules.resultHistoryLimit)
    .map((round) => ({ ...round }));
  const lastRoundNo = recentRounds.reduce(
    (highest, round) => Math.max(highest, round.roundNo),
    0,
  );

  return {
    version: BACCARAT_LOCAL_STATE_VERSION,
    shoe,
    nextRoundNo: Math.max(value.nextRoundNo, lastRoundNo + 1),
    recentRounds,
    recentCommandIds: value.recentCommandIds.slice(-keptCommandIdCount),
    stateVersion: value.stateVersion,
    updatedAt: value.updatedAt,
  };
}

function toRuntime(context: BaccaratLocalContext, nowMs: number): Runtime {
  const { table } = context;
  const shoe = table.shoe
    ? {
        shoeNo: table.shoe.shoeNo,
        cards: table.shoe.cards.map(decodeCard),
        cardsDealt: table.shoe.cardsDealt,
        cutCardPosition: table.shoe.cutCardPosition,
      }
    : null;
  const recentRounds = table.recentRounds.map((round) => ({ ...round }));

  return {
    phase: "WAITING_BETS",
    shoe,
    round: createWaitingRound(table.nextRoundNo, shoe),
    reveals: [],
    bet: null,
    recentRounds,
    roadmaps: buildBaccaratRoadmaps(recentRounds),
    roundEndsAt: null,
    recentCommandIds: [...table.recentCommandIds],
    version: table.stateVersion,
    updatedAt: table.updatedAt,
    balance: BigInt(context.balance),
    clockMs: nowMs,
    steps: [],
    pendingWalletUpdates: [],
  };
}

function toResult(runtime: Runtime): BaccaratLocalResult {
  const shoe = runtime.shoe;

  return {
    balance: runtime.balance.toString(),
    table: {
      version: BACCARAT_LOCAL_STATE_VERSION,
      shoe: shoe
        ? {
            shoeNo: shoe.shoeNo,
            cards: shoe.cards.map(encodeCard),
            cardsDealt: shoe.cardsDealt,
            cutCardPosition: shoe.cutCardPosition,
          }
        : null,
      nextRoundNo: runtime.round.roundNo,
      recentRounds: runtime.recentRounds.map((round) => ({ ...round })),
      recentCommandIds: runtime.recentCommandIds,
      stateVersion: runtime.version,
      updatedAt: runtime.updatedAt,
    },
    steps: runtime.steps,
  };
}

function createWaitingRound(
  roundNo: number,
  shoe: RuntimeShoe | null,
): RuntimeRound {
  return {
    roundId: `local-round-${roundNo}`,
    roundNo,
    shoeId: shoeIdFor(shoe?.shoeNo ?? 1),
    status: "WAITING_BETS",
    playerCards: [],
    bankerCards: [],
    playerTotal: null,
    bankerTotal: null,
    outcome: null,
    isNatural: false,
    totalCards: null,
  };
}

function placeBet(
  runtime: Runtime,
  commandId: string,
  input: { betType: BaccaratBetType; amount: string },
) {
  const betType = input.betType;

  if (!rules.betTypes.includes(betType)) {
    throw new BaccaratLocalError(
      "INVALID_BET_TYPE",
      "Choose Player, Banker, or Tie.",
    );
  }

  const amount = normalizeAmount(input.amount);

  if (amount < rules.minBet) {
    throw new BaccaratLocalError(
      "BET_TOO_LOW",
      `Bet amount must be at least ${rules.minBet}.`,
    );
  }

  if (amount > rules.maxMainBet) {
    throw new BaccaratLocalError(
      "BET_TOO_HIGH",
      `Bet amount must not exceed ${rules.maxMainBet}.`,
    );
  }

  if (amount > rules.maxTotalBetPerUser) {
    throw new BaccaratLocalError(
      "BET_TOO_HIGH",
      `Total bets for this round must not exceed ${rules.maxTotalBetPerUser}.`,
    );
  }

  if (amount > runtime.balance) {
    throw new BaccaratLocalError(
      "INSUFFICIENT_BALANCE",
      "Not enough points on this device.",
    );
  }

  const round = runtime.round;

  runtime.balance -= amount;
  runtime.pendingWalletUpdates.push({
    balance: runtime.balance.toString(),
    delta: (-amount).toString(),
    reason: "BET_PLACED",
    ledgerId: `local-ledger-${round.roundNo}-bet`,
  });
  runtime.bet = {
    betId: `local-bet-${round.roundNo}`,
    commandId,
    betType,
    amount,
    status: "PLACED",
    payoutAmount: null,
    netAmount: null,
  };

  const betDetail = {
    roundId: round.roundId,
    roundNo: round.roundNo,
    betId: runtime.bet.betId,
    commandId,
    betType,
    amount: amount.toString(),
  };

  commit(
    runtime,
    { type: "BET_PLACED", actorUserId: BACCARAT_LOCAL_PLAYER.userId, ...betDetail },
    (stateVersion, createdAt) => ({
      betAccepted: {
        tableId: BACCARAT_LOCAL_TABLE_ID,
        roundId: round.roundId,
        betId: betDetail.betId,
        commandId,
        betType,
        amount: betDetail.amount,
        status: "PLACED",
        stateVersion,
        createdAt,
      },
    }),
  );
}

function startDealing(runtime: Runtime, options: BaccaratLocalOptions) {
  if (!runtime.shoe || shouldStartNewShoe(runtime.shoe)) {
    runtime.shoe = createShoe((runtime.shoe?.shoeNo ?? 0) + 1, options);
    runtime.round.shoeId = shoeIdFor(runtime.shoe.shoeNo);
  }

  const shoe = runtime.shoe;
  const result = dealBaccaratRound(shoe.cards.slice(shoe.cardsDealt));
  const round = runtime.round;

  shoe.cardsDealt += result.consumedCards;
  round.status = "DEALING";
  round.playerCards = result.player.cards.map((card) => ({
    ...card,
    revealed: false,
  }));
  round.bankerCards = result.banker.cards.map((card) => ({
    ...card,
    revealed: false,
  }));
  round.playerTotal = result.player.total;
  round.bankerTotal = result.banker.total;
  round.outcome = result.outcome;
  round.isNatural = result.isNatural;
  round.totalCards = result.totalCards;
  runtime.reveals = buildRevealSlots(round).map((slot) => ({
    revealId: `${round.roundId}-${slot.toLowerCase()}`,
    slot,
    status: "PENDING",
    startedAt: null,
    endsAt: null,
    revealedAt: null,
    progress: 0,
  }));
  runtime.phase = "DEALING";
  commit(runtime, {
    type: "ROUND_STARTED",
    actorUserId: systemActor,
    roundId: round.roundId,
    roundNo: round.roundNo,
    shoeId: round.shoeId,
  });
}

function startNextReveal(runtime: Runtime) {
  const round = runtime.round;
  const reveal = runtime.reveals.find(
    (candidate) => candidate.status === "PENDING",
  );

  if (!reveal) {
    return;
  }

  reveal.status = "ACTIVE";
  reveal.progress = 0;
  reveal.startedAt = new Date(runtime.clockMs).toISOString();
  reveal.endsAt = new Date(
    runtime.clockMs + BACCARAT_LOCAL_REVEAL_MS,
  ).toISOString();
  runtime.phase = "SQUEEZE";
  round.status = "SQUEEZE";
  commit(runtime, {
    type: "SQUEEZE_STARTED",
    actorUserId: systemActor,
    roundId: round.roundId,
    roundNo: round.roundNo,
    revealId: reveal.revealId,
    slot: reveal.slot,
    progress: reveal.progress,
  });
}

function completeActiveReveal(runtime: Runtime, reveal: RuntimeReveal) {
  const round = runtime.round;
  const card = getSlotCard(round, reveal.slot);

  card.revealed = true;
  reveal.status = "REVEALED";
  reveal.progress = 100;
  reveal.revealedAt = new Date(runtime.clockMs).toISOString();

  if (!runtime.reveals.some((candidate) => candidate.status === "PENDING")) {
    runtime.phase = "SETTLING";
    round.status = "SETTLING";
  }

  const visibleCard = toVisibleCardView(reveal.slot, card);

  commit(
    runtime,
    {
      type: "CARD_REVEALED",
      actorUserId: systemActor,
      roundId: round.roundId,
      roundNo: round.roundNo,
      revealId: reveal.revealId,
      slot: reveal.slot,
      card: visibleCard,
    },
    (stateVersion, createdAt, state) => ({
      cardRevealed: {
        tableId: BACCARAT_LOCAL_TABLE_ID,
        roundId: round.roundId,
        revealId: reveal.revealId,
        slot: reveal.slot,
        card: visibleCard,
        nextReveal: state.reveal,
        player: state.player,
        banker: state.banker,
        stateVersion,
        createdAt,
      },
    }),
  );
}

function settleRound(runtime: Runtime) {
  const round = runtime.round;
  const outcome = round.outcome;
  const playerTotal = round.playerTotal;
  const bankerTotal = round.bankerTotal;
  const totalCards = round.totalCards;

  if (
    outcome === null ||
    playerTotal === null ||
    bankerTotal === null ||
    totalCards === null
  ) {
    throw new BaccaratLocalError(
      "INVALID_SETTLEMENT",
      "The round is missing its final result.",
    );
  }

  const bet = runtime.bet;
  const results: BaccaratRoundSettledPayload["results"] = [];

  if (bet) {
    const payout = calculateBaccaratPayout({
      betType: bet.betType,
      outcome,
      betAmount: bet.amount,
    });

    bet.status = "SETTLED";
    bet.payoutAmount = payout.payoutAmount;
    bet.netAmount = payout.netAmount;

    if (payout.payoutAmount > BigInt(0)) {
      runtime.balance += payout.payoutAmount;
      runtime.pendingWalletUpdates.push({
        balance: runtime.balance.toString(),
        delta: payout.payoutAmount.toString(),
        reason: payout.result === "PUSH" ? "PUSH_REFUND" : "PAYOUT",
        ledgerId: `local-ledger-${round.roundNo}-settlement`,
      });
    }

    results.push({
      playerId: BACCARAT_LOCAL_PLAYER.userId,
      nickname: BACCARAT_LOCAL_PLAYER.nickname,
      betType: bet.betType,
      outcome: payout.result,
      betAmount: bet.amount.toString(),
      payoutAmount: payout.payoutAmount.toString(),
      netAmount: payout.netAmount.toString(),
    });
  }

  round.status = "SETTLED";
  runtime.phase = "SETTLED";
  runtime.recentRounds = [
    ...runtime.recentRounds,
    {
      roundId: round.roundId,
      roundNo: round.roundNo,
      outcome,
      playerTotal,
      bankerTotal,
      isNatural: round.isNatural,
      totalCards,
    },
  ].slice(-rules.resultHistoryLimit);
  runtime.roadmaps = buildBaccaratRoadmaps(runtime.recentRounds);
  commit(
    runtime,
    {
      type: "ROUND_SETTLED",
      actorUserId: systemActor,
      roundId: round.roundId,
      roundNo: round.roundNo,
      outcome,
      roadmaps: runtime.roadmaps,
    },
    (stateVersion, createdAt) => ({
      roundSettled: {
        tableId: BACCARAT_LOCAL_TABLE_ID,
        roundId: round.roundId,
        outcome,
        playerTotal,
        bankerTotal,
        isNatural: round.isNatural,
        totalCards,
        results,
        roadmaps: runtime.roadmaps,
        stateVersion,
        createdAt,
      },
    }),
  );
}

function resetRound(runtime: Runtime, options: BaccaratLocalOptions) {
  // Like the server, the next round already knows its shoe: a fresh one when
  // the cut card came out or too few cards are left.
  if (runtime.shoe && shouldStartNewShoe(runtime.shoe)) {
    runtime.shoe = createShoe(runtime.shoe.shoeNo + 1, options);
  }

  runtime.round = createWaitingRound(runtime.round.roundNo + 1, runtime.shoe);
  runtime.reveals = [];
  runtime.bet = null;
  runtime.phase = "WAITING_BETS";
  runtime.roundEndsAt = null;
  commit(runtime, {
    type: "ROUND_RESET",
    actorUserId: systemActor,
    roundId: runtime.round.roundId,
    roundNo: runtime.round.roundNo,
  });
}

// Records one table update for the screen, like the server's bump and emit.
function commit(
  runtime: Runtime,
  pendingEvent:
    | (EventDetail & {
        type: BaccaratTableEventPayload["type"];
        actorUserId: string | null;
      })
    | null,
  buildExtras?: (
    stateVersion: number,
    createdAt: string,
    state: BaccaratTableState,
  ) => StepExtras,
) {
  runtime.version += 1;
  runtime.updatedAt = new Date(runtime.clockMs).toISOString();

  const state = toTableState(runtime);
  const extras = buildExtras?.(runtime.version, runtime.updatedAt, state) ?? {};

  runtime.steps.push({
    atMs: runtime.clockMs,
    state,
    event: pendingEvent
      ? {
          tableId: BACCARAT_LOCAL_TABLE_ID,
          ...pendingEvent,
          stateVersion: runtime.version,
          createdAt: runtime.updatedAt,
        }
      : null,
    betAccepted: extras.betAccepted ?? null,
    cardRevealed: extras.cardRevealed ?? null,
    roundSettled: extras.roundSettled ?? null,
    walletUpdates: runtime.pendingWalletUpdates.splice(0),
  });
}

function createShoe(shoeNo: number, options: BaccaratLocalOptions): RuntimeShoe {
  const cards = options.createShoe
    ? [...options.createShoe()]
    : shuffleDeck(createDeck(rules.deckCount), options.random);
  const cutCardPosition = Math.max(
    1,
    Math.min(
      cards.length,
      Math.floor((cards.length * rules.shoePenetrationPercent) / 100),
    ),
  );

  return { shoeNo, cards, cardsDealt: 0, cutCardPosition };
}

function shouldStartNewShoe(shoe: RuntimeShoe) {
  return (
    shoe.cards.length - shoe.cardsDealt < rules.minimumCardsBeforeRound ||
    shoe.cardsDealt >= shoe.cutCardPosition
  );
}

function shoeIdFor(shoeNo: number) {
  return `local-shoe-${shoeNo}`;
}

function buildRevealSlots(round: RuntimeRound): BaccaratRevealSlot[] {
  return [
    "PLAYER_CARD_1",
    "BANKER_CARD_1",
    "PLAYER_CARD_2",
    "BANKER_CARD_2",
    ...(round.playerCards[2] ? (["PLAYER_CARD_3"] as const) : []),
    ...(round.bankerCards[2] ? (["BANKER_CARD_3"] as const) : []),
  ];
}

function getSlotCard(round: RuntimeRound, slot: BaccaratRevealSlot) {
  const index = Number(slot.slice(-1)) - 1;
  const card = slot.startsWith("PLAYER")
    ? round.playerCards[index]
    : round.bankerCards[index];

  if (!card) {
    throw new BaccaratLocalError(
      "INVALID_REVEAL_ID",
      `The round has no card for ${slot}.`,
    );
  }

  return card;
}

function requireActiveReveal(runtime: Runtime) {
  const reveal = runtime.reveals.find(
    (candidate) => candidate.status === "ACTIVE",
  );

  if (!reveal) {
    throw new BaccaratLocalError("REVEAL_NOT_ACTIVE", "No card is revealing.");
  }

  return reveal;
}

function toTableState(runtime: Runtime): BaccaratTableState {
  const round = runtime.round;
  const activeReveal =
    runtime.reveals.find((reveal) => reveal.status === "ACTIVE") ?? null;

  return {
    tableId: BACCARAT_LOCAL_TABLE_ID,
    status: "OPEN",
    phase: runtime.phase,
    viewerCount: 1,
    round: toRoundSnapshot(runtime),
    betting: toBettingSnapshot(runtime),
    shoe: runtime.shoe ? toShoeSnapshot(runtime.shoe) : null,
    player: toHandSnapshot(round, "PLAYER", runtime.phase),
    banker: toHandSnapshot(round, "BANKER", runtime.phase),
    reveal: activeReveal ? toRevealSnapshot(activeReveal) : null,
    squeeze: activeReveal
      ? { ...toRevealSnapshot(activeReveal), status: "ACTIVE" }
      : null,
    roadmaps: runtime.roadmaps,
    recentRounds: runtime.recentRounds.map((entry) => ({ ...entry })),
    timers: {
      // No betting countdown on the device: the round deals on the bet.
      bettingEndsAt: null,
      revealEndsAt: activeReveal?.endsAt ?? null,
      roundEndsAt: runtime.roundEndsAt,
    },
    version: runtime.version,
    updatedAt: runtime.updatedAt,
  };
}

function toRoundSnapshot(runtime: Runtime): BaccaratTableState["round"] {
  const round = runtime.round;
  const showResult =
    runtime.phase === "SETTLING" ||
    runtime.phase === "SETTLED" ||
    runtime.phase === "ROUND_END" ||
    (runtime.reveals.length > 0 &&
      runtime.reveals.every((reveal) => reveal.status === "REVEALED")) ||
    round.status === "SETTLED";

  return {
    roundId: round.roundId,
    shoeId: round.shoeId,
    roundNo: round.roundNo,
    status: round.status,
    outcome: showResult ? round.outcome : null,
    resultFlags: {
      isNatural: showResult ? round.isNatural : false,
      totalCards: showResult ? round.totalCards : null,
    },
  };
}

function toBettingSnapshot(runtime: Runtime): BaccaratTableState["betting"] {
  const bet = runtime.bet;
  const totals = { player: BigInt(0), banker: BigInt(0), tie: BigInt(0) };

  if (bet) {
    if (bet.betType === "PLAYER") {
      totals.player += bet.amount;
    } else if (bet.betType === "BANKER") {
      totals.banker += bet.amount;
    } else {
      totals.tie += bet.amount;
    }
  }

  const myBet: BaccaratMyBetSnapshot | null = bet
    ? {
        betId: bet.betId,
        betType: bet.betType,
        betGroup: "MAIN",
        amount: bet.amount.toString(),
        status: bet.status,
        payoutAmount: bet.payoutAmount?.toString() ?? null,
        netAmount: bet.netAmount?.toString() ?? null,
      }
    : null;

  return {
    minBet: rules.minBet.toString(),
    maxMainBet: rules.maxMainBet.toString(),
    maxTotalBetPerUser: rules.maxTotalBetPerUser.toString(),
    canPlaceBet: runtime.phase === "WAITING_BETS",
    betTypes: [...rules.betTypes],
    totals: {
      player: totals.player.toString(),
      banker: totals.banker.toString(),
      tie: totals.tie.toString(),
    },
    participantCount: bet ? 1 : 0,
    myBet,
  };
}

function toShoeSnapshot(shoe: RuntimeShoe): BaccaratShoeSnapshot {
  const cardsTotal = shoe.cards.length;
  const cardsRemaining = cardsTotal - shoe.cardsDealt;

  return {
    shoeId: shoeIdFor(shoe.shoeNo),
    shoeNo: shoe.shoeNo,
    deckCount: rules.deckCount,
    cardsDealt: shoe.cardsDealt,
    cardsRemaining,
    penetrationPercent:
      cardsTotal > 0 ? Math.trunc((shoe.cardsDealt / cardsTotal) * 100) : 0,
    willShuffleAfterRound: shouldStartNewShoe(shoe),
  };
}

function toHandSnapshot(
  round: RuntimeRound,
  target: "PLAYER" | "BANKER",
  phase: BaccaratTablePhase,
): BaccaratHandSnapshot {
  const cards = target === "PLAYER" ? round.playerCards : round.bankerCards;
  const allRevealed = cards.length > 0 && cards.every((card) => card.revealed);
  const total = target === "PLAYER" ? round.playerTotal : round.bankerTotal;
  const isResultPhase =
    phase === "SETTLING" || phase === "SETTLED" || phase === "ROUND_END";

  return {
    cards: cards.map((card, index): BaccaratCardView => {
      const slot = `${target}_CARD_${index + 1}` as BaccaratRevealSlot;

      return card.revealed ? toVisibleCardView(slot, card) : { slot, hidden: true };
    }),
    total: isResultPhase || allRevealed ? total : null,
    isNatural: isResultPhase && round.isNatural,
  };
}

function toVisibleCardView(
  slot: BaccaratRevealSlot,
  card: BaccaratCard,
): BaccaratVisibleCardView {
  return {
    slot,
    rank: card.rank,
    suit: card.suit,
    value: getBaccaratCardValue(card) as BaccaratCardValue,
    hidden: false,
  };
}

function toRevealSnapshot(reveal: RuntimeReveal): BaccaratRevealSnapshot {
  return {
    revealId: reveal.revealId,
    slot: reveal.slot,
    squeezerUserId: null,
    status: reveal.status,
    startedAt: reveal.startedAt,
    endsAt: reveal.endsAt,
    revealedAt: reveal.revealedAt,
    progress: reveal.progress,
    isAutoReveal: true,
  };
}

function encodeCard(card: BaccaratCard): CardCode {
  return `${card.rank}${suitCodes[card.suit]}`;
}

function decodeCard(code: CardCode): BaccaratCard {
  const card = parseCardCode(code);

  if (!card) {
    throw new BaccaratLocalError("UNKNOWN_ERROR", `Unknown card ${code}.`);
  }

  return card;
}

function parseCardCode(code: unknown): BaccaratCard | null {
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

function normalizeCommandId(commandId: unknown) {
  if (!isCommandId(commandId)) {
    throw new BaccaratLocalError(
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
    throw new BaccaratLocalError(
      "INVALID_BET_AMOUNT",
      "Bet amount must be a whole number of points.",
    );
  }

  return BigInt(amount);
}

function parseShoe(value: unknown): BaccaratLocalShoe | null {
  const maxCards = rules.deckCount * cardsPerDeck;

  if (
    !isRecord(value) ||
    !isPositiveInteger(value.shoeNo) ||
    !Array.isArray(value.cards) ||
    value.cards.length < 4 ||
    value.cards.length > maxCards ||
    !value.cards.every((card) => parseCardCode(card) !== null) ||
    !isNonNegativeInteger(value.cardsDealt) ||
    value.cardsDealt > value.cards.length ||
    !isPositiveInteger(value.cutCardPosition) ||
    value.cutCardPosition > value.cards.length
  ) {
    return null;
  }

  return {
    shoeNo: value.shoeNo,
    cards: [...value.cards] as CardCode[],
    cardsDealt: value.cardsDealt,
    cutCardPosition: value.cutCardPosition,
  };
}

function isRoundResultView(value: unknown): value is BaccaratRoundResultView {
  return (
    isRecord(value) &&
    typeof value.roundId === "string" &&
    isPositiveInteger(value.roundNo) &&
    outcomes.includes(value.outcome as BaccaratRoundOutcome) &&
    isBaccaratTotal(value.playerTotal) &&
    isBaccaratTotal(value.bankerTotal) &&
    typeof value.isNatural === "boolean" &&
    isPositiveInteger(value.totalCards) &&
    value.totalCards >= 4 &&
    value.totalCards <= 6
  );
}

function isBaccaratTotal(value: unknown) {
  return isNonNegativeInteger(value) && value <= 9;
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
