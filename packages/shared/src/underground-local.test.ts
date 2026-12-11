import assert from "node:assert/strict";
import { test } from "node:test";

import {
  getUndergroundPayout,
  getUndergroundSlipOdds,
  undergroundEngineVersion,
  type UndergroundCorner,
} from "@bk-games/game-engine";

import {
  UNDERGROUND_LOCAL_BOUT_COUNT,
  UndergroundLocalError,
  closeUndergroundLocalFight,
  createUndergroundLocalState,
  getUndergroundLocalHeldWinnings,
  getUndergroundLocalRevealAt,
  getUndergroundLocalRoster,
  getUndergroundLocalSlipDecidedAt,
  getUndergroundLocalView,
  listUndergroundLocalBouts,
  listUndergroundLocalNights,
  listUndergroundLocalSlips,
  parseUndergroundLocalState,
  replayUndergroundLocalBout,
  revealUndergroundLocalFight,
  startUndergroundLocalFight,
  undergroundLocalRules,
  type UndergroundLocalBoutRecord,
  type UndergroundLocalContext,
  type UndergroundLocalErrorCode,
  type UndergroundLocalMatchup,
  type UndergroundLocalPickRequest,
  type UndergroundLocalState,
} from "./underground-local.js";

const nowMs = Date.parse("2026-12-07T03:00:00.000Z");

// A league as JSON storage holds it, for damaging by hand.
type StoredLeague = {
  fights: { slip: unknown; bouts: { result: { method: string } }[] }[];
  standings: unknown[];
  nextFight: { fightNo: number; bouts: { red: string; odds: unknown }[] };
};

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

function contextOf(played: UndergroundLocalContext): UndergroundLocalContext {
  return { balance: played.balance, underground: played.underground };
}

// The winner of every bout of the open night for a seed, found by watching it.
function winnersOf(current: UndergroundLocalContext, seed: string) {
  const { fight } = start(
    current,
    {
      commandId: "probe",
      fightNo: current.underground.nextFight.fightNo,
      slip: null,
    },
    seed,
  ).response;

  return fight.bouts.map((bout) => bout.result.winner);
}

function playNights(count: number, balance = "0") {
  let current = context(balance);
  let at = nowMs;

  for (let fightNo = 1; fightNo <= count; fightNo += 1) {
    const played = start(
      current,
      { commandId: `night-${fightNo}`, fightNo, slip: null },
      `night-seed-${fightNo}`,
      at,
    );

    current = contextOf(played);
    at = Date.parse(played.response.fight.endsAt);
  }

  return { current, at };
}

function pick(boutNo: number, corner: UndergroundCorner | undefined) {
  assert.ok(corner);

  return { boutNo, corner } satisfies UndergroundLocalPickRequest;
}

function other(corner: UndergroundCorner | undefined): UndergroundCorner {
  return corner === "RED" ? "BLUE" : "RED";
}

function oddsOf(matchup: UndergroundLocalMatchup, corner: UndergroundCorner) {
  return corner === "RED" ? matchup.odds.red : matchup.odds.blue;
}

function weight(matchup: UndergroundLocalMatchup) {
  return matchup.ratings.red + matchup.ratings.blue;
}

function appearances(state: UndergroundLocalState) {
  return state.standings.reduce(
    (total, standing) => total + standing.wins + standing.losses,
    0,
  );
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

test("a new league opens fight 1 with five bouts and every fighter level", () => {
  const state = createUndergroundLocalState();
  const { bouts } = state.nextFight;
  const fighters = bouts.flatMap((matchup) => [matchup.red, matchup.blue]);

  assert.equal(state.nextFight.fightNo, 1);
  assert.equal(bouts.length, UNDERGROUND_LOCAL_BOUT_COUNT);
  assert.equal(new Set(fighters).size, UNDERGROUND_LOCAL_BOUT_COUNT * 2);
  assert.equal(state.standings.length, 40);
  assert.deepEqual(state.fights, []);

  for (const matchup of bouts) {
    assert.deepEqual(matchup.odds, { red: 200, blue: 200 });
    assert.deepEqual(matchup.ratings, { red: 1500, blue: 1500 });
    assert.deepEqual(matchup.streaks, { red: 0, blue: 0 });
  }

  assert.deepEqual(createUndergroundLocalState(), state);
  assert.deepEqual(roundTrip(state), state);
});

test("one pick pays the stake times its odds, and every bout counts", () => {
  const seed = "one-pick";
  const [mainWinner] = winnersOf(context(), seed);
  const played = start(
    context("10000"),
    {
      commandId: "slip-1",
      fightNo: 1,
      slip: { amount: "1000", picks: [pick(1, mainWinner)] },
    },
    seed,
  );
  const { fight } = played.response;
  const [main] = fight.bouts as [UndergroundLocalBoutRecord];
  const winnerId = mainWinner === "RED" ? main.red : main.blue;
  const winner = played.underground.standings.find(
    (standing) => standing.fighterId === winnerId,
  );

  assert.deepEqual(fight.slip, {
    slipId: "underground-1",
    amount: "1000",
    picks: [{ boutNo: 1, corner: mainWinner, odds: 200, hit: true }],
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
  assert.equal(fight.bouts.length, UNDERGROUND_LOCAL_BOUT_COUNT);
  assert.equal(fight.lockedAt, new Date(nowMs).toISOString());
  assert.equal(
    Date.parse(fight.startedAt),
    nowMs + undergroundLocalRules.prestartMs,
  );
  assert.equal(
    Date.parse(fight.finishedAt),
    Date.parse(fight.startedAt) +
      Math.max(...fight.bouts.map((bout) => bout.result.atMs)),
  );
  assert.equal(
    Date.parse(fight.endsAt),
    Date.parse(fight.finishedAt) + undergroundLocalRules.resultMs,
  );
  assert.equal(appearances(played.underground), 10);
  assert.equal(
    played.underground.standings.filter(
      (standing) => standing.wins + standing.losses === 1,
    ).length,
    10,
  );
  assert.equal(winner?.wins, 1);
  assert.equal(winner?.streak, 1);
  assert.ok((winner?.rating ?? 0) > 1500);
  assert.deepEqual(winner?.recent, [
    {
      fightNo: 1,
      opponentId: mainWinner === "RED" ? main.blue : main.red,
      result: "W",
      method: main.result.method,
      round: main.result.round,
      odds: 200,
    },
  ]);
});

test("a slip can stake the whole wallet", () => {
  const seed = "one-pick";
  const [mainWinner] = winnersOf(context(), seed);
  const played = start(
    context("50000"),
    {
      commandId: "all-in",
      fightNo: 1,
      slip: { amount: "50000", picks: [pick(1, mainWinner)] },
    },
    seed,
  );

  assert.equal(played.response.fight.slip?.payoutAmount, "100000");
  assert.equal(played.balance, "100000");
});

test("a slip that hits every pick pays the product of their odds", () => {
  const seed = "five-picks";
  const winners = winnersOf(context(), seed);
  const allFive = start(
    context("10000"),
    {
      commandId: "slip-1",
      fightNo: 1,
      slip: {
        amount: "1000",
        picks: winners.map((corner, index) => pick(index + 1, corner)),
      },
    },
    seed,
  );

  // Five picks at x2.00: 1000 x 32.
  assert.equal(allFive.response.fight.slip?.odds, 3200);
  assert.equal(allFive.response.fight.slip?.status, "WON");
  assert.equal(allFive.response.fight.slip?.payoutAmount, "32000");
  assert.equal(allFive.balance, "41000");

  // Later nights are priced from the records.
  const { current, at } = playNights(6, "10000");
  const later = "three-picks";
  const laterWinners = winnersOf(current, later);
  const { bouts } = current.underground.nextFight;
  const picked = [1, 3, 5].map((boutNo) =>
    pick(boutNo, laterWinners[boutNo - 1]),
  );
  const odds = picked.map((entry) =>
    oddsOf(bouts[entry.boutNo - 1] as UndergroundLocalMatchup, entry.corner),
  );
  const payout = getUndergroundPayout(BigInt(1000), odds);
  const won = start(
    current,
    {
      commandId: "slip-7",
      fightNo: 7,
      slip: { amount: "1000", picks: picked },
    },
    later,
    at,
  );

  assert.ok(odds.some((value) => value !== 200));
  assert.deepEqual(won.response.fight.slip, {
    slipId: "underground-7",
    amount: "1000",
    picks: picked.map((entry, index) => ({
      ...entry,
      odds: odds[index],
      hit: true,
    })),
    odds: getUndergroundSlipOdds(odds),
    status: "WON",
    payoutAmount: payout.toString(),
  });
  assert.equal(won.balance, (BigInt(9000) + payout).toString());
});

test("one missed pick loses the whole slip, and watching costs nothing", () => {
  const seed = "one-miss";
  const winners = winnersOf(context(), seed);
  const lost = start(
    context("10000"),
    {
      commandId: "slip-1",
      fightNo: 1,
      slip: {
        amount: "1000",
        picks: [
          pick(1, winners[0]),
          pick(2, other(winners[1])),
          pick(3, winners[2]),
        ],
      },
    },
    seed,
  );
  const { slip } = lost.response.fight;

  assert.deepEqual(
    slip?.picks.map((entry) => entry.hit),
    [true, false, true],
  );
  assert.equal(slip?.status, "LOST");
  assert.equal(slip?.odds, 800);
  assert.equal(slip?.payoutAmount, "0");
  assert.equal(lost.balance, "9000");

  const watched = start(context("10000"), {
    commandId: "watch-1",
    fightNo: 1,
    slip: null,
  });

  assert.equal(watched.balance, "10000");
  assert.equal(watched.response.fight.slip, null);
  assert.equal(watched.underground.nextFight.fightNo, 2);
  assert.equal(appearances(watched.underground), 10);
});

test("a refused slip changes nothing and draws no seed", () => {
  let draws = 0;
  const options = {
    nowMs,
    createSeed: () => {
      draws += 1;
      return "seed";
    },
  };
  const slip = (
    amount: unknown,
    picks: unknown = [{ boutNo: 1, corner: "RED" }],
  ) => ({ commandId: "x", fightNo: 1, slip: { amount, picks } });
  const raw = (boutNo: unknown, corner: unknown = "RED") => ({
    boutNo,
    corner,
  });
  const cases: [UndergroundLocalContext, unknown, UndergroundLocalErrorCode][] =
    [
      [context("500"), slip("600"), "INSUFFICIENT_BALANCE"],
      [context("500"), slip("99"), "BET_TOO_LOW"],
      [context("10000"), slip("10001"), "INSUFFICIENT_BALANCE"],
      [
        context("10000"),
        { commandId: "x", fightNo: 2, slip: null },
        "FIGHT_CLOSED",
      ],
      [
        context("10000"),
        { commandId: " ", fightNo: 1, slip: null },
        "INVALID_REQUEST",
      ],
      [
        context("10000"),
        { commandId: "x".repeat(129), fightNo: 1, slip: null },
        "INVALID_REQUEST",
      ],
      [
        context("10000"),
        { commandId: "x", fightNo: 1.5, slip: null },
        "INVALID_REQUEST",
      ],
      [context("10000"), { commandId: "x", fightNo: 1 }, "INVALID_REQUEST"],
      [
        context("10000"),
        { commandId: "x", fightNo: 1, slip: "RED" },
        "INVALID_REQUEST",
      ],
      [context("10000"), slip("1.5"), "INVALID_REQUEST"],
      [context("10000"), slip(100), "INVALID_REQUEST"],
      [context("10000"), slip("0"), "INVALID_REQUEST"],
      [context("10000"), slip("-5"), "INVALID_REQUEST"],
      [context("10000"), slip("100", []), "INVALID_REQUEST"],
      [context("10000"), slip("100", "RED"), "INVALID_REQUEST"],
      [
        context("10000"),
        slip(
          "100",
          [1, 2, 3, 4, 5, 6].map((boutNo) => raw(boutNo)),
        ),
        "INVALID_REQUEST",
      ],
      [
        context("10000"),
        slip("100", [raw(2), raw(2, "BLUE")]),
        "INVALID_REQUEST",
      ],
      [context("10000"), slip("100", [raw(0)]), "INVALID_REQUEST"],
      [context("10000"), slip("100", [raw(6)]), "INVALID_REQUEST"],
      [context("10000"), slip("100", [raw(1.5)]), "INVALID_REQUEST"],
      [context("10000"), slip("100", [raw(1, "GREEN")]), "INVALID_REQUEST"],
      [context("10000"), slip("100", [null]), "INVALID_REQUEST"],
      [context("10000"), null, "INVALID_REQUEST"],
    ];

  for (const [current, request, code] of cases) {
    assert.throws(
      () => startUndergroundLocalFight(current, request, options),
      rejects(code),
      JSON.stringify(request),
    );
  }

  assert.equal(draws, 0);
});

test("a retried start returns the same night and a changed slip is refused", () => {
  const picks = [pick(4, "BLUE"), pick(2, "RED")];
  const request = {
    commandId: "slip-1",
    fightNo: 1,
    slip: { amount: "300", picks },
  };
  const first = start(context("10000"), request);
  const retry = startUndergroundLocalFight(contextOf(first), request, {
    nowMs: nowMs + 5_000,
    createSeed: () => {
      throw new Error("A retry must not draw a seed.");
    },
  });

  assert.equal(retry.response.replayed, true);
  assert.deepEqual(retry.response.fight, first.response.fight);
  assert.equal(retry.underground, first.underground);
  assert.equal(retry.balance, first.balance);
  assert.deepEqual(
    first.response.fight.slip?.picks.map((entry) => entry.boutNo),
    [2, 4],
  );

  // The same picks in another order are the same slip.
  const reordered = start(contextOf(first), {
    ...request,
    slip: { amount: "300", picks: [...picks].reverse() },
  });

  assert.equal(reordered.response.replayed, true);

  for (const slip of [
    { amount: "300", picks: [pick(4, "RED"), pick(2, "RED")] },
    { amount: "301", picks },
    { amount: "300", picks: [pick(2, "RED")] },
    null,
  ]) {
    assert.throws(
      () => start(contextOf(first), { ...request, slip }),
      rejects("IDEMPOTENCY_CONFLICT"),
    );
  }

  assert.throws(
    () =>
      start(contextOf(first), { commandId: "slip-2", fightNo: 1, slip: null }),
    rejects("FIGHT_CLOSED"),
  );
});

test("the screen holds a night's results back until it is over", () => {
  const { current: afterOne, at } = playNights(1, "10000");
  const played = start(
    afterOne,
    {
      commandId: "slip-2",
      fightNo: 2,
      slip: { amount: "500", picks: [pick(1, "RED")] },
    },
    "second-night",
    at,
  );
  const { fight } = played.response;
  const during = getUndergroundLocalView(contextOf(played), at + 1_000);

  assert.equal(during.liveFight?.fightNo, 2);
  assert.equal(during.nextFight, null);
  assert.equal(during.lastFight?.fightNo, 1);
  assert.equal(during.walletBalance, played.balance);
  assert.deepEqual(during.standings, afterOne.underground.standings);
  assert.ok(
    listUndergroundLocalBouts(played.underground, at + 1_000).every(
      (bout) => bout.fightNo === 1,
    ),
  );
  assert.deepEqual(
    listUndergroundLocalSlips(played.underground, at + 1_000),
    [],
  );
  assert.deepEqual(
    listUndergroundLocalNights(played.underground, at + 1_000).map(
      (night) => night.fightNo,
    ),
    [1],
  );

  const endsAtMs = Date.parse(fight.endsAt);
  const nights = listUndergroundLocalNights(played.underground, endsAtMs);
  const after = getUndergroundLocalView(contextOf(played), endsAtMs);

  assert.deepEqual(
    nights.map((night) => night.fightNo),
    [2, 1],
  );
  assert.deepEqual(nights[0], fight);
  assert.notEqual(nights[0], played.underground.fights[1]);
  const bouts = listUndergroundLocalBouts(played.underground, endsAtMs);
  const [main] = fight.bouts as [UndergroundLocalBoutRecord];

  assert.equal(after.liveFight, null);
  assert.deepEqual(after.nextFight, played.underground.nextFight);
  assert.deepEqual(after.lastFight, fight);
  assert.deepEqual(after.standings, played.underground.standings);
  assert.deepEqual(
    bouts.map((bout) => [bout.fightNo, bout.boutNo]),
    [
      [2, 1],
      [2, 2],
      [2, 3],
      [2, 4],
      [2, 5],
      [1, 1],
      [1, 2],
      [1, 3],
      [1, 4],
      [1, 5],
    ],
  );
  assert.deepEqual(bouts[0], {
    fightNo: 2,
    boutNo: 1,
    red: main.red,
    blue: main.blue,
    odds: main.odds,
    winner: main.result.winner,
    method: main.result.method,
    round: main.result.round,
    clockMs: main.result.clockMs,
    lucky: main.result.lucky,
    upset: oddsOf(main, main.result.winner) >= 260,
  });
  assert.equal(
    listUndergroundLocalBouts(played.underground, endsAtMs, 3).length,
    3,
  );
  assert.deepEqual(listUndergroundLocalSlips(played.underground, endsAtMs), [
    {
      ...fight.slip,
      fightNo: 2,
      settledAt: fight.finishedAt,
      picks: fight.slip?.picks.map((entry) => ({
        ...entry,
        red: main.red,
        blue: main.blue,
      })),
    },
  ]);
});

test("the player can cut the replay short, then take the results down", () => {
  const played = start(context("10000"), {
    commandId: "slip-1",
    fightNo: 1,
    slip: { amount: "1000", picks: [pick(3, "BLUE")] },
  });
  const state = played.underground;
  const { fight } = played.response;
  const midway = Date.parse(fight.startedAt) + 5_000;

  assert.equal(
    getUndergroundLocalRevealAt(fight),
    Date.parse(fight.finishedAt),
  );
  assert.ok(midway < Date.parse(fight.finishedAt));

  const revealed = revealUndergroundLocalFight(state, 1, midway);
  const revealedFight = revealed.fights[revealed.fights.length - 1];

  assert.ok(revealedFight);
  assert.equal(
    Date.parse(revealedFight.endsAt),
    midway + undergroundLocalRules.resultMs,
  );
  assert.equal(getUndergroundLocalRevealAt(revealedFight), midway);
  // Only the replay is cut short: the night and the league stay as settled.
  assert.deepEqual({ ...revealedFight, endsAt: fight.endsAt }, fight);
  assert.equal(revealed.standings, state.standings);
  assert.equal(revealed.nextFight, state.nextFight);
  assert.equal(
    getUndergroundLocalView({ ...played, underground: revealed }, midway)
      .liveFight?.fightNo,
    1,
  );

  // Nothing to reveal twice, on another night, or once the results are up.
  assert.equal(
    revealUndergroundLocalFight(revealed, 1, midway + 100),
    revealed,
  );
  assert.equal(revealUndergroundLocalFight(state, 2, midway), state);
  assert.equal(
    revealUndergroundLocalFight(state, 1, Date.parse(fight.finishedAt)),
    state,
  );

  // The results come down only once they are up.
  assert.equal(closeUndergroundLocalFight(state, 1, midway), state);
  assert.equal(
    closeUndergroundLocalFight(revealed, 2, midway + 2_000),
    revealed,
  );

  const closedAt = midway + 2_000;
  const closed = closeUndergroundLocalFight(revealed, 1, closedAt);
  const view = getUndergroundLocalView(
    { balance: played.balance, underground: closed },
    closedAt,
  );

  assert.equal(
    closed.fights[closed.fights.length - 1]?.endsAt,
    new Date(closedAt).toISOString(),
  );
  assert.equal(closeUndergroundLocalFight(closed, 1, closedAt + 1), closed);
  assert.equal(view.liveFight, null);
  assert.equal(view.nextFight?.fightNo, 2);
  assert.equal(view.lastFight?.fightNo, 1);
  assert.equal(listUndergroundLocalBouts(closed, closedAt).length, 5);

  const resultsUp = Date.parse(fight.finishedAt) + 1_000;

  assert.equal(
    closeUndergroundLocalFight(state, 1, resultsUp).fights[0]?.endsAt,
    new Date(resultsUp).toISOString(),
  );
  assert.equal(
    start(
      { balance: played.balance, underground: closed },
      { commandId: "slip-2", fightNo: 2, slip: null },
      "next-night",
      closedAt,
    ).response.fight.fightNo,
    2,
  );
});

test("a slip is decided by its first miss or its last pick", () => {
  const seed = "decided";
  const winners = winnersOf(context(), seed);
  const play = (picks: UndergroundLocalPickRequest[] | null) =>
    start(
      context("10000"),
      {
        commandId: "slip",
        fightNo: 1,
        slip: picks ? { amount: "100", picks } : null,
      },
      seed,
    ).response.fight;
  const allHit = play([pick(2, winners[1]), pick(5, winners[4])]);
  const startedAtMs = Date.parse(allHit.startedAt);
  const endOf = (boutNo: number) =>
    startedAtMs + (allHit.bouts[boutNo - 1]?.result.atMs ?? Number.NaN);

  assert.equal(
    getUndergroundLocalSlipDecidedAt(allHit),
    Math.max(endOf(2), endOf(5)),
  );

  const twoMisses = play([
    pick(1, winners[0]),
    pick(3, other(winners[2])),
    pick(4, other(winners[3])),
  ]);

  assert.equal(
    getUndergroundLocalSlipDecidedAt(twoMisses),
    Math.min(endOf(3), endOf(4)),
  );
  assert.equal(getUndergroundLocalSlipDecidedAt(play(null)), null);

  const cutShort = revealUndergroundLocalFight(
    { ...createUndergroundLocalState(), fights: [allHit] },
    1,
    startedAtMs + 1,
  ).fights[0];

  assert.ok(cutShort);
  assert.equal(getUndergroundLocalSlipDecidedAt(cutShort), startedAtMs + 1);
});

test("a played night replays bout by bout from its seed", () => {
  const { fight } = start(context(), {
    commandId: "watch-1",
    fightNo: 1,
    slip: null,
  }).response;

  fight.bouts.forEach((bout, index) => {
    const replay = replayUndergroundLocalBout(fight, index + 1);

    assert.ok(replay);
    assert.equal(replay.seed, `${fight.seed}:bout:${index + 1}`);
    assert.equal(replay.red, bout.red);
    assert.equal(replay.blue, bout.blue);
    assert.deepEqual(replay.result, bout.result);
  });

  const [first, ...rest] = fight.bouts as [
    UndergroundLocalBoutRecord,
    ...UndergroundLocalBoutRecord[],
  ];
  const tampered = {
    ...fight,
    bouts: [
      { ...first, result: { ...first.result, atMs: first.result.atMs + 1 } },
      ...rest,
    ],
  };

  assert.equal(replayUndergroundLocalBout(tampered, 1), null);
  assert.equal(
    replayUndergroundLocalBout(
      { ...fight, engineVersion: "underground-engine-v0" },
      1,
    ),
    null,
  );

  for (const boutNo of [0, 1.5, UNDERGROUND_LOCAL_BOUT_COUNT + 1]) {
    assert.equal(replayUndergroundLocalBout(fight, boutNo), null);
  }
});

test("the league runs night after night and keeps the latest 30 nights", () => {
  const { current } = playNights(35);
  const { underground } = current;

  assert.equal(underground.fights.length, 30);
  assert.equal(underground.fights[0]?.fightNo, 6);
  assert.equal(underground.nextFight.fightNo, 36);
  assert.equal(appearances(underground), 35 * UNDERGROUND_LOCAL_BOUT_COUNT * 2);
  assert.equal(
    underground.standings.reduce((total, standing) => total + standing.wins, 0),
    underground.standings.reduce(
      (total, standing) => total + standing.losses,
      0,
    ),
  );
  assert.ok(
    underground.standings.every(
      (standing) => standing.wins + standing.losses >= 8,
    ),
  );
  assert.ok(
    underground.nextFight.bouts.some((matchup) => matchup.odds.red !== 200),
  );

  // The best-rated pair tops every card.
  for (const bouts of [
    underground.nextFight.bouts,
    ...underground.fights.map((fight) => fight.bouts),
  ]) {
    for (let index = 1; index < bouts.length; index += 1) {
      const previous = bouts[index - 1];
      const matchup = bouts[index];

      assert.ok(previous && matchup && weight(previous) >= weight(matchup));
    }
  }

  assert.deepEqual(roundTrip(underground), underground);
});

test("a damaged league is repaired piece by piece", () => {
  const { underground } = playNights(4).current;
  const stored = () => JSON.parse(JSON.stringify(underground)) as StoredLeague;
  const damaged = stored();
  const brokenFighter = underground.standings[0]?.fighterId;

  damaged.fights[0]!.bouts[2]!.result.method = "SUBMISSION";
  damaged.fights[1]!.slip = { slipId: "underground-2", picks: [] };
  damaged.standings[0] = { fighterId: brokenFighter, rating: "high" };

  const parsed = parseUndergroundLocalState(damaged);

  assert.ok(parsed);
  assert.deepEqual(
    parsed.fights.map((fight) => fight.fightNo),
    [3, 4],
  );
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

  // An open night with an unknown fighter, or a fighter booked twice, is
  // booked again.
  const unknown = stored();
  const twice = stored();

  unknown.nextFight.bouts[0]!.red = "nobody";
  twice.nextFight.bouts[1]!.red = twice.nextFight.bouts[0]!.red;

  for (const value of [unknown, twice]) {
    const rebooked = parseUndergroundLocalState(value);

    assert.ok(rebooked);

    const fighters = rebooked.nextFight.bouts.flatMap((matchup) => [
      matchup.red,
      matchup.blue,
    ]);

    assert.equal(rebooked.nextFight.fightNo, underground.nextFight.fightNo);
    assert.equal(rebooked.nextFight.bouts.length, UNDERGROUND_LOCAL_BOUT_COUNT);
    assert.equal(new Set(fighters).size, UNDERGROUND_LOCAL_BOUT_COUNT * 2);
    assert.ok(fighters.every((id) => id !== "nobody"));
  }

  // Prices are read again from the records, never from storage.
  const repriced = stored();

  repriced.nextFight.bouts[0]!.odds = { red: 1500, blue: 110 };
  assert.deepEqual(parseUndergroundLocalState(repriced), underground);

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

test("a winning slip's payout is held until the slip is decided on screen", () => {
  const seed = "held";
  const [mainWinner] = winnersOf(context(), seed);
  const slipOn = (corner: UndergroundCorner | undefined) => ({
    commandId: "slip-1",
    fightNo: 1,
    slip: { amount: "1000", picks: [pick(1, corner)] },
  });
  const won = start(context("10000"), slipOn(mainWinner), seed);
  const { fight } = won.response;
  const decidedAt = getUndergroundLocalSlipDecidedAt(fight);

  assert.ok(decidedAt !== null);
  assert.ok(fight.slip?.status === "WON");

  const held = { amount: fight.slip.payoutAmount, until: decidedAt };

  assert.deepEqual(
    getUndergroundLocalHeldWinnings(won.underground, nowMs),
    held,
  );
  assert.deepEqual(
    getUndergroundLocalHeldWinnings(won.underground, decidedAt - 1),
    held,
  );
  assert.equal(
    getUndergroundLocalHeldWinnings(won.underground, decidedAt),
    null,
  );

  // Cutting the replay short decides the slip on screen, and the hold ends.
  const cutAt = Date.parse(fight.startedAt) + 1;
  const cut = revealUndergroundLocalFight(won.underground, 1, cutAt);

  assert.deepEqual(
    getUndergroundLocalHeldWinnings(won.underground, cutAt),
    held,
  );
  assert.equal(getUndergroundLocalHeldWinnings(cut, cutAt), null);

  // A lost slip, a watched night and a new league hold nothing.
  const lost = start(context("10000"), slipOn(other(mainWinner)), seed);
  const watched = start(
    context("10000"),
    { commandId: "watch-1", fightNo: 1, slip: null },
    seed,
  );

  assert.equal(lost.response.fight.slip?.status, "LOST");
  assert.equal(getUndergroundLocalHeldWinnings(lost.underground, nowMs), null);
  assert.equal(
    getUndergroundLocalHeldWinnings(watched.underground, nowMs),
    null,
  );
  assert.equal(
    getUndergroundLocalHeldWinnings(createUndergroundLocalState(), nowMs),
    null,
  );
});

test("a slip may not spend winnings held on a screen", () => {
  let draws = 0;
  const request = (fightNo: number, amount: string) => ({
    commandId: "slip-1",
    fightNo,
    slip: { amount, picks: [{ boutNo: 1, corner: "RED" }] },
  });
  const startHeld = (
    balance: string,
    held: string | undefined,
    fightNo = 1,
    amount = "1000",
  ) =>
    startUndergroundLocalFight(context(balance), request(fightNo, amount), {
      nowMs,
      createSeed: () => {
        draws += 1;
        return "held";
      },
      held,
    });

  // 1,500 points with 600 of them held can spend 900.
  assert.throws(
    () => startHeld("1500", "600"),
    rejects("INSUFFICIENT_BALANCE"),
  );
  assert.throws(
    () => startHeld("1500", "600"),
    /600 of its points are winnings held/,
  );
  assert.throws(
    () => startHeld("1000", "5000"),
    rejects("INSUFFICIENT_BALANCE"),
  );
  // The fight number still comes before the balance, the balance before the
  // limits.
  assert.throws(() => startHeld("1500", "600", 2), rejects("FIGHT_CLOSED"));
  assert.throws(
    () => startHeld("1500", "1450", 1, "99"),
    rejects("INSUFFICIENT_BALANCE"),
  );
  assert.equal(draws, 0);

  assert.equal(startHeld("1600", "600").underground.fights.length, 1);
  assert.equal(startHeld("1000", "0").underground.fights.length, 1);
  assert.equal(startHeld("1000", undefined).underground.fights.length, 1);
  assert.equal(draws, 3);

  // A malformed hold is the caller's mistake, not a refused slip.
  for (const held of ["-1", "1.5", "", "abc"]) {
    assert.throws(
      () => startHeld("5000", held),
      (error: unknown) =>
        error instanceof Error && !(error instanceof UndergroundLocalError),
    );
  }

  // A retried start returns the night it played, whatever is held now.
  const first = startHeld("1000", "0");
  const retry = startUndergroundLocalFight(
    contextOf(first),
    request(1, "1000"),
    {
      nowMs: nowMs + 1_000,
      createSeed: () => {
        throw new Error("A retry must not draw a seed.");
      },
      held: "1000000",
    },
  );

  assert.equal(retry.response.replayed, true);
  assert.equal(retry.balance, first.balance);
  assert.equal(retry.underground, first.underground);
  assert.deepEqual(retry.response.fight, first.response.fight);
});
