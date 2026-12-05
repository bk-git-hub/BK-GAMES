import assert from "node:assert/strict";
import { test } from "node:test";

import {
  buildBaccaratRoadmaps,
  type BaccaratCard,
} from "@bk-games/game-engine";

import {
  BACCARAT_LOCAL_BET_SETTLE_MS,
  BACCARAT_LOCAL_DEALING_DELAY_MS,
  BACCARAT_LOCAL_REVEAL_MS,
  BACCARAT_LOCAL_ROUND_END_MS,
  BACCARAT_LOCAL_SETTLED_DISPLAY_MS,
  BaccaratLocalError,
  createBaccaratLocalState,
  getBaccaratLocalTableState,
  parseBaccaratLocalState,
  playBaccaratLocalRound,
  type BaccaratLocalContext,
  type BaccaratLocalOptions,
  type BaccaratLocalResult,
} from "./baccarat-local.js";
import type { BaccaratBetType } from "./socket-events.js";

const startMs = Date.parse("2026-12-05T03:00:00.000Z");
let commandCounter = 0;

const suits = {
  C: "clubs",
  D: "diamonds",
  H: "hearts",
  S: "spades",
} as const;

// "10H" -> { rank: "10", suit: "hearts" }
function cards(...codes: string[]): BaccaratCard[] {
  return codes.map((code) => ({
    rank: code.slice(0, -1) as BaccaratCard["rank"],
    suit: suits[code.slice(-1) as keyof typeof suits],
  }));
}

// A stacked shoe: the given cards first, then tens, which never draw a third
// card for anyone holding two of them.
function stacked(...codes: string[]) {
  return () => [...cards(...codes), ...cards(...Array(60).fill("KC"))];
}

function withBalance(balance: string): BaccaratLocalContext {
  return { balance, table: createBaccaratLocalState() };
}

function play(
  context: BaccaratLocalContext,
  bet: { betType: BaccaratBetType; amount: string } | null,
  overrides: Partial<BaccaratLocalOptions> & { commandId?: string } = {},
) {
  commandCounter += 1;

  return playBaccaratLocalRound(
    context,
    { commandId: overrides.commandId ?? `command-${commandCounter}`, bet },
    { nowMs: startMs, ...overrides },
  );
}

function stepOf(result: BaccaratLocalResult, type: string) {
  const step = result.steps.find((candidate) => candidate.event?.type === type);

  assert.ok(step, `expected a ${type} step`);
  return step;
}

function assertRefused(run: () => unknown, code: string) {
  assert.throws(run, (error) => {
    assert.ok(error instanceof BaccaratLocalError);
    assert.equal(error.code, code);
    return true;
  });
}

test("a fresh table is open for the first bet", () => {
  const state = getBaccaratLocalTableState(createBaccaratLocalState());

  assert.equal(state.tableId, "main");
  assert.equal(state.status, "OPEN");
  assert.equal(state.phase, "WAITING_BETS");
  assert.equal(state.round?.roundId, "local-round-1");
  assert.equal(state.round?.roundNo, 1);
  assert.equal(state.round?.status, "WAITING_BETS");
  assert.equal(state.round?.outcome, null);
  assert.equal(state.betting.canPlaceBet, true);
  assert.deepEqual(state.betting.betTypes, ["PLAYER", "BANKER", "TIE"]);
  assert.equal(state.betting.minBet, "100");
  assert.equal(state.betting.maxMainBet, "6000");
  assert.equal(state.betting.myBet, null);
  assert.deepEqual(state.player, { cards: [], total: null, isNatural: false });
  assert.deepEqual(state.banker, { cards: [], total: null, isNatural: false });
  assert.deepEqual(state.timers, {
    bettingEndsAt: null,
    revealEndsAt: null,
    roundEndsAt: null,
  });
  assert.deepEqual(state.roadmaps, {
    beadPlate: [],
    bigRoad: [],
    leadingTies: [],
  });
  assert.equal(state.shoe, null);
});

test("a round reveals card by card at the server's pace and pays the winner", () => {
  const result = play(
    withBalance("5000"),
    { betType: "PLAYER", amount: "1000" },
    { createShoe: stacked("9S", "2H", "KD", "3C") },
  );
  const dealAt = BACCARAT_LOCAL_BET_SETTLE_MS;
  const firstRevealAt = dealAt + BACCARAT_LOCAL_DEALING_DELAY_MS;
  const revealAt = (index: number) =>
    firstRevealAt + (index + 1) * BACCARAT_LOCAL_REVEAL_MS;
  const settledAt = revealAt(3);

  assert.deepEqual(
    result.steps.map((step) => [
      step.event?.type ?? null,
      step.state.phase,
      step.atMs - startMs,
    ]),
    [
      ["BET_PLACED", "WAITING_BETS", 0],
      ["ROUND_STARTED", "DEALING", dealAt],
      ["SQUEEZE_STARTED", "SQUEEZE", firstRevealAt],
      ["CARD_REVEALED", "SQUEEZE", revealAt(0)],
      ["SQUEEZE_STARTED", "SQUEEZE", revealAt(0)],
      ["CARD_REVEALED", "SQUEEZE", revealAt(1)],
      ["SQUEEZE_STARTED", "SQUEEZE", revealAt(1)],
      ["CARD_REVEALED", "SQUEEZE", revealAt(2)],
      ["SQUEEZE_STARTED", "SQUEEZE", revealAt(2)],
      ["CARD_REVEALED", "SETTLING", settledAt],
      ["ROUND_SETTLED", "SETTLED", settledAt],
      [null, "ROUND_END", settledAt + BACCARAT_LOCAL_SETTLED_DISPLAY_MS],
      [
        "ROUND_RESET",
        "WAITING_BETS",
        settledAt +
          BACCARAT_LOCAL_SETTLED_DISPLAY_MS +
          BACCARAT_LOCAL_ROUND_END_MS,
      ],
    ],
  );

  const betStep = result.steps[0];

  assert.deepEqual(
    betStep?.walletUpdates.map(({ balance, delta, reason }) => ({
      balance,
      delta,
      reason,
    })),
    [{ balance: "4000", delta: "-1000", reason: "BET_PLACED" }],
  );
  assert.equal(betStep?.betAccepted?.betType, "PLAYER");
  assert.equal(betStep?.betAccepted?.amount, "1000");
  assert.equal(betStep?.betAccepted?.roundId, "local-round-1");
  assert.equal(betStep?.state.betting.myBet?.status, "PLACED");
  assert.equal(betStep?.state.betting.totals.player, "1000");
  assert.equal(betStep?.state.betting.participantCount, 1);

  // Dealt face down: four hidden cards, no totals, no outcome yet.
  const dealt = stepOf(result, "ROUND_STARTED").state;

  assert.deepEqual(dealt.player.cards, [
    { slot: "PLAYER_CARD_1", hidden: true },
    { slot: "PLAYER_CARD_2", hidden: true },
  ]);
  assert.deepEqual(dealt.banker.cards, [
    { slot: "BANKER_CARD_1", hidden: true },
    { slot: "BANKER_CARD_2", hidden: true },
  ]);
  assert.equal(dealt.player.total, null);
  assert.equal(dealt.round?.outcome, null);
  assert.equal(dealt.betting.canPlaceBet, false);

  const firstSqueeze = result.steps[2]?.state;

  assert.equal(firstSqueeze?.reveal?.slot, "PLAYER_CARD_1");
  assert.equal(firstSqueeze?.reveal?.status, "ACTIVE");
  assert.equal(firstSqueeze?.reveal?.isAutoReveal, true);
  assert.equal(firstSqueeze?.squeeze?.status, "ACTIVE");
  assert.equal(
    Date.parse(firstSqueeze?.timers.revealEndsAt ?? "") -
      Date.parse(firstSqueeze?.reveal?.startedAt ?? ""),
    BACCARAT_LOCAL_REVEAL_MS,
  );

  const firstReveal = result.steps[3];

  assert.deepEqual(firstReveal?.cardRevealed?.card, {
    slot: "PLAYER_CARD_1",
    rank: "9",
    suit: "spades",
    value: 9,
    hidden: false,
  });
  assert.equal(firstReveal?.cardRevealed?.nextReveal, null);
  assert.equal(firstReveal?.state.reveal, null);

  const settled = stepOf(result, "ROUND_SETTLED");

  assert.equal(settled.state.round?.outcome, "PLAYER");
  assert.equal(settled.state.player.total, 9);
  assert.equal(settled.state.banker.total, 5);
  assert.equal(settled.state.player.isNatural, true);
  assert.equal(settled.state.betting.myBet?.status, "SETTLED");
  assert.equal(settled.state.betting.myBet?.payoutAmount, "2000");
  assert.equal(settled.state.betting.myBet?.netAmount, "1000");
  assert.deepEqual(settled.roundSettled?.results, [
    {
      playerId: "local-player",
      nickname: "Player",
      betType: "PLAYER",
      outcome: "WIN",
      betAmount: "1000",
      payoutAmount: "2000",
      netAmount: "1000",
    },
  ]);
  assert.deepEqual(
    settled.walletUpdates.map(({ balance, delta, reason }) => ({
      balance,
      delta,
      reason,
    })),
    [{ balance: "6000", delta: "2000", reason: "PAYOUT" }],
  );
  assert.equal(settled.state.recentRounds.length, 1);
  assert.equal(settled.state.roadmaps.beadPlate[0]?.outcome, "PLAYER");

  const roundEnd = result.steps[11]?.state;

  assert.equal(
    Date.parse(roundEnd?.timers.roundEndsAt ?? "") - Date.parse(roundEnd?.updatedAt ?? ""),
    BACCARAT_LOCAL_ROUND_END_MS,
  );

  const reset = result.steps[12]?.state;

  assert.equal(reset?.round?.roundId, "local-round-2");
  assert.equal(reset?.betting.myBet, null);
  assert.deepEqual(reset?.player.cards, []);
  assert.equal(result.balance, "6000");
  assert.equal(result.table.nextRoundNo, 2);
  assert.equal(result.table.shoe?.cardsDealt, 4);
  assert.deepEqual(getBaccaratLocalTableState(result.table), reset);
});

test("banker wins pay 0.95 to 1", () => {
  const result = play(
    withBalance("5000"),
    { betType: "BANKER", amount: "1000" },
    { createShoe: stacked("6S", "7H", "KD", "QC") },
  );
  const settled = stepOf(result, "ROUND_SETTLED");

  assert.equal(settled.state.round?.outcome, "BANKER");
  assert.equal(settled.roundSettled?.results[0]?.payoutAmount, "1950");
  assert.equal(result.balance, "5950");
});

test("a tie pays 8 to 1 and pushes player and banker bets", () => {
  const tieShoe = stacked("7S", "7H", "KD", "QC");
  const tie = play(
    withBalance("5000"),
    { betType: "TIE", amount: "100" },
    { createShoe: tieShoe },
  );

  assert.equal(stepOf(tie, "ROUND_SETTLED").state.round?.outcome, "TIE");
  assert.equal(tie.balance, "5800");

  const push = play(
    withBalance("5000"),
    { betType: "PLAYER", amount: "100" },
    { createShoe: tieShoe },
  );
  const settled = stepOf(push, "ROUND_SETTLED");

  assert.equal(settled.roundSettled?.results[0]?.outcome, "PUSH");
  assert.deepEqual(
    settled.walletUpdates.map(({ delta, reason }) => ({ delta, reason })),
    [{ delta: "100", reason: "PUSH_REFUND" }],
  );
  assert.equal(push.balance, "5000");
});

test("a losing bet has no payout line", () => {
  const result = play(
    withBalance("5000"),
    { betType: "TIE", amount: "100" },
    { createShoe: stacked("6S", "7H", "KD", "QC") },
  );
  const settled = stepOf(result, "ROUND_SETTLED");

  assert.deepEqual(settled.walletUpdates, []);
  assert.equal(settled.roundSettled?.results[0]?.outcome, "LOSE");
  assert.equal(settled.roundSettled?.results[0]?.netAmount, "-100");
  assert.equal(result.balance, "4900");
});

test("third cards come out after the first four, player first", () => {
  // Player 2+3 = 5 draws a 5; banker 4 draws against a five.
  const result = play(
    withBalance("5000"),
    { betType: "BANKER", amount: "100" },
    { createShoe: stacked("2S", "KH", "3D", "4C", "5H", "AS") },
  );
  const reveals = result.steps
    .filter((step) => step.event?.type === "CARD_REVEALED")
    .map((step) => step.event?.slot);
  const settled = stepOf(result, "ROUND_SETTLED");

  assert.deepEqual(reveals, [
    "PLAYER_CARD_1",
    "BANKER_CARD_1",
    "PLAYER_CARD_2",
    "BANKER_CARD_2",
    "PLAYER_CARD_3",
    "BANKER_CARD_3",
  ]);
  assert.equal(stepOf(result, "ROUND_STARTED").state.player.cards.length, 3);
  assert.equal(settled.state.player.total, 0);
  assert.equal(settled.state.banker.total, 5);
  assert.equal(settled.state.round?.outcome, "BANKER");
  assert.equal(settled.roundSettled?.totalCards, 6);
  assert.equal(settled.state.player.isNatural, false);
  assert.equal(result.table.shoe?.cardsDealt, 6);
});

test("a round can be dealt without a bet", () => {
  const result = play(withBalance("5000"), null, {
    createShoe: stacked("9S", "2H", "KD", "3C"),
  });

  assert.equal(result.steps[0]?.event?.type, "ROUND_STARTED");
  assert.equal(result.steps[0]?.atMs, startMs);
  assert.deepEqual(stepOf(result, "ROUND_SETTLED").roundSettled?.results, []);
  assert.equal(result.balance, "5000");
  assert.equal(result.table.recentRounds.length, 1);
});

test("bets outside the limits or the balance are refused", () => {
  const context = withBalance("5000");
  const bet = (betType: string, amount: string, balance = "5000") =>
    play(
      { ...context, balance },
      { betType: betType as BaccaratBetType, amount },
      { createShoe: stacked("9S", "2H", "KD", "3C") },
    );

  assertRefused(() => bet("PLAYER", "50"), "BET_TOO_LOW");
  assertRefused(() => bet("PLAYER", "6100", "10000"), "BET_TOO_HIGH");
  assertRefused(() => bet("PLAYER", "1000", "999"), "INSUFFICIENT_BALANCE");
  assertRefused(() => bet("DRAGON", "100"), "INVALID_BET_TYPE");
  assertRefused(() => bet("PLAYER", "1e3"), "INVALID_BET_AMOUNT");
  assertRefused(
    () => play(context, null, { commandId: "" }),
    "INVALID_COMMAND_ID",
  );
});

test("a retried bet changes nothing", () => {
  const first = play(
    withBalance("5000"),
    { betType: "PLAYER", amount: "100" },
    { commandId: "retry-me", createShoe: stacked("9S", "2H", "KD", "3C") },
  );
  const retried = play(
    first,
    { betType: "PLAYER", amount: "100" },
    { commandId: "retry-me" },
  );

  assert.deepEqual(retried.steps, []);
  assert.deepEqual(retried.table, first.table);
  assert.equal(retried.balance, first.balance);
});

test("the shoe changes after the cut card and keeps the books over many rounds", () => {
  let seed = 11;
  const random = () => {
    seed = (seed * 1_103_515_245 + 12_345) % 2 ** 31;
    return seed / 2 ** 31;
  };
  let context = withBalance("1000000");
  const shoesSeen = new Set<number>();
  const betTypes: BaccaratBetType[] = ["PLAYER", "BANKER", "TIE"];

  for (let roundIndex = 0; roundIndex < 200; roundIndex += 1) {
    const before = BigInt(context.balance);
    const dealtBefore =
      context.table.shoe && context.table.shoe.cardsDealt;
    const result = play(
      context,
      roundIndex % 4 === 3
        ? null
        : { betType: betTypes[roundIndex % 3] ?? "PLAYER", amount: "500" },
      { random },
    );
    const deltas = result.steps.flatMap((step) =>
      step.walletUpdates.map((update) => BigInt(update.delta)),
    );
    const settled = stepOf(result, "ROUND_SETTLED");
    const outcome = settled.state.round?.outcome;
    const { player, banker } = settled.state;

    assert.equal(
      BigInt(result.balance) - before,
      deltas.reduce((total, delta) => total + delta, 0n),
    );
    assert.ok(player.total !== null && banker.total !== null);
    assert.equal(
      outcome,
      player.total > banker.total
        ? "PLAYER"
        : banker.total > player.total
          ? "BANKER"
          : "TIE",
    );
    assert.ok(
      [...player.cards, ...banker.cards].every((card) => card.hidden === false),
    );

    const shoe = result.table.shoe;

    assert.ok(shoe);
    assert.equal(shoe.cards.length, 416);
    assert.equal(shoe.cutCardPosition, 312);
    assert.ok(shoe.cardsDealt < shoe.cutCardPosition);

    if (dealtBefore !== null && shoe.shoeNo === context.table.shoe?.shoeNo) {
      assert.ok(shoe.cardsDealt > dealtBefore);
    }

    shoesSeen.add(shoe.shoeNo);
    context = result;
  }

  assert.ok(shoesSeen.size >= 4, "200 rounds go through several shoes");
  assert.equal(context.table.recentRounds.length, 72);
  assert.equal(context.table.nextRoundNo, 201);
  assert.deepEqual(
    getBaccaratLocalTableState(context.table).roadmaps,
    buildBaccaratRoadmaps(context.table.recentRounds),
  );
});

test("a stored table reads back; damaged ones do not", () => {
  const played = play(
    withBalance("5000"),
    { betType: "PLAYER", amount: "100" },
  );
  const stored = parseBaccaratLocalState(
    JSON.parse(JSON.stringify(played.table)) as unknown,
  );

  assert.deepEqual(stored, played.table);

  const damaged = (patch: Record<string, unknown>) =>
    parseBaccaratLocalState({ ...played.table, ...patch });

  assert.equal(parseBaccaratLocalState(null), null);
  assert.equal(damaged({ version: 2 }), null);
  assert.equal(damaged({ nextRoundNo: 0 }), null);
  assert.equal(
    damaged({ shoe: { ...played.table.shoe, cards: ["1X"] } }),
    null,
  );
  assert.equal(
    damaged({ shoe: { ...played.table.shoe, cardsDealt: 9_999 } }),
    null,
  );
  assert.equal(
    damaged({ recentRounds: [{ roundId: "x", roundNo: 1, outcome: "DRAGON" }] }),
    null,
  );
  assert.deepEqual(
    parseBaccaratLocalState(createBaccaratLocalState()),
    createBaccaratLocalState(),
  );
});
