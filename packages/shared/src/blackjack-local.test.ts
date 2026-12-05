import assert from "node:assert/strict";
import { test } from "node:test";

import type { BlackjackCard } from "@bk-games/game-engine";

import {
  BLACKJACK_LOCAL_DEALER_STEP_MS,
  BLACKJACK_LOCAL_DEALING_STEP_MS,
  BlackjackLocalError,
  actBlackjackLocal,
  createBlackjackLocalState,
  getBlackjackLocalTableState,
  leaveBlackjackLocalSeat,
  parseBlackjackLocalState,
  placeBlackjackLocalBet,
  startBlackjackLocalRound,
  takeBlackjackLocalSeat,
  type BlackjackLocalContext,
  type BlackjackLocalOptions,
  type BlackjackLocalResult,
} from "./blackjack-local.js";
import type { BlackjackPlayerAction } from "./socket-events.js";

const startMs = Date.parse("2026-12-05T03:00:00.000Z");
let idCounter = 0;
let commandCounter = 0;

const suits = {
  C: "clubs",
  D: "diamonds",
  H: "hearts",
  S: "spades",
} as const;

// "10H" -> { rank: "10", suit: "hearts" }
function cards(...codes: string[]): BlackjackCard[] {
  return codes.map((code) => ({
    rank: code.slice(0, -1) as BlackjackCard["rank"],
    suit: suits[code.slice(-1) as keyof typeof suits],
  }));
}

// A stacked shoe: the given cards first, then low cards that keep any hand
// that has to draw out of trouble predictable.
function stacked(...codes: string[]) {
  return () => [...cards(...codes), ...cards(...Array(40).fill("2C"))];
}

function options(
  overrides: Partial<BlackjackLocalOptions> = {},
): BlackjackLocalOptions {
  return {
    nowMs: startMs,
    createId: () => {
      idCounter += 1;
      return `id-${idCounter}`;
    },
    ...overrides,
  };
}

function nextCommandId() {
  commandCounter += 1;
  return `command-${commandCounter}`;
}

function withBalance(balance: string): BlackjackLocalContext {
  return { balance, table: createBlackjackLocalState() };
}

function seatAndBet(
  context: BlackjackLocalContext,
  bets: Record<number, string>,
): BlackjackLocalContext {
  let current = context;

  for (const [seatNo, amount] of Object.entries(bets)) {
    current = takeBlackjackLocalSeat(
      current,
      { seatNo: Number(seatNo) },
      options(),
    );
    current = placeBlackjackLocalBet(
      current,
      { commandId: nextCommandId(), seatNo: Number(seatNo), amount },
      options(),
    );
  }

  return current;
}

function deal(context: BlackjackLocalContext, shoe: () => BlackjackCard[]) {
  return startBlackjackLocalRound(
    context,
    { commandId: nextCommandId() },
    options({ createShoe: shoe }),
  );
}

function act(
  context: BlackjackLocalContext,
  seatNo: number,
  action: BlackjackPlayerAction,
  nowMs = startMs + 10_000,
) {
  return actBlackjackLocal(
    context,
    { commandId: nextCommandId(), seatNo, action },
    options({ nowMs }),
  );
}

function lastStep(result: BlackjackLocalResult) {
  const step = result.steps[result.steps.length - 1];

  assert.ok(step, "expected at least one step");
  return step;
}

function settledStep(result: BlackjackLocalResult) {
  const step = result.steps.find(
    (candidate) => candidate.event?.type === "ROUND_SETTLED",
  );

  assert.ok(step, "expected the round to settle");
  return step;
}

function assertRefused(run: () => unknown, code: string) {
  assert.throws(run, (error) => {
    assert.ok(error instanceof BlackjackLocalError);
    assert.equal(error.code, code);
    return true;
  });
}

test("a fresh table waits for a seat with the main-table limits", () => {
  const state = getBlackjackLocalTableState(createBlackjackLocalState());

  assert.equal(state.tableId, "main");
  assert.equal(state.status, "OPEN");
  assert.equal(state.phase, "WAITING");
  assert.deepEqual(state.seats, []);
  assert.deepEqual(state.bettingLimits, {
    minInitialBet: "100",
    maxInitialBet: "6000",
    maxTotalBetPerSeat: "24000",
    maxTotalBetPerUser: "42000",
  });
  assert.deepEqual(state.dealer, { cards: [], visibleScore: null, score: null });
  assert.deepEqual(state.timers, { phaseEndsAt: null, turnEndsAt: null });
});

test("taking a seat and betting debits the device wallet once", () => {
  const seated = takeBlackjackLocalSeat(
    withBalance("1000"),
    { seatNo: 3 },
    options(),
  );

  assert.equal(seated.table.phase, "WAITING_BETS");
  assert.equal(lastStep(seated).event?.type, "SEAT_TAKEN");
  assert.equal(lastStep(seated).event?.seatNo, 3);

  const commandId = nextCommandId();
  const bet = placeBlackjackLocalBet(
    seated,
    { commandId, seatNo: 3, amount: "300" },
    options(),
  );
  const step = lastStep(bet);
  const seat = step.state.seats[0];

  assert.equal(bet.balance, "700");
  assert.equal(step.event?.type, "BET_PLACED");
  assert.deepEqual(
    step.walletUpdates.map(({ balance, delta, reason }) => ({
      balance,
      delta,
      reason,
    })),
    [{ balance: "700", delta: "-300", reason: "BET_PLACED" }],
  );
  assert.equal(seat?.betAmount, "300");
  assert.equal(seat?.handStatus, "BET_PLACED");
  assert.equal(seat?.userId, "local-player");

  const retried = placeBlackjackLocalBet(
    bet,
    { commandId, seatNo: 3, amount: "300" },
    options(),
  );

  assert.equal(retried.balance, "700");
  assert.deepEqual(retried.steps, []);
  assert.deepEqual(retried.table, bet.table);
});

test("bets outside the limits or the balance are refused", () => {
  const seated = takeBlackjackLocalSeat(
    withBalance("5000"),
    { seatNo: 1 },
    options(),
  );
  const bet = (context: BlackjackLocalContext, amount: string, seatNo = 1) =>
    placeBlackjackLocalBet(
      context,
      { commandId: nextCommandId(), seatNo, amount },
      options(),
    );

  assertRefused(() => bet(seated, "50"), "BET_TOO_LOW");
  assertRefused(() => bet(seated, "6100"), "BET_TOO_HIGH");
  assertRefused(() => bet(seated, "12.5"), "INVALID_BET_AMOUNT");
  assertRefused(() => bet(seated, "100", 2), "SEAT_NOT_OCCUPIED");
  assertRefused(
    () => bet({ ...seated, balance: "99" }, "100"),
    "INSUFFICIENT_BALANCE",
  );
  assertRefused(() => bet(bet(seated, "100"), "100"), "BET_ALREADY_PLACED");
  assertRefused(
    () =>
      takeBlackjackLocalSeat(seated, { seatNo: 8 }, options()),
    "INVALID_SEAT_NO",
  );
  assertRefused(
    () =>
      placeBlackjackLocalBet(
        seated,
        { commandId: "", seatNo: 1, amount: "100" },
        options(),
      ),
    "INVALID_COMMAND_ID",
  );
});

test("seven seats can hold at most 42,000 points of bets", () => {
  const full = seatAndBet(withBalance("100000"), {
    1: "6000",
    2: "6000",
    3: "6000",
    4: "6000",
    5: "6000",
    6: "6000",
    7: "6000",
  });

  assert.equal(full.balance, "58000");
  assert.equal(full.table.seats.length, 7);
});

test("a seat with a bet cannot be left; the last seat out empties the table", () => {
  const withBet = seatAndBet(withBalance("1000"), { 2: "100" });

  assertRefused(
    () => leaveBlackjackLocalSeat(withBet, { seatNo: 2 }, options()),
    "SEAT_HAS_ACTIVE_BET",
  );

  const seated = takeBlackjackLocalSeat(
    withBalance("1000"),
    { seatNo: 2 },
    options(),
  );
  const left = leaveBlackjackLocalSeat(seated, { seatNo: 2 }, options());

  assert.equal(left.table.phase, "WAITING");
  assert.equal(lastStep(left).event?.type, "SEAT_LEFT");
});

test("dealing needs a bet", () => {
  const seated = takeBlackjackLocalSeat(
    withBalance("1000"),
    { seatNo: 1 },
    options(),
  );

  assertRefused(() => deal(seated, stacked()), "ACTION_NOT_ALLOWED");
});

test("the deal follows the server's order and pace, then waits for the player", () => {
  const table = seatAndBet(withBalance("1000"), { 1: "100", 4: "200" });
  const dealt = deal(table, stacked("10S", "8H", "9D", "7C", "8C", "9H"));
  const types = dealt.steps.map((step) => step.event?.type);

  assert.deepEqual(types, [
    "ROUND_STARTED",
    "CARD_DEALT",
    "CARD_DEALT",
    "CARD_DEALT",
    "CARD_DEALT",
    "CARD_DEALT",
    "DEALER_HOLE_CARD_DEALT",
  ]);
  assert.deepEqual(
    dealt.steps.map((step) => step.atMs - startMs),
    [0, 1, 2, 3, 4, 5, 6].map((index) => index * BLACKJACK_LOCAL_DEALING_STEP_MS),
  );
  assert.deepEqual(
    dealt.steps.slice(1).map((step) => step.event?.cardTarget),
    [
      { type: "PLAYER", seatNo: 1, handNo: 1, cardIndex: 0 },
      { type: "PLAYER", seatNo: 4, handNo: 1, cardIndex: 0 },
      { type: "DEALER", cardIndex: 0, hidden: false },
      { type: "PLAYER", seatNo: 1, handNo: 1, cardIndex: 1 },
      { type: "PLAYER", seatNo: 4, handNo: 1, cardIndex: 1 },
      { type: "DEALER", cardIndex: 1, hidden: true },
    ],
  );
  assert.deepEqual(lastStep(dealt).event?.card, { hidden: true });

  const state = lastStep(dealt).state;
  const [seat1, seat4] = state.seats;

  assert.equal(dealt.table.phase, "PLAYER_TURNS");
  assert.equal(state.phase, "PLAYER_TURNS");
  assert.deepEqual(state.round?.currentTurnSeatNo, 1);
  assert.deepEqual(state.round?.currentTurnHandNo, 1);
  assert.deepEqual(state.dealer.cards, [
    { rank: "9", suit: "diamonds" },
    { hidden: true },
  ]);
  assert.equal(state.dealer.visibleScore, 9);
  assert.equal(state.dealer.score, null);
  assert.equal(seat1?.score, 17);
  assert.deepEqual(seat1?.availableActions, [
    "HIT",
    "STAND",
    "DOUBLE",
    "SURRENDER",
  ]);
  assert.equal(seat1?.isCurrentTurn, true);
  assert.equal(seat4?.score, 16);
  assert.deepEqual(seat4?.availableActions, []);
  assert.equal(dealt.balance, "700");
});

test("standing plays the dealer out at the server's pace and pays a push back", () => {
  const table = seatAndBet(withBalance("1000"), { 1: "100" });
  const dealt = deal(table, stacked("10S", "9H", "7D", "8C"));
  const stood = act(dealt, 1, "STAND");

  assert.deepEqual(
    stood.steps.map((step) => [step.event?.type, step.state.phase]),
    [
      ["PLAYER_ACTED", "DEALER_TURN"],
      ["DEALER_HOLE_CARD_REVEALED", "DEALER_TURN"],
      ["DEALER_PLAYED", "SETTLING"],
      ["ROUND_SETTLED", "SETTLED"],
      ["ROUND_RESET", "WAITING_BETS"],
    ],
  );
  assert.deepEqual(
    stood.steps.map((step) => step.atMs - (startMs + 10_000)),
    [
      0,
      BLACKJACK_LOCAL_DEALER_STEP_MS,
      2 * BLACKJACK_LOCAL_DEALER_STEP_MS,
      2 * BLACKJACK_LOCAL_DEALER_STEP_MS,
      2 * BLACKJACK_LOCAL_DEALER_STEP_MS,
    ],
  );

  const settled = settledStep(stood);
  const seat = settled.state.seats[0];

  assert.equal(settled.state.dealer.score, 17);
  assert.equal(seat?.outcome, "PUSH");
  assert.equal(seat?.outcomeReason, "STANDARD");
  assert.equal(seat?.payoutAmount, "100");
  assert.equal(seat?.netAmount, "0");
  assert.deepEqual(
    settled.walletUpdates.map(({ delta, reason }) => ({ delta, reason })),
    [{ delta: "100", reason: "PUSH_REFUND" }],
  );
  assert.equal(stood.balance, "1000");
  assert.equal(stood.table.phase, "WAITING_BETS");
  assert.equal(stood.table.round, null);
  assert.deepEqual(stood.table.seats, [
    { seatNo: 1, status: "OCCUPIED", bet: null, hands: null },
  ]);
});

test("a natural blackjack pays 3:2 without a dealer turn", () => {
  const table = seatAndBet(withBalance("1000"), { 1: "100" });
  const dealt = deal(table, stacked("AS", "9H", "KD", "7C"));
  const settled = settledStep(dealt);
  const seat = settled.state.seats[0];

  assert.deepEqual(
    dealt.steps.slice(-3).map((step) => [step.event?.type, step.state.phase]),
    [
      ["DEALER_HOLE_CARD_DEALT", "SETTLING"],
      ["ROUND_SETTLED", "SETTLED"],
      ["ROUND_RESET", "WAITING_BETS"],
    ],
  );
  assert.equal(settled.state.dealer.score, 16);
  assert.equal(seat?.outcome, "WIN");
  assert.equal(seat?.outcomeReason, "NATURAL_BLACKJACK");
  assert.equal(seat?.payoutAmount, "250");
  assert.equal(dealt.balance, "1150");
});

test("the dealer peeks under an ace and ends the round on a blackjack", () => {
  const table = seatAndBet(withBalance("1000"), { 1: "100" });
  const dealt = deal(table, stacked("10S", "AH", "9D", "KC"));

  assert.deepEqual(
    dealt.steps.slice(-5).map((step) => [step.event?.type, step.state.phase]),
    [
      ["DEALER_HOLE_CARD_DEALT", "DEALER_TURN"],
      ["DEALER_HOLE_CARD_REVEALED", "DEALER_TURN"],
      ["DEALER_PLAYED", "SETTLING"],
      ["ROUND_SETTLED", "SETTLED"],
      ["ROUND_RESET", "WAITING_BETS"],
    ],
  );

  const seat = settledStep(dealt).state.seats[0];

  assert.equal(seat?.outcome, "LOSE");
  assert.equal(seat?.outcomeReason, "DEALER_BLACKJACK");
  assert.equal(seat?.payoutAmount, "0");
  assert.equal(dealt.balance, "900");
});

test("a blackjack against a dealer blackjack pushes", () => {
  const table = seatAndBet(withBalance("1000"), { 1: "100" });
  const dealt = deal(table, stacked("AS", "KH", "QD", "AC"));
  const seat = settledStep(dealt).state.seats[0];

  assert.equal(seat?.outcome, "PUSH");
  assert.equal(seat?.outcomeReason, "DEALER_BLACKJACK");
  assert.equal(dealt.balance, "1000");
});

test("doubling takes one card for twice the bet", () => {
  const table = seatAndBet(withBalance("1000"), { 1: "100" });
  const dealt = deal(table, stacked("6S", "6H", "5D", "10C", "10S", "9H"));
  const doubled = act(dealt, 1, "DOUBLE");
  const firstStep = doubled.steps[0];

  assert.equal(firstStep?.event?.type, "PLAYER_ACTED");
  assert.deepEqual(
    firstStep?.walletUpdates.map(({ delta, reason }) => ({ delta, reason })),
    [{ delta: "-100", reason: "DOUBLE_BET" }],
  );
  assert.equal(firstStep?.state.seats[0]?.betAmount, "200");
  assert.equal(firstStep?.state.seats[0]?.hands[0]?.handStatus, "DOUBLED");
  assert.equal(firstStep?.state.seats[0]?.hands[0]?.score, 21);

  const settled = settledStep(doubled);
  const seat = settled.state.seats[0];

  // Dealer 16 draws the 9 and busts.
  assert.equal(settled.state.dealer.score, 25);
  assert.equal(seat?.outcome, "WIN");
  assert.equal(seat?.outcomeReason, "DEALER_BUST");
  assert.equal(seat?.payoutAmount, "400");
  assert.equal(doubled.balance, "1200");
});

test("doubling needs the points for the second bet", () => {
  const table = seatAndBet(withBalance("150"), { 1: "100" });
  const dealt = deal(table, stacked("6S", "6H", "5D", "10C"));

  assertRefused(() => act(dealt, 1, "DOUBLE"), "INSUFFICIENT_BALANCE");
});

test("a split deals the new hand first and plays the hands in order", () => {
  const table = seatAndBet(withBalance("1000"), { 1: "100" });
  const dealt = deal(table, stacked("8S", "10H", "8D", "7C", "3S", "2H"));

  assert.deepEqual(lastStep(dealt).state.seats[0]?.availableActions, [
    "HIT",
    "STAND",
    "DOUBLE",
    "SPLIT",
    "SURRENDER",
  ]);

  const split = act(dealt, 1, "SPLIT");
  const splitState = split.steps[0]?.state;
  const hands = splitState?.seats[0]?.hands;

  assert.deepEqual(
    split.steps[0]?.walletUpdates.map(({ delta, reason }) => ({
      delta,
      reason,
    })),
    [{ delta: "-100", reason: "SPLIT_BET" }],
  );
  assert.equal(splitState?.seats[0]?.betAmount, "200");
  assert.deepEqual(
    hands?.map((hand) => [hand.handNo, hand.score, hand.handStatus]),
    [
      [1, 10, "PLAYING"],
      [2, 11, "PLAYING"],
    ],
  );
  // Split hands cannot double or surrender at this table.
  assert.deepEqual(hands?.[0]?.availableActions, ["HIT", "STAND"]);
  assert.equal(splitState?.round?.currentTurnHandNo, 1);

  const firstStand = act(split, 1, "STAND");

  assert.equal(firstStand.table.phase, "PLAYER_TURNS");
  assert.equal(firstStand.table.round?.currentTurnHandNo, 2);

  const secondStand = act(firstStand, 1, "STAND");
  const settled = settledStep(secondStand);

  assert.deepEqual(
    settled.state.seats[0]?.hands.map((hand) => [
      hand.handNo,
      hand.outcome,
      hand.payoutAmount,
    ]),
    [
      [1, "LOSE", "0"],
      [2, "LOSE", "0"],
    ],
  );
  assert.equal(secondStand.balance, "800");
});

test("split aces take one card each and stand", () => {
  const table = seatAndBet(withBalance("1000"), { 1: "100" });
  const dealt = deal(
    table,
    stacked("AS", "9H", "AD", "8C", "KS", "9D"),
  );
  const split = act(dealt, 1, "SPLIT");
  const settled = settledStep(split);

  assert.deepEqual(
    settled.state.seats[0]?.hands.map((hand) => [
      hand.handNo,
      hand.score,
      hand.handStatus,
      hand.outcome,
      hand.outcomeReason,
      hand.payoutAmount,
    ]),
    // A split 21 is not a natural: it pays even money.
    [
      [1, 20, "STOOD", "WIN", "STANDARD", "200"],
      [2, 21, "STOOD", "WIN", "STANDARD", "200"],
    ],
  );
  assert.equal(split.balance, "1200");
});

test("surrender returns half the bet; the dealer still plays out", () => {
  const table = seatAndBet(withBalance("1000"), { 1: "100" });
  const dealt = deal(table, stacked("10S", "9H", "6D", "8C"));
  const surrendered = act(dealt, 1, "SURRENDER");
  const settled = settledStep(surrendered);

  assert.equal(surrendered.steps[1]?.event?.type, "DEALER_HOLE_CARD_REVEALED");
  assert.equal(settled.state.seats[0]?.outcomeReason, "SURRENDER");
  assert.equal(settled.state.seats[0]?.payoutAmount, "50");
  assert.deepEqual(
    settled.walletUpdates.map(({ delta, reason }) => ({ delta, reason })),
    [{ delta: "50", reason: "SURRENDER_REFUND" }],
  );
  assert.equal(surrendered.balance, "950");
});

test("a bust loses even when the dealer busts too", () => {
  const table = seatAndBet(withBalance("1000"), { 1: "100" });
  const dealt = deal(table, stacked("10S", "6H", "6D", "10C", "KS", "QH"));
  const hit = act(dealt, 1, "HIT");
  const settled = settledStep(hit);

  assert.equal(hit.steps[0]?.state.seats[0]?.handStatus, "BUSTED");
  assert.equal(settled.state.dealer.score, 26);
  assert.equal(settled.state.seats[0]?.outcomeReason, "PLAYER_BUST");
  assert.equal(hit.balance, "900");
});

test("hitting to 21 stands the hand automatically", () => {
  const table = seatAndBet(withBalance("1000"), { 1: "100" });
  const dealt = deal(table, stacked("10S", "9H", "6D", "8C", "5S"));
  const hit = act(dealt, 1, "HIT");

  assert.equal(hit.steps[0]?.state.seats[0]?.handStatus, "STOOD");
  assert.equal(settledStep(hit).state.seats[0]?.outcome, "WIN");
  assert.equal(hit.balance, "1100");
});

test("seats without a bet sit out the round and come back after it", () => {
  const table = takeBlackjackLocalSeat(
    seatAndBet(withBalance("1000"), { 2: "100" }),
    { seatNo: 5 },
    options(),
  );
  const dealt = deal(table, stacked("10S", "9H", "7D", "8C"));

  assert.deepEqual(
    lastStep(dealt).state.seats.map((seat) => [seat.seatNo, seat.status]),
    [
      [2, "OCCUPIED"],
      [5, "SITTING_OUT"],
    ],
  );
  assert.equal(
    dealt.steps.filter((step) => step.event?.type === "CARD_DEALT").length,
    3,
  );

  const stood = act(dealt, 2, "STAND");

  assert.deepEqual(
    stood.table.seats.map((seat) => [seat.seatNo, seat.status]),
    [
      [2, "OCCUPIED"],
      [5, "OCCUPIED"],
    ],
  );
});

test("only the hand on turn can act", () => {
  const table = seatAndBet(withBalance("1000"), { 1: "100", 2: "100" });
  const dealt = deal(table, stacked("10S", "9S", "9H", "7D", "8D", "8C"));

  assertRefused(() => act(dealt, 2, "STAND"), "NOT_YOUR_TURN");
  assertRefused(() => act(dealt, 1, "SPLIT"), "ACTION_NOT_ALLOWED");
  assertRefused(() => act(dealt, 1, "INSURANCE"), "ACTION_NOT_ALLOWED");
  assertRefused(() => act(table, 1, "STAND"), "ROUND_NOT_ACTIVE");
  assertRefused(
    () =>
      takeBlackjackLocalSeat(dealt, { seatNo: 3 }, options()),
    "BETTING_CLOSED",
  );
  assertRefused(
    () => deal(dealt, stacked()),
    "BETTING_CLOSED",
  );
});

test("a retried action changes nothing", () => {
  const table = seatAndBet(withBalance("1000"), { 1: "100" });
  const dealt = deal(table, stacked("10S", "9H", "6D", "8C"));
  const commandId = nextCommandId();
  const hit = actBlackjackLocal(
    dealt,
    { commandId, seatNo: 1, action: "HIT" },
    options(),
  );
  const retried = actBlackjackLocal(
    hit,
    { commandId, seatNo: 1, action: "HIT" },
    options(),
  );

  assert.deepEqual(retried.steps, []);
  assert.deepEqual(retried.table, hit.table);
  assert.equal(retried.balance, hit.balance);
});

test("a stored player turn reads back and plays on", () => {
  const table = seatAndBet(withBalance("1000"), { 1: "100" });
  const dealt = deal(table, stacked("10S", "9H", "7D", "8C"));
  const stored = parseBlackjackLocalState(
    JSON.parse(JSON.stringify(dealt.table)) as unknown,
  );

  assert.deepEqual(stored, dealt.table);
  assert.ok(stored);
  assert.deepEqual(
    getBlackjackLocalTableState(stored),
    lastStep(dealt).state,
  );

  const stood = act({ balance: dealt.balance, table: stored }, 1, "STAND");

  assert.equal(settledStep(stood).state.seats[0]?.outcome, "PUSH");
});

test("damaged tables do not read back", () => {
  const table = seatAndBet(withBalance("1000"), { 1: "100" });
  const dealt = deal(table, stacked("10S", "9H", "7D", "8C"));
  const damaged = (patch: Record<string, unknown>) =>
    parseBlackjackLocalState({ ...dealt.table, ...patch });

  assert.equal(parseBlackjackLocalState(null), null);
  assert.equal(parseBlackjackLocalState({ version: 2 }), null);
  assert.equal(damaged({ phase: "DEALING" }), null);
  assert.equal(damaged({ round: null }), null);
  assert.equal(
    damaged({ round: { ...dealt.table.round, shoe: ["11Z"] } }),
    null,
  );
  assert.equal(
    damaged({ round: { ...dealt.table.round, currentTurnSeatNo: 4 } }),
    null,
  );
  assert.equal(
    damaged({
      seats: [{ seatNo: 1, status: "OCCUPIED", bet: null, hands: [] }],
    }),
    null,
  );
  assert.deepEqual(
    parseBlackjackLocalState(JSON.parse(JSON.stringify(table.table))),
    table.table,
  );
});

test("random rounds always settle back to the table and keep the books", () => {
  let seed = 7;
  const random = () => {
    seed = (seed * 1_103_515_245 + 12_345) % 2 ** 31;
    return seed / 2 ** 31;
  };
  let context = seatAndBet(withBalance("200000"), {});

  context = takeBlackjackLocalSeat(context, { seatNo: 1 }, options());
  context = takeBlackjackLocalSeat(context, { seatNo: 6 }, options());

  for (let round = 0; round < 300; round += 1) {
    const balanceBefore = BigInt(context.balance);
    let deltaTotal = 0n;
    const record = (result: BlackjackLocalResult) => {
      for (const step of result.steps) {
        for (const update of step.walletUpdates) {
          deltaTotal += BigInt(update.delta);
          assert.ok(BigInt(update.balance) >= 0n);
        }
      }
      return result;
    };

    for (const seatNo of [1, 6]) {
      context = record(
        placeBlackjackLocalBet(
          context,
          { commandId: nextCommandId(), seatNo, amount: "500" },
          options(),
        ),
      );
    }

    context = record(
      startBlackjackLocalRound(
        context,
        { commandId: nextCommandId() },
        options({ random }),
      ),
    );

    let guard = 0;

    while (context.table.phase === "PLAYER_TURNS") {
      guard += 1;
      assert.ok(guard < 40, "the round must finish");

      const state = getBlackjackLocalTableState(context.table);
      const seat = state.seats.find((candidate) => candidate.isCurrentTurn);

      assert.ok(seat);

      const hand = seat.hands.find((candidate) => candidate.isCurrentTurn);
      const actions = hand?.availableActions ?? [];
      const action: BlackjackPlayerAction = actions.includes("SPLIT")
        ? "SPLIT"
        : actions.includes("DOUBLE") && hand?.score === 11
          ? "DOUBLE"
          : (hand?.score ?? 21) < 17
            ? "HIT"
            : "STAND";

      context = record(act(context, seat.seatNo, action));
    }

    assert.equal(context.table.phase, "WAITING_BETS");
    assert.equal(context.table.round, null);
    assert.equal(BigInt(context.balance) - balanceBefore, deltaTotal);
  }
});
