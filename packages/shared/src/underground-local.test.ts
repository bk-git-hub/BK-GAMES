import assert from "node:assert/strict";
import { test } from "node:test";

import { undergroundEngineVersion } from "@bk-games/game-engine";

import {
  UNDERGROUND_LOCAL_SIDE_BOUT_COUNT,
  UndergroundLocalError,
  createUndergroundLocalState,
  getUndergroundLocalRoster,
  getUndergroundLocalView,
  listUndergroundLocalBets,
  listUndergroundLocalBouts,
  parseUndergroundLocalState,
  replayUndergroundLocalBout,
  startUndergroundLocalFight,
  undergroundLocalRules,
  type UndergroundLocalContext,
  type UndergroundLocalErrorCode,
  type UndergroundLocalState,
} from "./underground-local.js";

const nowMs = Date.parse("2026-12-07T03:00:00.000Z");

function context(
  balance = "10000",
  underground: UndergroundLocalState = createUndergroundLocalState(),
): UndergroundLocalContext {
  return { balance, underground };
}

function start(
  current: UndergroundLocalContext,
  request: unknown,
  seed = "a".repeat(32),
  at = nowMs,
) {
  return startUndergroundLocalFight(current, request, {
    nowMs: at,
    createSeed: () => seed,
  });
}

// A seed whose opening main bout the red corner wins, or loses.
function seedWhereRed(wins: boolean) {
  for (let index = 0; index < 200; index += 1) {
    const seed = `seed-${index}`;
    const played = start(
      context(),
      { commandId: "probe", fightNo: 1, bet: null },
      seed,
    );

    if ((played.response.fight.main.result.winner === "RED") === wins) {
      return seed;
    }
  }

  throw new Error("No seed found.");
}

function playNights(count: number, balance = "0") {
  let current: UndergroundLocalContext = context(balance);
  let at = nowMs;

  for (let fightNo = 1; fightNo <= count; fightNo += 1) {
    const played = start(
      current,
      { commandId: `night-${fightNo}`, fightNo, bet: null },
      `night-seed-${fightNo}`,
      at,
    );

    current = { balance: played.balance, underground: played.underground };
    at = Date.parse(played.response.fight.endsAt);
  }

  return { current, at };
}

function roundTrip(state: UndergroundLocalState) {
  return parseUndergroundLocalState(
    JSON.parse(JSON.stringify(state)) as unknown,
  );
}

function rejects(code: UndergroundLocalErrorCode) {
  return (error: unknown) =>
    error instanceof UndergroundLocalError && error.code === code;
}

test("a new league opens fight 1 with every fighter level", () => {
  const state = createUndergroundLocalState();
  const matchups = [state.nextFight.main, ...state.nextFight.side];
  const fighters = matchups.flatMap((matchup) => [matchup.red, matchup.blue]);

  assert.equal(state.nextFight.fightNo, 1);
  assert.equal(state.nextFight.side.length, UNDERGROUND_LOCAL_SIDE_BOUT_COUNT);
  assert.equal(new Set(fighters).size, fighters.length);
  assert.equal(state.standings.length, 40);
  assert.deepEqual(state.fights, []);

  for (const matchup of matchups) {
    assert.deepEqual(matchup.odds, { red: 200, blue: 200 });
    assert.deepEqual(matchup.ratings, { red: 1500, blue: 1500 });
    assert.deepEqual(matchup.streaks, { red: 0, blue: 0 });
  }

  assert.deepEqual(createUndergroundLocalState(), state);
  assert.deepEqual(roundTrip(state), state);
});

test("a winning bet pays the stake times the odds and moves the records", () => {
  const seed = seedWhereRed(true);
  const played = start(
    context("10000"),
    { commandId: "bet-1", fightNo: 1, bet: { corner: "RED", amount: "1000" } },
    seed,
  );
  const { fight } = played.response;
  const winner = played.underground.standings.find(
    (standing) => standing.fighterId === fight.main.red,
  );

  assert.deepEqual(fight.bet, {
    betId: "underground-1",
    corner: "RED",
    amount: "1000",
    odds: 200,
    status: "WON",
    payoutAmount: "2000",
  });
  assert.equal(played.balance, "11000");
  assert.equal(played.response.walletBalance, "11000");
  assert.equal(played.response.replayed, false);
  assert.equal(played.response.nextFightNo, 2);
  assert.equal(played.underground.nextFight.fightNo, 2);
  assert.equal(fight.seed, seed);
  assert.equal(fight.engineVersion, undergroundEngineVersion);
  assert.equal(fight.lockedAt, new Date(nowMs).toISOString());
  assert.equal(
    Date.parse(fight.startedAt),
    nowMs + undergroundLocalRules.prestartMs,
  );
  assert.equal(
    Date.parse(fight.finishedAt),
    Date.parse(fight.startedAt) + fight.main.result.atMs,
  );
  assert.equal(
    Date.parse(fight.endsAt),
    Date.parse(fight.finishedAt) + undergroundLocalRules.resultMs,
  );
  assert.equal(
    played.underground.standings.filter(
      (standing) => standing.wins + standing.losses === 1,
    ).length,
    8,
  );
  assert.equal(winner?.wins, 1);
  assert.equal(winner?.streak, 1);
  assert.ok((winner?.rating ?? 0) > 1500);
  assert.deepEqual(winner?.recent, [
    {
      fightNo: 1,
      opponentId: fight.main.blue,
      result: "W",
      method: fight.main.result.method,
      round: fight.main.result.round,
      odds: 200,
    },
  ]);
});

test("a losing bet pays nothing and watching costs nothing", () => {
  const lost = start(
    context("10000"),
    { commandId: "bet-1", fightNo: 1, bet: { corner: "RED", amount: "1000" } },
    seedWhereRed(false),
  );

  assert.equal(lost.response.fight.bet?.status, "LOST");
  assert.equal(lost.response.fight.bet?.payoutAmount, "0");
  assert.equal(lost.balance, "9000");

  const watched = start(context("10000"), {
    commandId: "watch-1",
    fightNo: 1,
    bet: null,
  });

  assert.equal(watched.balance, "10000");
  assert.equal(watched.response.fight.bet, null);
  assert.equal(watched.underground.nextFight.fightNo, 2);
  assert.equal(
    watched.underground.standings.reduce(
      (total, standing) => total + standing.wins + standing.losses,
      0,
    ),
    8,
  );
});

test("a refused bet changes nothing and draws no seed", () => {
  let draws = 0;
  const options = {
    nowMs,
    createSeed: () => {
      draws += 1;
      return "seed";
    },
  };
  const cases: [UndergroundLocalContext, unknown, UndergroundLocalErrorCode][] =
    [
      [
        context("500"),
        { commandId: "x", fightNo: 1, bet: { corner: "RED", amount: "600" } },
        "INSUFFICIENT_BALANCE",
      ],
      [
        context("500"),
        { commandId: "x", fightNo: 1, bet: { corner: "RED", amount: "99" } },
        "BET_TOO_LOW",
      ],
      [
        context("10000"),
        { commandId: "x", fightNo: 1, bet: { corner: "BLUE", amount: "6001" } },
        "BET_TOO_HIGH",
      ],
      [
        context("10000"),
        { commandId: "x", fightNo: 2, bet: null },
        "FIGHT_CLOSED",
      ],
      [
        context("10000"),
        { commandId: " ", fightNo: 1, bet: null },
        "INVALID_REQUEST",
      ],
      [
        context("10000"),
        { commandId: "x".repeat(129), fightNo: 1, bet: null },
        "INVALID_REQUEST",
      ],
      [
        context("10000"),
        { commandId: "x", fightNo: 1.5, bet: null },
        "INVALID_REQUEST",
      ],
      [context("10000"), { commandId: "x", fightNo: 1 }, "INVALID_REQUEST"],
      [
        context("10000"),
        { commandId: "x", fightNo: 1, bet: { corner: "GREEN", amount: "100" } },
        "INVALID_REQUEST",
      ],
      [
        context("10000"),
        { commandId: "x", fightNo: 1, bet: { corner: "RED", amount: "1.5" } },
        "INVALID_REQUEST",
      ],
      [
        context("10000"),
        { commandId: "x", fightNo: 1, bet: { corner: "RED", amount: 100 } },
        "INVALID_REQUEST",
      ],
      [
        context("10000"),
        { commandId: "x", fightNo: 1, bet: { corner: "RED", amount: "0" } },
        "INVALID_REQUEST",
      ],
      [context("10000"), null, "INVALID_REQUEST"],
    ];

  for (const [current, request, code] of cases) {
    assert.throws(
      () => startUndergroundLocalFight(current, request, options),
      rejects(code),
    );
  }

  assert.equal(draws, 0);
});

test("a retried start returns the same night and a changed one is refused", () => {
  const request = {
    commandId: "bet-1",
    fightNo: 1,
    bet: { corner: "BLUE", amount: "300" },
  };
  const first = start(context("10000"), request);
  const retry = startUndergroundLocalFight(first, request, {
    nowMs: nowMs + 5_000,
    createSeed: () => {
      throw new Error("A retry must not draw a seed.");
    },
  });

  assert.equal(retry.response.replayed, true);
  assert.deepEqual(retry.response.fight, first.response.fight);
  assert.equal(retry.underground, first.underground);
  assert.equal(retry.balance, first.balance);
  assert.throws(
    () => start(first, { ...request, bet: { corner: "RED", amount: "300" } }),
    rejects("IDEMPOTENCY_CONFLICT"),
  );
  assert.throws(
    () => start(first, { commandId: "bet-2", fightNo: 1, bet: null }),
    rejects("FIGHT_CLOSED"),
  );
});

test("the screen holds a night's results back until it is over", () => {
  const { current: afterOne, at } = playNights(1, "10000");
  const played = start(
    afterOne,
    { commandId: "bet-2", fightNo: 2, bet: { corner: "RED", amount: "500" } },
    "second-night",
    at,
  );
  const { fight } = played.response;
  const during = getUndergroundLocalView(played, at + 1_000);

  assert.equal(during.liveFight?.fightNo, 2);
  assert.equal(during.nextFight, null);
  assert.equal(during.walletBalance, played.balance);
  assert.deepEqual(during.standings, afterOne.underground.standings);
  assert.equal(
    listUndergroundLocalBouts(played.underground, at + 1_000).every(
      (bout) => bout.fightNo === 1,
    ),
    true,
  );
  assert.deepEqual(
    listUndergroundLocalBets(played.underground, at + 1_000),
    [],
  );

  const endsAtMs = Date.parse(fight.endsAt);
  const after = getUndergroundLocalView(played, endsAtMs);
  const bouts = listUndergroundLocalBouts(played.underground, endsAtMs);
  const bets = listUndergroundLocalBets(played.underground, endsAtMs);

  assert.equal(after.liveFight, null);
  assert.deepEqual(after.nextFight, played.underground.nextFight);
  assert.deepEqual(after.standings, played.underground.standings);
  assert.equal(bouts.length, 8);
  assert.deepEqual(
    bouts.slice(0, 4).map((bout) => [bout.fightNo, bout.main]),
    [
      [2, true],
      [2, false],
      [2, false],
      [2, false],
    ],
  );
  assert.deepEqual(bouts[0], {
    fightNo: 2,
    main: true,
    red: fight.main.red,
    blue: fight.main.blue,
    odds: fight.main.odds,
    winner: fight.main.result.winner,
    method: fight.main.result.method,
    round: fight.main.result.round,
    clockMs: fight.main.result.clockMs,
    lucky: fight.main.result.lucky,
    upset:
      (fight.main.result.winner === "RED"
        ? fight.main.odds.red
        : fight.main.odds.blue) >= 260,
  });
  assert.equal(
    listUndergroundLocalBouts(played.underground, endsAtMs, 3).length,
    3,
  );
  assert.deepEqual(bets, [
    {
      ...fight.bet,
      fightNo: 2,
      red: fight.main.red,
      blue: fight.main.blue,
      settledAt: fight.finishedAt,
    },
  ]);
});

test("a played night replays bout by bout from its seed", () => {
  const { fight } = start(context(), {
    commandId: "watch-1",
    fightNo: 1,
    bet: null,
  }).response;

  [fight.main, ...fight.side].forEach((bout, index) => {
    const replay = replayUndergroundLocalBout(fight, index);

    assert.ok(replay);
    assert.equal(replay.red, bout.red);
    assert.equal(replay.blue, bout.blue);
    assert.deepEqual(replay.result, bout.result);
  });

  assert.equal(
    replayUndergroundLocalBout(
      { ...fight, engineVersion: "underground-engine-v0" },
      0,
    ),
    null,
  );
  assert.equal(
    replayUndergroundLocalBout(fight, UNDERGROUND_LOCAL_SIDE_BOUT_COUNT + 1),
    null,
  );
});

test("the league runs night after night and keeps the latest fights", () => {
  const { current } = playNights(35);
  const { underground } = current;
  const next = [underground.nextFight.main, ...underground.nextFight.side];

  assert.equal(underground.fights.length, 30);
  assert.equal(underground.fights[0]?.fightNo, 6);
  assert.equal(underground.nextFight.fightNo, 36);
  assert.equal(
    underground.standings.reduce(
      (total, standing) => total + standing.wins + standing.losses,
      0,
    ),
    35 * 4 * 2,
  );
  assert.equal(
    underground.standings.reduce((total, standing) => total + standing.wins, 0),
    underground.standings.reduce(
      (total, standing) => total + standing.losses,
      0,
    ),
  );
  assert.ok(
    underground.standings.every(
      (standing) => standing.wins + standing.losses >= 5,
    ),
  );
  assert.ok(next.some((matchup) => matchup.odds.red !== 200));
  assert.deepEqual(roundTrip(underground), underground);
});

test("a damaged league is repaired piece by piece", () => {
  const { underground } = playNights(4).current;
  const damaged = JSON.parse(JSON.stringify(underground)) as {
    fights: { main: { result: { method: string } } }[];
    standings: Record<string, unknown>[];
    nextFight: { main: { red: string } };
  };
  const brokenFighter = underground.standings[0]!.fighterId;

  damaged.fights[0]!.main.result.method = "SUBMISSION";
  damaged.standings[0] = { fighterId: brokenFighter, rating: "high" };
  damaged.nextFight.main.red = "nobody";

  const parsed = parseUndergroundLocalState(damaged);

  assert.ok(parsed);
  assert.equal(parsed.fights.length, underground.fights.length - 1);
  assert.deepEqual(parsed.standings[0], {
    fighterId: brokenFighter,
    rating: 1500,
    wins: 0,
    losses: 0,
    koWins: 0,
    koLosses: 0,
    streak: 0,
    recent: [],
  });
  assert.deepEqual(parsed.standings.slice(1), underground.standings.slice(1));
  assert.equal(parsed.nextFight.fightNo, underground.nextFight.fightNo);

  const fighters = [parsed.nextFight.main, ...parsed.nextFight.side].flatMap(
    (matchup) => [matchup.red, matchup.blue],
  );

  assert.equal(new Set(fighters).size, 8);
  assert.ok(
    fighters.every((id) =>
      parsed.standings.some((standing) => standing.fighterId === id),
    ),
  );
  assert.equal(
    parseUndergroundLocalState({ ...underground, version: 2 }),
    null,
  );
  assert.equal(parseUndergroundLocalState("league"), null);
});

test("the roster screen sees names and looks, never stats, traits or twists", () => {
  const roster = getUndergroundLocalRoster();

  assert.equal(roster.length, 40);

  for (const fighter of roster) {
    assert.deepEqual(Object.keys(fighter).sort(), [
      "background",
      "build",
      "country",
      "id",
      "realName",
      "ringName",
    ]);
  }
});
