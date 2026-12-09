import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";

import { buildRacingCard, getRacingCardOddsNumerator } from "./racing-card.js";
import {
  RACING_CARD_RACE_MODEL,
  buildRacingCardRaceTimeline,
} from "./racing-card-simulation.js";
import {
  addRacingRaceToRecords,
  buildRacingMarketOddsBoard,
  getRacingDistanceBand,
  getRacingPreseasonRecords,
} from "./racing-form.js";
import {
  RACING_LOCAL_COUNTDOWN_MS,
  RacingLocalError,
  buildRacingLocalOddsBoard,
  buyRacingLocalTip,
  claimRacingLocalDailyReward,
  createRacingLocalState,
  getRacingLocalConfig,
  getRacingLocalDailyReward,
  getRacingLocalDate,
  getRacingLocalHeldWinnings,
  getRacingLocalStateResponse,
  listRacingLocalBets,
  listRacingLocalRaces,
  parseRacingLocalState,
  startRacingLocalRace,
  type RacingLocalCountdown,
  type RacingLocalState,
} from "./racing-local.js";
import type { RacingSoloTicketRequest } from "./racing-solo.js";
import { calculateRacingPayoutAmount } from "./racing-tickets.js";
import {
  RACING_TIPSTERS,
  getRacingTips,
  isRacingTipHit,
  type RacingTipsterId,
} from "./racing-tipsters.js";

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
  options: {
    commandId?: string;
    nowMs?: number;
    raceNo?: number;
    countdown?: RacingLocalCountdown;
  } = {},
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
      countdown: options.countdown,
    },
  );
}

function withBalance(balance: string): RacingLocalState {
  return { ...createRacingLocalState(), balance };
}

let buyCounter = 0;

function buy(
  state: RacingLocalState,
  tipsterId: RacingTipsterId,
  options: {
    commandId?: string;
    raceNo?: number;
    createSeed?: () => string;
  } = {},
) {
  buyCounter += 1;

  return buyRacingLocalTip(
    state,
    {
      commandId: options.commandId ?? `buy-${buyCounter}`,
      raceNo: options.raceNo ?? state.nextRaceNo,
      tipsterId,
    },
    { nowMs: startMs, createSeed: options.createSeed ?? nextSeed },
  );
}

// The odds the next race sells at, as the player sees them.
function cardOdds(state: RacingLocalState) {
  return buildRacingLocalOddsBoard(
    getRacingLocalStateResponse(state, startMs).card,
    9_000,
  );
}

function noSeed(): string {
  throw new Error("The race already has a seed.");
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

  const card = buildRacingCard(1);
  const records = getRacingPreseasonRecords();
  const { chances } = buildRacingMarketOddsBoard(card, records, 9_000);
  const band = getRacingDistanceBand(card.distanceM);

  assert.equal(response.card.raceNo, 1);
  assert.equal(response.card.distanceM, card.distanceM);
  assert.equal(response.card.pace, card.pace);
  assert.deepEqual(
    response.card.entries,
    card.entries.map((entry, index) => {
      const record = records[entry.horseId];

      assert.ok(record);

      // Only the record and the crowd's chance: no stats, day or form.
      return {
        horseId: entry.horseId,
        name: entry.name,
        silkColor: entry.silkColor,
        number: entry.number,
        style: entry.style,
        marketChance: chances[index],
        form: {
          starts: record.starts,
          wins: record.wins,
          rankTotal: record.rankTotal,
          bandStarts: record.bands[band].starts,
          bandRankTotal: record.bands[band].rankTotal,
          recent: record.recent.map((run) => ({
            rank: run.rank,
            distanceM: run.distanceM,
          })),
        },
      };
    }),
  );
  assert.ok(response.card.entries.every((entry) => entry.form.starts > 0));
  assert.deepEqual(
    response.horses,
    response.card.entries.map((entry) => ({
      horseId: entry.horseId,
      name: entry.name,
      silkColor: entry.silkColor,
      number: entry.number,
    })),
  );
  assert.deepEqual(
    response.tipsters.map((tipster) => [
      tipster.id,
      tipster.price,
      tipster.record.races,
      tipster.tip,
    ]),
    [
      ["chairman", "100000", 0, null],
      ["granny", "3000", 0, null],
      ["excel", "1000", 0, null],
      ["dream", "200", 0, null],
    ],
  );
  assert.equal(response.config.fieldSize, 6);
  assert.deepEqual(response.config.bettingLimits, {
    minBet: "100",
    maxBet: null,
  });
});

test("one win ticket on every horse pays exactly one, at its card odds", () => {
  const state = withBalance("1000");
  const card = buildRacingCard(1);
  const board = cardOdds(state);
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
    const board = cardOdds(state);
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
  const before = withBalance("1000");
  const shown = getRacingLocalStateResponse(before, startMs).card;
  const board = cardOdds(before);
  const { response } = start(before, [
    { betType: "TRIFECTA", entryNumbers: [2, 4, 6], amount: "100" },
  ]);
  const { race } = response;
  const card = buildRacingCard(1);

  assert.ok(race.seed);
  assert.match(race.seed, /^[0-9a-f]{64}$/);
  // The card as the player saw it: the records before the race.
  assert.deepEqual(race.card, {
    model: RACING_CARD_RACE_MODEL,
    pace: card.pace,
    entries: card.entries.map((entry, index) => ({
      number: entry.number,
      style: entry.style,
      condition: entry.condition,
      winOddsNumerator: getRacingCardOddsNumerator(board, "WIN", [
        entry.number,
      ]),
      form: shown.entries[index]?.form,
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
  assert.equal(race.simulation.prestartMs, RACING_LOCAL_COUNTDOWN_MS.standard);
  assert.equal(race.bettingClosesAt, new Date(startMs).toISOString());
  assert.equal(race.startedAt, new Date(startMs + 10_000).toISOString());
  assert.equal(
    race.finishedAt,
    new Date(startMs + 10_000 + Math.ceil(lastFinishMs)).toISOString(),
  );
});

test("a quick start counts three seconds down, and the race keeps it", () => {
  const tickets = [
    { betType: "WIN" as const, entryNumbers: [5], amount: "100" },
  ];
  const { state, response } = start(withBalance("1000"), tickets, {
    commandId: "quick-start",
    countdown: "quick",
  });
  const { race } = response;
  const standard = getRacingLocalConfig().simulation;

  assert.equal(RACING_LOCAL_COUNTDOWN_MS.quick, 3_000);
  // Only the countdown changes; the race runs on the standard clock.
  assert.deepEqual(race.simulation, { ...standard, prestartMs: 3_000 });
  assert.equal(standard.prestartMs, RACING_LOCAL_COUNTDOWN_MS.standard);
  assert.equal(race.bettingClosesAt, new Date(startMs).toISOString());
  assert.equal(race.startedAt, new Date(startMs + 3_000).toISOString());

  const lastFinishMs = Math.max(
    ...race.entries.map((entry) => entry.finishedAtMs ?? 0),
  );

  // The finish moves with the countdown.
  assert.equal(
    race.finishedAt,
    new Date(startMs + 3_000 + Math.ceil(lastFinishMs)).toISOString(),
  );

  // A retried start returns the stored race, whatever countdown it asks for.
  const again = start(state, tickets, {
    commandId: "quick-start",
    raceNo: race.raceNo,
  });

  assert.equal(again.response.replayed, true);
  assert.equal(again.response.race.simulation.prestartMs, 3_000);
  assert.equal(again.response.race.startedAt, race.startedAt);

  // And the stored race reads back with its countdown.
  const stored = JSON.parse(JSON.stringify(state)) as RacingLocalState;

  assert.equal(
    parseRacingLocalState(stored)?.races[0]?.race.simulation.prestartMs,
    3_000,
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
  // One ticket can stake the whole wallet.
  const allIn = start(rich, [
    { betType: "WIN", entryNumbers: [1], amount: "100000" },
  ]);

  assert.equal(allIn.state.races.length, 1);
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

test("a race adds its result to the horses' records", () => {
  const state = withBalance("1000");
  const { state: next, response } = start(state, [
    { betType: "WIN", entryNumbers: [1], amount: "100" },
  ]);
  const card = buildRacingCard(1);

  assert.deepEqual(
    next.records,
    addRacingRaceToRecords(state.records, {
      raceNo: 1,
      distanceM: card.distanceM,
      results: response.race.entries.map((entry) => ({
        horseId: entry.horseId,
        rank: entry.finalRank ?? 0,
      })),
    }),
  );

  // None of the next card's horses ran, so its records and odds are the same
  // whatever the race on screen does.
  const nextCard = getRacingLocalStateResponse(next, startMs).card;

  assert.ok(
    nextCard.entries.every((entry) =>
      card.entries.every((ran) => ran.horseId !== entry.horseId),
    ),
  );
  assert.deepEqual(
    nextCard,
    getRacingLocalStateResponse({ ...state, nextRaceNo: 2 }, startMs).card,
  );
});

test("a bought pick charges once and reads the race the start then runs", () => {
  const state = withBalance("5000");
  const bought = buy(state, "granny", { commandId: "pick-1" });
  const { tip } = bought.response;

  assert.equal(bought.response.replayed, false);
  assert.equal(bought.response.walletBalance, "2000");
  assert.equal(bought.state.balance, "2000");
  assert.equal(bought.state.nextRace?.raceNo, 1);
  assert.equal(tip.tipsterId, "granny");
  assert.equal(tip.entryNumbers.length, 3);
  assert.equal(new Set(tip.entryNumbers).size, 3);
  assert.ok(tip.line.length > 0);

  // Only the bought pick shows, and the odds stay as they were.
  const view = getRacingLocalStateResponse(bought.state, startMs);

  assert.deepEqual(
    view.tipsters.map((tipster) => tipster.tip),
    [null, tip, null, null],
  );
  assert.deepEqual(view.card, getRacingLocalStateResponse(state, startMs).card);

  // A retry, or buying the same pick again, charges nothing.
  const retried = buy(bought.state, "granny", {
    commandId: "pick-1",
    createSeed: noSeed,
  });

  assert.equal(retried.response.replayed, true);
  assert.equal(retried.state, bought.state);
  assert.deepEqual(retried.response.tip, tip);

  const again = buy(bought.state, "granny", { createSeed: noSeed });

  assert.equal(again.response.replayed, true);
  assert.equal(again.state, bought.state);
  assertRefused(
    () => buy(bought.state, "excel", { commandId: "pick-1" }),
    "IDEMPOTENCY_CONFLICT",
  );

  // A second pick reads the same race.
  const second = buy(bought.state, "dream", {
    commandId: "pick-2",
    createSeed: noSeed,
  });

  assert.equal(second.state.balance, "1800");
  assert.equal(second.state.nextRace?.seed, bought.state.nextRace?.seed);

  // The race runs from the seed the first pick drew.
  const { state: after, response } = startRacingLocalRace(
    second.state,
    {
      commandId: "race-after-picks",
      raceNo: 1,
      tickets: [
        { betType: "WIN", entryNumbers: [tip.entryNumbers[0]], amount: "1000" },
      ],
    },
    { nowMs: startMs, createSeed: noSeed, createRaceId: () => "race-picks" },
  );
  const { race } = response;
  const finishOrder = race.entries
    .slice()
    .sort((left, right) => (left.finalRank ?? 0) - (right.finalRank ?? 0))
    .map((entry) => entry.number);

  assert.equal(race.seed, bought.state.nextRace?.seed);
  assert.equal(after.nextRace, null);
  assert.deepEqual(
    race.tips,
    getRacingTips({
      card: buildRacingCard(1),
      records: state.records,
      seed: race.seed ?? "",
      finishOrder,
    }).map((raceTip) =>
      raceTip.tipsterId === "granny"
        ? { ...raceTip, purchase: { commandId: "pick-1", price: "3000" } }
        : raceTip.tipsterId === "dream"
          ? { ...raceTip, purchase: { commandId: "pick-2", price: "200" } }
          : raceTip,
    ),
  );
  assert.deepEqual(
    race.tips?.find((raceTip) => raceTip.tipsterId === "granny")?.entryNumbers,
    tip.entryNumbers,
  );

  // The buy command still returns its pick; a new one is for the next race.
  const late = buy(after, "granny", {
    commandId: "pick-1",
    raceNo: 1,
    createSeed: noSeed,
  });

  assert.equal(late.response.replayed, true);
  assert.deepEqual(late.response.tip, tip);
  assertRefused(() => buy(after, "granny", { raceNo: 1 }), "RACE_CARD_CHANGED");
});

test("a pick is refused without enough points or for an unknown tipster", () => {
  const poor = withBalance("2999");

  assertRefused(() => buy(poor, "granny"), "INSUFFICIENT_BALANCE");
  assert.equal(buy(poor, "excel").state.balance, "1999");
  assertRefused(() => buy(poor, "excel", { raceNo: 2 }), "RACE_CARD_CHANGED");

  const invalidRequests: unknown[] = [
    null,
    { commandId: "pick", raceNo: 1, tipsterId: "oracle" },
    { commandId: " ", raceNo: 1, tipsterId: "granny" },
    { commandId: "pick", raceNo: 0, tipsterId: "granny" },
    { commandId: "pick", raceNo: "1", tipsterId: "granny" },
  ];

  for (const request of invalidRequests) {
    assertRefused(
      () =>
        buyRacingLocalTip(poor, request, {
          nowMs: startMs,
          createSeed: nextSeed,
        }),
      "INVALID_REQUEST",
    );
  }
});

test("tipsters are scored on the device's finished races", () => {
  const { state, response } = start(withBalance("1000"), [
    { betType: "WIN", entryNumbers: [1], amount: "100" },
  ]);
  const finishedAtMs = Date.parse(response.race.finishedAt ?? "");
  const finishOrder = response.race.entries
    .slice()
    .sort((left, right) => (left.finalRank ?? 0) - (right.finalRank ?? 0))
    .map((entry) => entry.number);

  // The race on screen does not count until its last horse is home.
  assert.ok(
    getRacingLocalStateResponse(state, finishedAtMs - 1).tipsters.every(
      (tipster) => tipster.record.races === 0,
    ),
  );

  const { tipsters } = getRacingLocalStateResponse(state, finishedAtMs);

  assert.deepEqual(
    tipsters.map((tipster) => tipster.id),
    RACING_TIPSTERS.map((tipster) => tipster.id),
  );

  for (const tipster of tipsters) {
    const tip = response.race.tips?.find(
      (candidate) => candidate.tipsterId === tipster.id,
    );

    assert.ok(tip);
    assert.equal(tip.purchase, undefined);
    assert.equal(tipster.record.races, 1);

    for (const betType of ["WIN", "PLACE", "TRIO", "TRIFECTA"] as const) {
      assert.equal(
        tipster.record.hits[betType],
        isRacingTipHit(tip.entryNumbers, betType, finishOrder) ? 1 : 0,
      );
    }
  }
});

test("records and a bought pick read back; a device from before them rebuilds", () => {
  const raced = start(withBalance("5000"), [
    { betType: "WIN", entryNumbers: [1], amount: "100" },
  ]).state;
  const bought = buy(raced, "excel").state;
  const stored = JSON.parse(JSON.stringify(bought)) as Record<string, unknown>;
  const nextRace = stored.nextRace as Record<string, unknown>;

  assert.deepEqual(parseRacingLocalState(stored), bought);

  // A device from before records and tipsters.
  const { records: _records, nextRace: _nextRace, ...before } = stored;
  const rebuilt = parseRacingLocalState(before);

  assert.deepEqual(rebuilt?.records, raced.records);
  assert.equal(rebuilt?.nextRace, null);
  assert.deepEqual(
    parseRacingLocalState({ ...stored, records: { "stable-1": {} } })?.records,
    raced.records,
  );

  // A pick for a race that has run, or a damaged one, is dropped.
  assert.equal(
    parseRacingLocalState({ ...stored, nextRace: { ...nextRace, raceNo: 1 } })
      ?.nextRace,
    null,
  );
  assert.equal(
    parseRacingLocalState({
      ...stored,
      nextRace: { ...nextRace, purchases: [{ tipsterId: "oracle" }] },
    })?.nextRace,
    null,
  );

  // A race with damaged picks is dropped like any damaged race.
  const [record] = bought.races;

  assert.ok(record);
  assert.equal(
    parseRacingLocalState({
      ...stored,
      races: [
        {
          ...record,
          race: {
            ...record.race,
            tips: [{ tipsterId: "granny", entryNumbers: [1, 1, 2], line: "" }],
          },
        },
      ],
    })?.races.length,
    0,
  );
});

test("a race's winnings are held until its last horse crosses the line", () => {
  const seed = "c".repeat(64);
  const run = (tickets: RacingSoloTicketRequest[]) =>
    startRacingLocalRace(
      withBalance("1000"),
      { commandId: "held", raceNo: 1, tickets },
      { nowMs: startMs, createSeed: () => seed, createRaceId: () => "held" },
    );
  // A win ticket on every horse: exactly one of them wins.
  const everyHorse = run(
    [1, 2, 3, 4, 5, 6].map((number) => ({
      betType: "WIN" as const,
      entryNumbers: [number],
      amount: "100",
    })),
  );
  const { race } = everyHorse.response;
  const finishedAtMs = Date.parse(race.finishedAt ?? "");
  const paid = race.tickets.reduce(
    (total, ticket) => total + BigInt(ticket.payoutAmount),
    0n,
  );
  const held = { amount: paid.toString(), until: finishedAtMs };

  assert.ok(paid > 0n);
  assert.deepEqual(getRacingLocalHeldWinnings(everyHorse.state, startMs), held);
  assert.deepEqual(
    getRacingLocalHeldWinnings(everyHorse.state, finishedAtMs - 1),
    held,
  );
  assert.equal(
    getRacingLocalHeldWinnings(everyHorse.state, finishedAtMs),
    null,
  );

  // The same race with only a losing ticket holds nothing, nor does a new
  // device.
  const winner = race.entries.find((entry) => entry.finalRank === 1);

  assert.ok(winner);

  const lost = run([
    {
      betType: "WIN",
      entryNumbers: [winner.number === 1 ? 2 : 1],
      amount: "100",
    },
  ]);

  assert.equal(lost.response.race.tickets[0]?.status, "LOST");
  assert.equal(getRacingLocalHeldWinnings(lost.state, startMs), null);
  assert.equal(
    getRacingLocalHeldWinnings(createRacingLocalState(), startMs),
    null,
  );
});

test("a slip or a pick may not spend winnings held on a screen", () => {
  const ticket = { betType: "WIN" as const, entryNumbers: [1], amount: "1000" };
  const startHeld = (
    balance: string,
    held: string | undefined,
    raceNo = 1,
    amount = "1000",
  ) =>
    startRacingLocalRace(
      withBalance(balance),
      { commandId: "held-slip", raceNo, tickets: [{ ...ticket, amount }] },
      {
        nowMs: startMs,
        createSeed: nextSeed,
        createRaceId: () => "held-race",
        held,
      },
    );

  // 1,500 points with 600 of them held can spend 900.
  assertRefused(() => startHeld("1500", "600"), "INSUFFICIENT_BALANCE");
  assert.throws(
    () => startHeld("1500", "600"),
    /600 of its points are winnings held/,
  );
  assertRefused(() => startHeld("1000", "5000"), "INSUFFICIENT_BALANCE");
  // The card still comes before the balance, the balance before the limits.
  assertRefused(() => startHeld("1500", "600", 2), "RACE_CARD_CHANGED");
  assertRefused(
    () => startHeld("1500", "1450", 1, "99"),
    "INSUFFICIENT_BALANCE",
  );
  assert.equal(startHeld("1600", "600").state.races.length, 1);
  assert.equal(startHeld("1000", "0").state.races.length, 1);
  assert.equal(startHeld("1000", undefined).state.races.length, 1);

  // A malformed hold is the caller's mistake, not a refused slip.
  for (const held of ["-1", "1.5", "", "abc"]) {
    assert.throws(
      () => startHeld("5000", held),
      (error: unknown) =>
        error instanceof Error && !(error instanceof RacingLocalError),
    );
  }

  // The granny tipster's pick costs 3,000.
  const buyHeld = (balance: string, held: string | undefined) =>
    buyRacingLocalTip(
      withBalance(balance),
      { commandId: "held-pick", raceNo: 1, tipsterId: "granny" },
      { nowMs: startMs, createSeed: nextSeed, held },
    );

  assertRefused(() => buyHeld("3500", "501"), "INSUFFICIENT_BALANCE");
  assert.throws(
    () => buyHeld("3500", "501"),
    /501 of its points are winnings held/,
  );
  assert.equal(buyHeld("3500", "500").state.balance, "500");
  assert.equal(buyHeld("3000", "0").state.balance, "0");
  assert.equal(buyHeld("3000", undefined).state.balance, "0");

  // Retries return what was made, whatever is held now.
  const slip = startHeld("1000", "0");
  const slipAgain = startRacingLocalRace(
    slip.state,
    { commandId: "held-slip", raceNo: 1, tickets: [ticket] },
    {
      nowMs: startMs + 1_000,
      createSeed: noSeed,
      createRaceId: () => "unused",
      held: "1000000",
    },
  );

  assert.equal(slipAgain.response.replayed, true);
  assert.equal(slipAgain.state, slip.state);
  assert.deepEqual(slipAgain.response.race, slip.response.race);

  const bought = buyHeld("3000", "0");
  const boughtAgain = buyRacingLocalTip(
    bought.state,
    { commandId: "held-pick", raceNo: 1, tipsterId: "granny" },
    { nowMs: startMs + 1_000, createSeed: noSeed, held: "1000000" },
  );

  assert.equal(boughtAgain.response.replayed, true);
  assert.equal(boughtAgain.state, bought.state);
  assert.deepEqual(boughtAgain.response.tip, bought.response.tip);
});

test("a race still running stays held when another tab starts the next one", () => {
  // A win ticket on every horse: exactly one of them wins.
  const everyHorse = [1, 2, 3, 4, 5, 6].map((number) => ({
    betType: "WIN" as const,
    entryNumbers: [number],
    amount: "100",
  }));
  const paidOf = (race: { tickets: Array<{ payoutAmount: string }> }) =>
    race.tickets.reduce(
      (total, ticket) => total + BigInt(ticket.payoutAmount),
      0n,
    );
  const first = startRacingLocalRace(
    withBalance("2000"),
    { commandId: "tab-a", raceNo: 1, tickets: everyHorse },
    {
      nowMs: startMs,
      createSeed: () => "a".repeat(64),
      createRaceId: () => "tab-a",
    },
  );
  // Five seconds in, a second tab starts race 2 on the quick countdown.
  const second = startRacingLocalRace(
    first.state,
    { commandId: "tab-b", raceNo: 2, tickets: everyHorse },
    {
      nowMs: startMs + 5_000,
      createSeed: () => "b".repeat(64),
      createRaceId: () => "tab-b",
      countdown: "quick",
    },
  );
  const firstPaid = paidOf(first.response.race);
  const secondPaid = paidOf(second.response.race);
  const firstFinishMs = Date.parse(first.response.race.finishedAt ?? "");
  const secondFinishMs = Date.parse(second.response.race.finishedAt ?? "");

  // Race 2 is shorter and started on the quick countdown: it finishes first.
  assert.ok(firstPaid > 0n && secondPaid > 0n);
  assert.ok(secondFinishMs < firstFinishMs);

  // While both run, both are held, until the first of them finishes.
  assert.deepEqual(getRacingLocalHeldWinnings(second.state, startMs + 6_000), {
    amount: (firstPaid + secondPaid).toString(),
    until: secondFinishMs,
  });

  // Race 2 is over on screen and race 1 is not: the history still leaves
  // race 1 out, and its winnings stay held until its own finish.
  assert.deepEqual(
    listRacingLocalRaces(second.state, secondFinishMs).map(
      (race) => race.raceNo,
    ),
    [2],
  );
  assert.deepEqual(getRacingLocalHeldWinnings(second.state, secondFinishMs), {
    amount: firstPaid.toString(),
    until: firstFinishMs,
  });
  assert.equal(getRacingLocalHeldWinnings(second.state, firstFinishMs), null);
});
