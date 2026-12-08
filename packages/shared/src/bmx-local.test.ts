import assert from "node:assert/strict";
import { test } from "node:test";

import {
  bmxEngineVersion,
  getBmxCadenceLength,
  getBmxOdds,
  planBmxPlayback,
  runBmxRace,
} from "@bk-games/game-engine";

import {
  BmxLocalError,
  bmxLocalRules,
  createBmxLocalState,
  getBmxLocalHeldWinnings,
  getBmxLocalRevealAt,
  getBmxLocalView,
  parseBmxLocalState,
  replayBmxLocalRace,
  revealBmxLocalRace,
  startBmxLocalRace,
  type BmxLocalContext,
  type BmxLocalErrorCode,
  type BmxLocalState,
} from "./bmx-local.js";

const nowMs = Date.parse("2026-12-07T03:00:00.000Z");

function context(
  balance = "10000",
  bmx: BmxLocalState = createBmxLocalState(),
): BmxLocalContext {
  return { balance, bmx };
}

function start(
  current: BmxLocalContext,
  request: unknown,
  seed = "a".repeat(32),
  at = nowMs,
) {
  return startBmxLocalRace(current, request, {
    nowMs: at,
    createSeed: () => seed,
  });
}

function refused(run: () => unknown, code: BmxLocalErrorCode) {
  assert.throws(run, (error: unknown) => {
    assert.ok(error instanceof BmxLocalError);
    assert.equal(error.code, code);
    return true;
  });
}

// A seed and the rider who wins it.
function seedWonBy(riderId: number) {
  for (let index = 0; index < 500; index += 1) {
    const seed = `win-${riderId}-${index}`;

    if (runBmxRace(seed).results[0].id === riderId) {
      return seed;
    }
  }

  throw new Error(`No test seed is won by rider ${riderId}.`);
}

test("a new device opens race 1 with no races", () => {
  const view = getBmxLocalView(context("500"), nowMs);

  assert.deepEqual(view, {
    nowMs,
    walletBalance: "500",
    nextRaceNo: 1,
    liveRace: null,
    lastRace: null,
  });
});

test("a winning bet pays the stake times the odds at the start", () => {
  const seed = seedWonBy(3);
  const raced = start(
    context(),
    { commandId: "race-1", raceNo: 1, pick: 3, amount: "500" },
    seed,
  );
  const bet = raced.response.race.bet;
  const odds = getBmxOdds(3) as number;

  assert.deepEqual(bet, {
    riderId: 3,
    amount: "500",
    odds,
    status: "WON",
    payoutAmount: Math.floor((500 * odds) / 10).toString(),
  });
  assert.equal(
    raced.balance,
    (10000 - 500 + Math.floor((500 * odds) / 10)).toString(),
  );
  assert.equal(raced.response.walletBalance, raced.balance);
  assert.equal(raced.response.replayed, false);
  assert.equal(raced.response.nextRaceNo, 2);
  assert.equal(raced.bmx.nextRaceNo, 2);
});

test("a losing bet keeps the stake", () => {
  const seed = seedWonBy(5);
  const raced = start(
    context(),
    { commandId: "race-1", raceNo: 1, pick: 2, amount: "1000" },
    seed,
  );

  assert.equal(raced.response.race.bet?.status, "LOST");
  assert.equal(raced.response.race.bet?.payoutAmount, "0");
  assert.equal(raced.balance, "9000");
});

test("watching runs a race and moves no points", () => {
  const raced = start(context("0"), { commandId: "watch-1", raceNo: 1, pick: null, amount: null });

  assert.equal(raced.balance, "0");
  assert.equal(raced.response.race.bet, null);
  assert.equal(raced.response.race.raceNo, 1);
  assert.equal(raced.bmx.nextRaceNo, 2);
  assert.equal(raced.bmx.races.length, 1);
});

test("a pick without points follows a rider and moves no points", () => {
  const seed = seedWonBy(7);
  const raced = start(context("0"), { commandId: "pick-1", raceNo: 1, pick: 7, amount: null }, seed);
  const record = raced.response.race;

  assert.equal(raced.balance, "0");
  assert.equal(record.pick, 7);
  assert.equal(record.bet, null);
  assert.equal(record.results[0].riderId, 7);
  // The plan slows the picked rider's crashes too.
  const replay = replayBmxLocalRace(record);

  assert.ok(replay);
  assert.deepEqual(replay.plan, planBmxPlayback(replay.race, 7));
});

test("the race is the seed's race, recorded in finishing order", () => {
  const seed = "b".repeat(32);
  const raced = start(context(), { commandId: "race-1", raceNo: 1, pick: null, amount: null }, seed);
  const race = runBmxRace(seed);
  const record = raced.response.race;

  assert.equal(record.seed, seed);
  assert.equal(record.engineVersion, bmxEngineVersion);
  assert.equal(record.holeshot, race.holeshot);
  assert.deepEqual(
    record.results,
    race.results.map((result) => ({
      riderId: result.id,
      place: result.place,
      time: result.time,
      status: result.status,
      crashes: result.crashes,
      mistakes: result.mistakes,
      lane: result.lane,
    })),
  );
});

test("the gate drops after the call, and the result is in when the last rider is", () => {
  const seed = "c".repeat(32);
  const raced = start(context(), { commandId: "race-1", raceNo: 1, pick: 1, amount: "100" }, seed);
  const record = raced.response.race;
  const race = runBmxRace(seed, { record: true });
  const plan = planBmxPlayback(race, 1);
  const startedAtMs = nowMs + Math.round(getBmxCadenceLength(race.gateDelay) * 1000);

  assert.equal(record.lockedAt, new Date(nowMs).toISOString());
  assert.equal(record.startedAt, new Date(startedAtMs).toISOString());
  assert.equal(
    record.finishedAt,
    new Date(startedAtMs + Math.ceil(plan.revealWall * 1000)).toISOString(),
  );
  assert.equal(record.revealedAt, null);
  assert.equal(getBmxLocalRevealAt(record), Date.parse(record.finishedAt));

  // On screen until the result is in; then it is the last race.
  const finishedAtMs = Date.parse(record.finishedAt);
  const during = getBmxLocalView(raced, finishedAtMs - 1);
  const after = getBmxLocalView(raced, finishedAtMs);

  assert.equal(during.liveRace?.raceNo, 1);
  assert.equal(during.lastRace, null);
  assert.equal(during.nextRaceNo, 2);
  assert.equal(after.liveRace, null);
  assert.equal(after.lastRace?.raceNo, 1);
});

test("the next race waits for the result unless the player skips ahead", () => {
  const first = start(context(), { commandId: "race-1", raceNo: 1, pick: null, amount: null });
  const finishedAtMs = Date.parse(first.response.race.finishedAt);
  const next = { commandId: "race-2", raceNo: 2, pick: null, amount: null };

  refused(() => start(first, next, "d".repeat(32), finishedAtMs - 1), "RACE_IN_PROGRESS");

  const skippedAt = nowMs + 5_000;
  const revealed = revealBmxLocalRace(first.bmx, 1, skippedAt);

  assert.equal(revealed.races[0].revealedAt, new Date(skippedAt).toISOString());
  assert.equal(getBmxLocalRevealAt(revealed.races[0]), skippedAt);
  assert.equal(getBmxLocalView({ ...first, bmx: revealed }, skippedAt).liveRace, null);

  const second = start({ ...first, bmx: revealed }, next, "d".repeat(32), skippedAt);

  assert.equal(second.response.race.raceNo, 2);
});

test("skipping ahead changes nothing once the result is in or for another race", () => {
  const raced = start(context(), { commandId: "race-1", raceNo: 1, pick: null, amount: null });
  const finishedAtMs = Date.parse(raced.response.race.finishedAt);

  assert.equal(revealBmxLocalRace(raced.bmx, 1, finishedAtMs), raced.bmx);
  assert.equal(revealBmxLocalRace(raced.bmx, 2, nowMs + 1_000), raced.bmx);
  const empty = createBmxLocalState();

  assert.equal(revealBmxLocalRace(empty, 1, nowMs), empty);

  const once = revealBmxLocalRace(raced.bmx, 1, nowMs + 1_000);

  assert.equal(revealBmxLocalRace(once, 1, nowMs + 2_000), once);
});

test("a bet is checked before the seed is drawn", () => {
  let draws = 0;
  const createSeed = () => {
    draws += 1;
    return "e".repeat(32);
  };
  const tryStart = (balance: string, amount: string | null, raceNo = 1) =>
    startBmxLocalRace(context(balance), { commandId: "race-1", raceNo, pick: 1, amount }, { nowMs, createSeed });

  refused(() => tryStart("500", "1000"), "INSUFFICIENT_BALANCE");
  refused(() => tryStart("5000", "99"), "BET_TOO_LOW");
  refused(() => tryStart("5000", "1001"), "BET_TOO_HIGH");
  refused(() => tryStart("5000", "100", 2), "RACE_CLOSED");
  assert.equal(draws, 0);

  tryStart("5000", bmxLocalRules.maxBet);
  assert.equal(draws, 1);
});

test("a malformed start is refused", () => {
  const watch = { commandId: "race-1", raceNo: 1, pick: null, amount: null };
  const bad = [
    null,
    "race",
    { ...watch, commandId: "" },
    { ...watch, commandId: "x".repeat(129) },
    { ...watch, raceNo: 0 },
    { ...watch, raceNo: 1.5 },
    { commandId: "race-1", raceNo: 1 },
    { commandId: "race-1", raceNo: 1, pick: null },
    { commandId: "race-1", raceNo: 1, amount: null },
    { ...watch, pick: 9 },
    { ...watch, pick: 0 },
    { ...watch, pick: "1" },
    { ...watch, pick: 1, amount: 100 },
    { ...watch, pick: 1, amount: "0" },
    { ...watch, pick: 1, amount: "-100" },
    { ...watch, pick: 1, amount: "1e3" },
    // Points need a rider.
    { ...watch, amount: "100" },
  ];

  for (const request of bad) {
    refused(() => start(context(), request), "INVALID_REQUEST");
  }
});

test("a retried start returns the race it ran, once", () => {
  const request = { commandId: "race-1", raceNo: 1, pick: 4, amount: "500" };
  const first = start(context(), request);
  const again = start(first, request, "f".repeat(32), nowMs + 60_000);

  assert.equal(again.response.replayed, true);
  assert.equal(again.balance, first.balance);
  assert.deepEqual(again.bmx, first.bmx);
  assert.deepEqual(again.response.race, first.response.race);

  refused(() => start(first, { ...request, amount: "1000" }), "IDEMPOTENCY_CONFLICT");
  refused(() => start(first, { ...request, amount: null }), "IDEMPOTENCY_CONFLICT");
  refused(() => start(first, { ...request, pick: 5 }), "IDEMPOTENCY_CONFLICT");
});

test("the screen replays the race that was settled", () => {
  const raced = start(context(), { commandId: "race-1", raceNo: 1, pick: 6, amount: "100" }, "g".repeat(32));
  const record = raced.response.race;
  const replay = replayBmxLocalRace(record);

  assert.ok(replay);
  assert.ok(replay.race.frames);
  assert.equal(replay.race.results[0].id, record.results[0].riderId);
  assert.equal(
    Date.parse(record.startedAt) + Math.ceil(replay.plan.revealWall * 1000),
    Date.parse(record.finishedAt),
  );
  assert.deepEqual(replay.plan, planBmxPlayback(replay.race, 6));

  // Another engine, or a result this engine would not reach, plays nothing.
  assert.equal(replayBmxLocalRace({ ...record, engineVersion: "bmx-v0" }), null);
  assert.equal(
    replayBmxLocalRace({
      ...record,
      results: [...record.results].reverse().map((result, index) => ({ ...result, place: index + 1 })),
    }),
    null,
  );
});

test("the device keeps the last 30 races", () => {
  let current = context("0");
  let at = nowMs;

  for (let raceNo = 1; raceNo <= 32; raceNo += 1) {
    current = start(current, { commandId: `race-${raceNo}`, raceNo, pick: null, amount: null }, `seed-${raceNo}`, at);
    at = Date.parse(current.bmx.races[current.bmx.races.length - 1].finishedAt);
  }

  assert.equal(current.bmx.races.length, 30);
  assert.equal(current.bmx.races[0].raceNo, 3);
  assert.equal(current.bmx.nextRaceNo, 33);
});

test("a stored state reads back, and a damaged race is dropped", () => {
  const first = start(context(), { commandId: "race-1", raceNo: 1, pick: 2, amount: "100" });
  const finishedAtMs = Date.parse(first.response.race.finishedAt);
  const second = start(first, { commandId: "race-2", raceNo: 2, pick: null, amount: null }, "h".repeat(32), finishedAtMs);
  const stored = JSON.parse(JSON.stringify(second.bmx)) as {
    version: number;
    nextRaceNo: unknown;
    races: Record<string, unknown>[];
  };

  assert.deepEqual(parseBmxLocalState(stored), second.bmx);
  assert.equal(parseBmxLocalState({ ...stored, version: 2 }), null);
  assert.equal(parseBmxLocalState("bmx"), null);

  const damaged = parseBmxLocalState({
    ...stored,
    races: [{ ...stored.races[0], results: [] }, stored.races[1]],
  });

  assert.equal(damaged?.races.length, 1);
  assert.equal(damaged?.races[0].raceNo, 2);
  assert.equal(damaged?.nextRaceNo, 3);

  // The next race never goes back behind a stored one.
  assert.equal(parseBmxLocalState({ ...stored, nextRaceNo: 1 })?.nextRaceNo, 3);
  assert.equal(parseBmxLocalState({ ...stored, nextRaceNo: "x" })?.nextRaceNo, 3);
  assert.deepEqual(parseBmxLocalState({ version: 1 }), createBmxLocalState());
});

test("a winning bet's payout is held until the last rider is in or the player skips ahead", () => {
  const won = start(context(), { commandId: "race-1", raceNo: 1, pick: 3, amount: "500" }, seedWonBy(3));
  const finishedAtMs = Date.parse(won.response.race.finishedAt);
  const payoutAmount = won.response.race.bet?.payoutAmount;

  assert.ok(payoutAmount);

  const held = { amount: payoutAmount, until: finishedAtMs };

  assert.deepEqual(getBmxLocalHeldWinnings(won.bmx, nowMs), held);
  assert.deepEqual(getBmxLocalHeldWinnings(won.bmx, finishedAtMs - 1), held);
  assert.equal(getBmxLocalHeldWinnings(won.bmx, finishedAtMs), null);

  // Skipping ahead puts the result up, and the hold ends with it.
  const skippedAt = nowMs + 5_000;

  assert.deepEqual(getBmxLocalHeldWinnings(won.bmx, skippedAt), held);
  assert.equal(getBmxLocalHeldWinnings(revealBmxLocalRace(won.bmx, 1, skippedAt), skippedAt), null);

  // A lost bet, a watched race and a new device hold nothing.
  const lost = start(context(), { commandId: "race-1", raceNo: 1, pick: 3, amount: "500" }, seedWonBy(5));
  const watched = start(context(), { commandId: "race-1", raceNo: 1, pick: null, amount: null }, seedWonBy(3));

  assert.equal(lost.response.race.bet?.status, "LOST");
  assert.equal(getBmxLocalHeldWinnings(lost.bmx, nowMs), null);
  assert.equal(getBmxLocalHeldWinnings(watched.bmx, nowMs), null);
  assert.equal(getBmxLocalHeldWinnings(createBmxLocalState(), nowMs), null);
});

test("a bet may not spend winnings held on a screen", () => {
  let draws = 0;
  const startHeld = (balance: string, held: string | undefined, raceNo = 1, amount = "1000") =>
    startBmxLocalRace(
      context(balance),
      { commandId: "race-1", raceNo, pick: 1, amount },
      {
        nowMs,
        createSeed: () => {
          draws += 1;
          return "e".repeat(32);
        },
        held,
      },
    );

  // 1,500 points with 600 of them held can spend 900.
  refused(() => startHeld("1500", "600"), "INSUFFICIENT_BALANCE");
  assert.throws(() => startHeld("1500", "600"), /600 of its points are winnings held/);
  refused(() => startHeld("1000", "5000"), "INSUFFICIENT_BALANCE");
  // The race number still comes before the balance, the balance before the limits.
  refused(() => startHeld("1500", "600", 2), "RACE_CLOSED");
  refused(() => startHeld("1500", "1450", 1, "99"), "INSUFFICIENT_BALANCE");
  assert.equal(draws, 0);

  assert.equal(startHeld("1600", "600").bmx.races.length, 1);
  assert.equal(startHeld("1000", "0").bmx.races.length, 1);
  assert.equal(startHeld("1000", undefined).bmx.races.length, 1);
  assert.equal(draws, 3);

  // A malformed hold is the caller's mistake, not a refused bet.
  for (const held of ["-1", "1.5", "", "abc"]) {
    assert.throws(
      () => startHeld("5000", held),
      (error: unknown) => error instanceof Error && !(error instanceof BmxLocalError),
    );
  }
});

test("a retried start returns its race whatever is held now", () => {
  const request = { commandId: "race-1", raceNo: 1, pick: 4, amount: "1000" };
  const first = start(context("1000"), request);
  const again = startBmxLocalRace(first, request, {
    nowMs: nowMs + 1_000,
    createSeed: () => "f".repeat(32),
    held: "1000000",
  });

  assert.equal(again.response.replayed, true);
  assert.equal(again.balance, first.balance);
  assert.deepEqual(again.bmx, first.bmx);
  assert.deepEqual(again.response.race, first.response.race);
});
