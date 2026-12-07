import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";

import {
  buildRacingCard,
  buildRacingCardOddsBoard,
  getRacingCardOddsNumerator,
} from "./racing-card.js";
import {
  RACING_CARD_RACE_MODEL,
  buildRacingCardRaceTimeline,
} from "./racing-card-simulation.js";
import {
  RacingLocalError,
  claimRacingLocalDailyReward,
  createRacingLocalState,
  getRacingLocalDailyReward,
  getRacingLocalDate,
  getRacingLocalStateResponse,
  listRacingLocalBets,
  listRacingLocalRaces,
  parseRacingLocalState,
  startRacingLocalRace,
  type RacingLocalState,
} from "./racing-local.js";
import type { RacingSoloTicketRequest } from "./racing-solo.js";
import { calculateRacingPayoutAmount } from "./racing-tickets.js";

const startMs = Date.parse("2026-12-04T03:00:00.000Z");
let seedCounter = 0;
let raceCounter = 0;

function nextSeed() {
  seedCounter += 1;

  return createHash("sha256").update(`seed-${seedCounter}`).digest("hex");
}

function start(
  state: RacingLocalState,
  tickets: RacingSoloTicketRequest[],
  options: { commandId?: string; nowMs?: number; raceNo?: number } = {},
) {
  raceCounter += 1;

  return startRacingLocalRace(
    state,
    {
      commandId: options.commandId ?? `command-${raceCounter}`,
      raceNo: options.raceNo ?? state.nextRaceNo,
      tickets,
    },
    {
      nowMs: options.nowMs ?? startMs,
      createSeed: nextSeed,
      createRaceId: () => `race-${raceCounter}`,
    },
  );
}

function withBalance(balance: string): RacingLocalState {
  return { ...createRacingLocalState(), balance };
}

function assertRefused(run: () => unknown, code: string) {
  assert.throws(run, (error) => {
    assert.ok(error instanceof RacingLocalError);
    assert.equal(error.code, code);
    return true;
  });
}

test("the daily reward pays once per Korea-time day", () => {
  const morning = Date.parse("2026-12-04T14:59:59.000Z");
  const nextDay = Date.parse("2026-12-04T15:00:00.000Z");
  const first = claimRacingLocalDailyReward(createRacingLocalState(), morning);

  assert.equal(getRacingLocalDate(morning), "2026-12-04");
  assert.equal(getRacingLocalDate(nextDay), "2026-12-05");
  assert.equal(first.claimed, true);
  assert.equal(first.state.balance, "1000");
  assert.equal(first.reward.claimedToday, true);

  const again = claimRacingLocalDailyReward(first.state, morning);

  assert.equal(again.claimed, false);
  assert.equal(again.state, first.state);
  assert.equal(getRacingLocalDailyReward(first.state, nextDay).claimedToday, false);

  const tomorrow = claimRacingLocalDailyReward(first.state, nextDay);

  assert.equal(tomorrow.claimed, true);
  assert.equal(tomorrow.state.balance, "2000");
  assert.equal(tomorrow.state.lastDailyRewardDate, "2026-12-05");
});

test("a new device starts empty with the first race's card", () => {
  const response = getRacingLocalStateResponse(createRacingLocalState(), startMs);

  assert.equal(response.serverNowMs, startMs);
  assert.equal(response.viewer?.walletBalance, "0");
  assert.equal(response.nextRaceNo, 1);
  assert.equal(response.currentRace, null);
  assert.deepEqual(response.card, buildRacingCard(1));
  assert.deepEqual(
    response.horses,
    response.card.entries.map((entry) => ({
      horseId: entry.horseId,
      name: entry.name,
      silkColor: entry.silkColor,
      number: entry.number,
    })),
  );
  assert.equal(response.config.fieldSize, 6);
  assert.deepEqual(response.config.bettingLimits, {
    minBet: "100",
    maxBet: "6000",
  });
});

test("one win ticket on every horse pays exactly one, at its card odds", () => {
  const state = withBalance("1000");
  const card = buildRacingCard(1);
  const board = buildRacingCardOddsBoard(card, 9_000);
  const tickets = [1, 2, 3, 4, 5, 6].map((number) => ({
    betType: "WIN" as const,
    entryNumbers: [number],
    amount: "100",
  }));
  const { state: next, response } = start(state, tickets);
  const { race } = response;
  const winner = race.entries.find((entry) => entry.finalRank === 1);

  assert.equal(response.replayed, false);
  assert.equal(race.status, "SETTLED");
  assert.equal(race.raceNo, 1);
  assert.equal(race.distanceM, card.distanceM);
  assert.equal(response.nextRaceNo, 2);
  assert.ok(winner);
  assert.deepEqual(
    race.entries.map((entry) => [entry.number, entry.horseId, entry.name]),
    card.entries.map((entry) => [entry.number, entry.horseId, entry.name]),
  );
  assert.deepEqual(
    race.tickets.map((ticket) => ticket.status),
    race.tickets.map((ticket) =>
      ticket.selections[0]?.entryNo === winner.number ? "WON" : "LOST",
    ),
  );
  assert.deepEqual(
    race.tickets.map((ticket) => ticket.oddsNumerator),
    tickets.map((ticket) =>
      getRacingCardOddsNumerator(board, "WIN", ticket.entryNumbers),
    ),
  );

  const winnerOdds =
    getRacingCardOddsNumerator(board, "WIN", [winner.number]) ?? 0;
  const paid = Number(calculateRacingPayoutAmount(BigInt(100), winnerOdds));

  assert.equal(
    race.tickets.reduce((total, ticket) => total + Number(ticket.payoutAmount), 0),
    paid,
  );
  // 1000 - 600 staked + the winner's payout.
  assert.equal(response.walletBalance, String(1000 - 600 + paid));
  assert.equal(next.balance, String(1000 - 600 + paid));
});

test("every bet type settles at the card's odds", () => {
  let state = withBalance("1000000");

  for (let index = 0; index < 30; index += 1) {
    const card = buildRacingCard(state.nextRaceNo);
    const board = buildRacingCardOddsBoard(card, 9_000);
    const { state: next, response } = start(state, [
      { betType: "WIN", entryNumbers: [1], amount: "1000" },
      { betType: "PLACE", entryNumbers: [2], amount: "1000" },
      { betType: "QUINELLA", entryNumbers: [3, 1], amount: "1000" },
      { betType: "EXACTA", entryNumbers: [4, 5], amount: "1000" },
      { betType: "QUINELLA_PLACE", entryNumbers: [6, 2], amount: "1000" },
      { betType: "TRIO", entryNumbers: [1, 2, 3], amount: "1000" },
      { betType: "TRIFECTA", entryNumbers: [3, 2, 1], amount: "1000" },
    ]);

    for (const ticket of response.race.tickets) {
      const entryNumbers = ticket.selections.map(
        (selection) => selection.entryNo,
      );
      const odds = getRacingCardOddsNumerator(
        board,
        ticket.betType,
        entryNumbers,
      );

      assert.equal(ticket.oddsNumerator, odds);
      assert.equal(
        ticket.payoutAmount,
        ticket.status === "WON"
          ? calculateRacingPayoutAmount(BigInt(1000), odds ?? 0).toString()
          : "0",
      );
    }

    state = next;
  }
});

test("a settled race replays from its seed and card with the same finish", () => {
  const { response } = start(withBalance("1000"), [
    { betType: "TRIFECTA", entryNumbers: [2, 4, 6], amount: "100" },
  ]);
  const { race } = response;
  const card = buildRacingCard(1);

  assert.ok(race.seed);
  assert.match(race.seed, /^[0-9a-f]{64}$/);
  assert.deepEqual(race.card, {
    model: RACING_CARD_RACE_MODEL,
    pace: card.pace,
    entries: card.entries.map((entry) => ({
      number: entry.number,
      style: entry.style,
      condition: entry.condition,
      winOddsNumerator: getRacingCardOddsNumerator(
        buildRacingCardOddsBoard(card, 9_000),
        "WIN",
        [entry.number],
      ),
    })),
  });

  const replay = buildRacingCardRaceTimeline({
    seed: race.seed,
    distanceM: race.distanceM,
    tickIntervalMs: race.simulation.tickIntervalMs,
    entries: race.entries.map((entry, index) => ({
      raceEntryId: entry.raceEntryId,
      number: entry.number,
      style: race.card?.entries[index]?.style ?? "STALKER",
      finishedAtMs: entry.finishedAtMs ?? 0,
    })),
  }).final;
  const replayRanks = new Map(
    replay.map((entry) => [entry.raceEntryId, entry.finalRank]),
  );

  for (const entry of race.entries) {
    assert.equal(entry.finalRank, replayRanks.get(entry.raceEntryId));
  }

  assert.deepEqual(
    race.resultOrder,
    replay
      .slice()
      .sort((left, right) => left.finalRank - right.finalRank)
      .map((entry) => entry.raceEntryId),
  );

  const lastFinishMs = Math.max(...replay.map((entry) => entry.finishedAtMs));

  // A ten-second countdown, which the race screen's soundtrack is timed to.
  assert.equal(race.bettingClosesAt, new Date(startMs).toISOString());
  assert.equal(race.startedAt, new Date(startMs + 10_000).toISOString());
  assert.equal(
    race.finishedAt,
    new Date(startMs + 10_000 + Math.ceil(lastFinishMs)).toISOString(),
  );
});

test("the slip is checked like the server checks it", () => {
  const rich = withBalance("100000");

  assertRefused(
    () => start(createRacingLocalState(), [
      { betType: "WIN", entryNumbers: [1], amount: "100" },
    ]),
    "INSUFFICIENT_BALANCE",
  );
  assertRefused(
    () => start(rich, [{ betType: "WIN", entryNumbers: [1], amount: "99" }]),
    "BET_TOO_LOW",
  );
  assertRefused(
    () => start(rich, [{ betType: "WIN", entryNumbers: [1], amount: "6001" }]),
    "BET_TOO_HIGH",
  );
  assertRefused(() => start(rich, []), "INVALID_REQUEST");
  assertRefused(
    () =>
      start(
        rich,
        Array.from({ length: 11 }, () => ({
          betType: "WIN" as const,
          entryNumbers: [1],
          amount: "100",
        })),
      ),
    "INVALID_REQUEST",
  );

  const invalidTickets: unknown[] = [
    { betType: "SHOW", entryNumbers: [1], amount: "100" },
    { betType: "QUINELLA", entryNumbers: [1], amount: "100" },
    { betType: "QUINELLA", entryNumbers: [2, 2], amount: "100" },
    { betType: "WIN", entryNumbers: [7], amount: "100" },
    { betType: "WIN", entryNumbers: [1.5], amount: "100" },
    { betType: "WIN", entryNumbers: [1], amount: 100 },
    { betType: "WIN", entryNumbers: [1], amount: "0" },
    { betType: "WIN", entryNumbers: [1], amount: "-100" },
  ];

  for (const ticket of invalidTickets) {
    assertRefused(
      () =>
        startRacingLocalRace(
          rich,
          { commandId: "bad-ticket", raceNo: 1, tickets: [ticket] },
          {
            nowMs: startMs,
            createSeed: nextSeed,
            createRaceId: () => "unused",
          },
        ),
      "INVALID_REQUEST",
    );
  }

  assertRefused(
    () =>
      startRacingLocalRace(
        rich,
        {
          commandId: " ",
          raceNo: 1,
          tickets: [{ betType: "WIN", entryNumbers: [1], amount: "100" }],
        },
        { nowMs: startMs, createSeed: nextSeed, createRaceId: () => "unused" },
      ),
    "INVALID_REQUEST",
  );

  for (const raceNo of [undefined, 0, 1.5, "1"]) {
    assertRefused(
      () =>
        startRacingLocalRace(
          rich,
          {
            commandId: "bad-race",
            raceNo,
            tickets: [{ betType: "WIN", entryNumbers: [1], amount: "100" }],
          },
          {
            nowMs: startMs,
            createSeed: nextSeed,
            createRaceId: () => "unused",
          },
        ),
      "INVALID_REQUEST",
    );
  }
});

test("a slip picked from another race's card is refused", () => {
  const { state } = start(withBalance("1000"), [
    { betType: "WIN", entryNumbers: [1], amount: "100" },
  ]);

  // Race 1 has run; a slip still holding race 1's card cannot ride on race 2.
  assertRefused(
    () =>
      start(state, [{ betType: "WIN", entryNumbers: [2], amount: "100" }], {
        raceNo: 1,
      }),
    "RACE_CARD_CHANGED",
  );
  assertRefused(
    () =>
      start(state, [{ betType: "WIN", entryNumbers: [2], amount: "100" }], {
        raceNo: 3,
      }),
    "RACE_CARD_CHANGED",
  );
  assert.equal(
    start(state, [{ betType: "WIN", entryNumbers: [2], amount: "100" }])
      .response.race.raceNo,
    2,
  );
});

test("a refused slip leaves the state untouched", () => {
  const state = withBalance("150");

  assertRefused(
    () =>
      start(state, [
        { betType: "WIN", entryNumbers: [1], amount: "100" },
        { betType: "WIN", entryNumbers: [2], amount: "100" },
      ]),
    "INSUFFICIENT_BALANCE",
  );
  assert.equal(state.balance, "150");
  assert.equal(state.races.length, 0);
});

test("retrying a start returns the same race once", () => {
  const tickets = [
    { betType: "QUINELLA" as const, entryNumbers: [4, 2], amount: "200" },
  ];
  const first = start(withBalance("1000"), tickets, { commandId: "retry-me" });
  const again = start(
    first.state,
    [{ betType: "QUINELLA", entryNumbers: [2, 4], amount: "200" }],
    { commandId: "retry-me", nowMs: startMs + 1_000, raceNo: 1 },
  );

  assert.equal(again.response.replayed, true);
  assert.equal(again.state, first.state);
  assert.deepEqual(again.response.race, first.response.race);
  assert.equal(again.response.walletBalance, first.response.walletBalance);
  assert.deepEqual(
    first.response.race.tickets[0]?.selections.map((selection) => selection.entryNo),
    [2, 4],
  );
  assertRefused(
    () =>
      start(
        first.state,
        [{ betType: "QUINELLA", entryNumbers: [2, 4], amount: "300" }],
        { commandId: "retry-me", raceNo: 1 },
      ),
    "IDEMPOTENCY_CONFLICT",
  );
});

test("the race stays on screen until its result is over, then joins the history", () => {
  const { state, response } = start(withBalance("1000"), [
    { betType: "PLACE", entryNumbers: [3], amount: "300" },
  ]);
  const finishedAtMs = Date.parse(response.race.finishedAt ?? "");
  const roundEndMs = finishedAtMs + response.race.simulation.roundEndDelayMs;

  assert.equal(
    getRacingLocalStateResponse(state, startMs + 1_000).currentRace?.raceId,
    response.race.raceId,
  );
  assert.equal(getRacingLocalStateResponse(state, roundEndMs).currentRace, null);
  assert.deepEqual(listRacingLocalRaces(state, finishedAtMs - 1), []);

  const [listed] = listRacingLocalRaces(state, finishedAtMs);

  assert.equal(listed?.raceId, response.race.raceId);
  assert.equal(listed?.status, "SETTLED");
  assert.equal(listed?.entries.length, 6);

  const [bet] = listRacingLocalBets(state);

  assert.equal(bet?.raceId, response.race.raceId);
  assert.equal(bet?.betType, "PLACE");
  assert.equal(bet?.amount, "300");
  assert.equal(bet?.status, response.race.tickets[0]?.status);
  assert.equal(bet?.oddsNumerator, response.race.tickets[0]?.oddsNumerator);
});

test("history lists newest first and keeps the last fifty races", () => {
  let state = withBalance("1000000");

  for (let index = 0; index < 55; index += 1) {
    state = start(
      state,
      [
        { betType: "WIN", entryNumbers: [1], amount: "100" },
        { betType: "WIN", entryNumbers: [2], amount: "100" },
      ],
      { nowMs: startMs + index * 60_000 },
    ).state;
  }

  const later = startMs + 100 * 60_000;
  const races = listRacingLocalRaces(state, later, 50);
  const bets = listRacingLocalBets(state, 5);

  assert.equal(state.races.length, 50);
  assert.equal(state.nextRaceNo, 56);
  assert.equal(races.length, 50);
  assert.equal(races[0]?.raceNo, 55);
  assert.equal(races[49]?.raceNo, 6);
  assert.equal(listRacingLocalRaces(state, later).length, 8);
  assert.deepEqual(
    bets.map((bet) => bet.raceNo),
    [55, 55, 54, 54, 53],
  );
  assert.equal(listRacingLocalBets(state).length, 20);
});

test("a stored state reads back, and damaged parts are dropped", () => {
  const { state } = start(withBalance("1000"), [
    { betType: "EXACTA", entryNumbers: [1, 2], amount: "100" },
  ]);
  const stored = JSON.parse(JSON.stringify(state)) as RacingLocalState;

  assert.deepEqual(parseRacingLocalState(stored), state);
  assert.equal(parseRacingLocalState(null), null);
  assert.equal(parseRacingLocalState({ ...stored, version: 2 }), null);
  assert.equal(parseRacingLocalState({ ...stored, balance: "-5" }), null);
  assert.equal(parseRacingLocalState({ ...stored, balance: 5 }), null);

  const damaged = parseRacingLocalState({
    ...stored,
    nextRaceNo: 1,
    races: [...stored.races, { commandId: "x", fingerprint: "y", race: {} }],
  });

  assert.equal(damaged?.races.length, 1);
  // The next race number never falls back onto a stored race.
  assert.equal(damaged?.nextRaceNo, 2);

  const [record] = stored.races;

  assert.ok(record);

  const { card: _card, ...raceWithoutCard } = record.race;
  const beforeCards = {
    ...record,
    race: {
      ...raceWithoutCard,
      tickets: raceWithoutCard.tickets.map(
        ({ oddsNumerator: _odds, ...ticket }) => ticket,
      ),
    },
  };
  const old = parseRacingLocalState({ ...stored, races: [beforeCards] });

  assert.deepEqual(old?.races, [beforeCards]);
  assert.equal(
    listRacingLocalBets(old as RacingLocalState)[0]?.oddsNumerator,
    undefined,
  );

  const badCard = parseRacingLocalState({
    ...stored,
    races: [
      {
        ...record,
        race: { ...record.race, card: { ...record.race.card, model: "v9" } },
      },
    ],
  });

  assert.equal(badCard?.races.length, 0);
});
