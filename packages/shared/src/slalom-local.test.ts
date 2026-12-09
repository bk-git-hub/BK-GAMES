import assert from "node:assert/strict";
import { test } from "node:test";

import {
  createSlalomSeedFromKey,
  getSlalomSignalLength,
  hasSlalomPhotoReview,
  planSlalomPlayback,
  runSlalomRace,
  slalomEngineVersion,
  slalomPlaybackRules,
  type SlalomSide,
} from "@bk-games/game-engine";

import {
  SlalomLocalError,
  createSlalomLocalState,
  getSlalomLocalHeldWinnings,
  getSlalomLocalRecent,
  getSlalomLocalReplay,
  getSlalomLocalRevealAt,
  getSlalomLocalView,
  parseSlalomLocalState,
  replaySlalomLocalRace,
  revealSlalomLocalRace,
  slalomLocalRules,
  startSlalomLocalRace,
  type SlalomLocalContext,
  type SlalomLocalErrorCode,
  type SlalomLocalState,
} from "./slalom-local.js";

const nowMs = Date.parse("2026-12-08T03:00:00.000Z");

function context(
  balance = "10000",
  slalom: SlalomLocalState = createSlalomLocalState(),
): SlalomLocalContext {
  return { balance, slalom };
}

function seedOf(key: string) {
  return createSlalomSeedFromKey(key);
}

function start(
  current: SlalomLocalContext,
  request: unknown,
  seed = seedOf("slalom-test"),
  at = nowMs,
) {
  return startSlalomLocalRace(current, request, {
    nowMs: at,
    createSeed: () => seed,
  });
}

function refused(run: () => unknown, code: SlalomLocalErrorCode) {
  assert.throws(run, (error: unknown) => {
    assert.ok(error instanceof SlalomLocalError);
    assert.equal(error.code, code);
    return true;
  });
}

// A seed whose race `side` wins; `skip` picks a later one.
function seedWonBy(side: SlalomSide, skip = 0) {
  let found = 0;

  for (let index = 0; index < 500; index += 1) {
    const seed = seedOf(`win-${side}-${index}`);

    if (runSlalomRace(seed).winner === side) {
      if (found === skip) return seed;
      found += 1;
    }
  }

  throw new Error(`No test seed is won by ${side}.`);
}

// A seed whose race goes to a photo-finish review, decided by at least
// 1/1000 s.
function seedReviewed() {
  for (let index = 0; index < 500; index += 1) {
    const seed = seedOf(`photo-${index}`);
    const race = runSlalomRace(seed);

    if (hasSlalomPhotoReview(race) && race.margin !== 0) return seed;
  }

  throw new Error("No test seed goes to a photo-finish review.");
}

// Runs races one after another, each once the last one's result is in, with
// these seeds; no points.
function raceAll(seeds: string[], first = context("0")) {
  let current = first;
  let at = nowMs;

  for (const seed of seeds) {
    const raceNo = current.slalom.nextRaceNo;

    current = start(current, { commandId: `race-${raceNo}`, raceNo, pick: null, amount: null }, seed, at);
    at = Date.parse(current.slalom.races[current.slalom.races.length - 1].finishedAt);
  }

  return { current, at };
}

test("a new device opens race 1 with no races", () => {
  const view = getSlalomLocalView(context("500"), nowMs);

  assert.deepEqual(view, {
    nowMs,
    walletBalance: "500",
    nextRaceNo: 1,
    liveRace: null,
    lastRace: null,
    recent: { races: [], counts: { RED: 0, BLUE: 0 }, streak: null },
  });
});

test("a winning bet pays x1.97 at the start, shown once the result is in", () => {
  const seed = seedWonBy("RED");
  const raced = start(context(), { commandId: "race-1", raceNo: 1, pick: "RED", amount: "500" }, seed);
  const record = raced.slalom.races[0];

  assert.deepEqual(record.bet, {
    side: "RED",
    amount: "500",
    odds: 197,
    won: true,
    payout: "985",
  });
  assert.equal(raced.balance, (10000 - 500 + 985).toString());
  // The winnings stay off the screen until the result is in.
  assert.equal(raced.response.walletBalance, "9500");
  assert.deepEqual(raced.response.race.bet, { side: "RED", amount: "500", odds: 197 });
  assert.equal("result" in raced.response.race, false);
  assert.equal(raced.response.replayed, false);
  assert.equal(raced.response.nextRaceNo, 2);
  assert.equal(raced.slalom.nextRaceNo, 2);

  const finishedAtMs = Date.parse(record.finishedAt);

  assert.equal(getSlalomLocalView(raced, finishedAtMs - 1).walletBalance, "9500");
  assert.equal(getSlalomLocalView(raced, finishedAtMs).walletBalance, "10485");
});

test("a losing bet keeps the stake", () => {
  const seed = seedWonBy("BLUE");
  const raced = start(context(), { commandId: "race-1", raceNo: 1, pick: "RED", amount: "1000" }, seed);
  const bet = raced.slalom.races[0].bet;

  assert.equal(bet?.won, false);
  assert.equal(bet?.payout, "0");
  assert.equal(raced.balance, "9000");
  assert.equal(raced.response.walletBalance, "9000");
});

test("watching runs a race and moves no points", () => {
  const raced = start(context("0"), { commandId: "watch-1", raceNo: 1, pick: null, amount: null });
  const record = raced.slalom.races[0];

  assert.equal(raced.balance, "0");
  assert.equal(record.pick, null);
  assert.equal(record.bet, null);
  assert.equal(record.raceNo, 1);
  assert.equal(raced.slalom.nextRaceNo, 2);
});

test("backing a side for nothing follows it and moves no points", () => {
  const seed = seedWonBy("BLUE");
  const raced = start(context("0"), { commandId: "pick-1", raceNo: 1, pick: "BLUE", amount: null }, seed);
  const record = raced.slalom.races[0];

  assert.equal(raced.balance, "0");
  assert.equal(record.pick, "BLUE");
  assert.equal(record.bet, null);
  assert.equal(record.result.winner, "BLUE");

  // The plan slows the backed side's falls first.
  const replay = replaySlalomLocalRace(record);

  assert.ok(replay);
  assert.deepEqual(replay.plan, planSlalomPlayback(replay.race, "BLUE"));
});

test("the race is the seed's race, and the course draw is its last character", () => {
  const seed = seedOf("draw");
  const raced = start(context(), { commandId: "race-1", raceNo: 1, pick: null, amount: null }, seed);
  const race = runSlalomRace(seed);
  const record = raced.slalom.races[0];

  assert.equal(record.seed, seed);
  assert.equal(record.engineVersion, slalomEngineVersion);
  assert.deepEqual(record.result, {
    winner: race.winner,
    decidedBy: race.decidedBy,
    times: { RED: race.riders.RED.time, BLUE: race.riders.BLUE.time },
    falls: { RED: race.riders.RED.falls, BLUE: race.riders.BLUE.falls },
    gates: { RED: race.riders.RED.gates, BLUE: race.riders.BLUE.gates },
  });

  // The same seed with the other course draw: the same race, colours swapped.
  const flipped = `${seed.slice(0, 63)}${(parseInt(seed.charAt(63), 16) ^ 1).toString(16)}`;
  const other = start(context(), { commandId: "race-1", raceNo: 1, pick: null, amount: null }, flipped).slalom.races[0];

  assert.equal(other.result.winner, record.result.winner === "RED" ? "BLUE" : "RED");
  assert.equal(other.result.decidedBy, record.result.decidedBy);
  assert.deepEqual(other.result.times, { RED: record.result.times.BLUE, BLUE: record.result.times.RED });
  assert.deepEqual(other.result.gates, { RED: record.result.gates.BLUE, BLUE: record.result.gates.RED });
});

test("the gates open after the signal, and the result is in when the race is decided on screen", () => {
  const seed = seedWonBy("BLUE", 1);
  const raced = start(context(), { commandId: "race-1", raceNo: 1, pick: "BLUE", amount: "100" }, seed);
  const record = raced.slalom.races[0];
  const plan = planSlalomPlayback(runSlalomRace(seed), "BLUE");
  const startedAtMs = nowMs + 3000;

  assert.equal(getSlalomSignalLength(), 3);
  assert.equal(record.lockedAt, new Date(nowMs).toISOString());
  assert.equal(record.startedAt, new Date(startedAtMs).toISOString());
  assert.equal(
    record.finishedAt,
    new Date(startedAtMs + Math.ceil(plan.decidedWall * 1000)).toISOString(),
  );
  assert.equal(record.revealedAt, null);
  assert.equal(getSlalomLocalRevealAt(record), Date.parse(record.finishedAt));

  // On screen until the result is in, without it; then it is the last race.
  const finishedAtMs = Date.parse(record.finishedAt);
  const during = getSlalomLocalView(raced, finishedAtMs - 1);
  const after = getSlalomLocalView(raced, finishedAtMs);

  assert.equal(during.liveRace?.raceNo, 1);
  assert.equal(during.liveRace?.seed, seed);
  assert.equal("result" in (during.liveRace ?? {}), false);
  assert.deepEqual(during.liveRace?.bet, { side: "BLUE", amount: "100", odds: 197 });
  assert.equal(during.lastRace, null);
  assert.equal(during.nextRaceNo, 2);
  assert.deepEqual(during.recent.races, []);
  assert.equal(during.walletBalance, "9900");
  assert.equal(after.liveRace, null);
  assert.deepEqual(after.lastRace, record);
  assert.deepEqual(after.recent.races, [{ raceNo: 1, winner: "BLUE" }]);
  assert.equal(after.walletBalance, "10097");
});

test("a photo finish keeps the result and the winnings back until the review ends", () => {
  const seed = seedReviewed();
  const race = runSlalomRace(seed);
  const pick = race.winner;
  const raced = start(context(), { commandId: "race-1", raceNo: 1, pick, amount: "500" }, seed);
  const record = raced.slalom.races[0];
  const plan = planSlalomPlayback(race, pick);
  const startedAtMs = nowMs + 3000;
  const stoppedAtMs = startedAtMs + Math.ceil(plan.endWall * 1000);
  const finishedAtMs = Date.parse(record.finishedAt);

  // The replay stops, then the review runs before the result is in.
  assert.equal(plan.reviewWall, plan.endWall);
  assert.equal(plan.decidedWall, plan.endWall + slalomPlaybackRules.review);
  assert.equal(finishedAtMs, startedAtMs + Math.ceil(plan.decidedWall * 1000));
  assert.equal(getSlalomLocalRevealAt(record), finishedAtMs);
  assert.ok(stoppedAtMs < finishedAtMs);

  for (const at of [stoppedAtMs, finishedAtMs - 1]) {
    const view = getSlalomLocalView(raced, at);

    assert.equal(view.liveRace?.raceNo, 1);
    assert.equal("result" in (view.liveRace ?? {}), false);
    assert.equal(view.lastRace, null);
    assert.equal(view.walletBalance, "9500");
    assert.deepEqual(getSlalomLocalHeldWinnings(raced.slalom, at), { amount: "985", until: finishedAtMs });
  }

  const after = getSlalomLocalView(raced, finishedAtMs);

  assert.equal(after.liveRace, null);
  assert.equal(after.lastRace?.result.winner, pick);
  assert.equal(after.walletBalance, "10485");
  assert.equal(getSlalomLocalHeldWinnings(raced.slalom, finishedAtMs), null);
});

test("the next race waits for the result unless the player skips ahead", () => {
  const first = start(context(), { commandId: "race-1", raceNo: 1, pick: null, amount: null });
  const finishedAtMs = Date.parse(first.slalom.races[0].finishedAt);
  const next = { commandId: "race-2", raceNo: 2, pick: null, amount: null };

  refused(() => start(first, next, seedOf("next"), finishedAtMs - 1), "RACE_IN_PROGRESS");

  const skippedAt = nowMs + 5_000;
  const revealed = revealSlalomLocalRace(first.slalom, 1, skippedAt);

  assert.equal(revealed.races[0].revealedAt, new Date(skippedAt).toISOString());
  assert.equal(getSlalomLocalRevealAt(revealed.races[0]), skippedAt);

  const view = getSlalomLocalView({ ...first, slalom: revealed }, skippedAt);

  assert.equal(view.liveRace, null);
  assert.equal(view.lastRace?.raceNo, 1);
  assert.equal(view.recent.races.length, 1);

  const second = start({ ...first, slalom: revealed }, next, seedOf("next"), skippedAt);

  assert.equal(second.response.race.raceNo, 2);
});

test("skipping ahead changes nothing once the result is in or for another race", () => {
  const raced = start(context(), { commandId: "race-1", raceNo: 1, pick: null, amount: null });
  const finishedAtMs = Date.parse(raced.slalom.races[0].finishedAt);

  assert.equal(revealSlalomLocalRace(raced.slalom, 1, finishedAtMs), raced.slalom);
  assert.equal(revealSlalomLocalRace(raced.slalom, 2, nowMs + 1_000), raced.slalom);

  const empty = createSlalomLocalState();

  assert.equal(revealSlalomLocalRace(empty, 1, nowMs), empty);

  const once = revealSlalomLocalRace(raced.slalom, 1, nowMs + 1_000);

  assert.equal(revealSlalomLocalRace(once, 1, nowMs + 2_000), once);
});

test("a bet is checked in order before the seed is drawn", () => {
  let draws = 0;
  const createSeed = () => {
    draws += 1;
    return seedOf("checked");
  };
  const tryStart = (balance: string, amount: string | null, raceNo = 1) =>
    startSlalomLocalRace(
      context(balance),
      { commandId: "race-1", raceNo, pick: "RED", amount },
      { nowMs, createSeed },
    );

  refused(() => tryStart("500", "1000"), "INSUFFICIENT_BALANCE");
  refused(() => tryStart("5000", "99"), "BET_TOO_LOW");
  refused(() => tryStart("5000", "1001"), "BET_TOO_HIGH");
  refused(() => tryStart("5000", "100", 2), "RACE_CLOSED");
  // The balance before the limits, the race number before the balance.
  refused(() => tryStart("50", "99"), "INSUFFICIENT_BALANCE");
  refused(() => tryStart("500", "1001"), "INSUFFICIENT_BALANCE");
  refused(() => tryStart("50", "5000", 3), "RACE_CLOSED");
  assert.equal(draws, 0);

  // A race on screen comes before the balance.
  const live = start(context("100"), { commandId: "race-0", raceNo: 1, pick: null, amount: null });

  refused(
    () =>
      startSlalomLocalRace(
        live,
        { commandId: "race-1", raceNo: 2, pick: "RED", amount: "5000" },
        { nowMs, createSeed },
      ),
    "RACE_IN_PROGRESS",
  );
  assert.equal(draws, 0);

  tryStart("5000", slalomLocalRules.maxBet);
  tryStart("5000", slalomLocalRules.minBet);
  assert.equal(draws, 2);
  assert.equal(slalomLocalRules.minBet, "100");
  assert.equal(slalomLocalRules.maxBet, "1000");
});

test("a malformed start is refused", () => {
  const watch = { commandId: "race-1", raceNo: 1, pick: null, amount: null };
  const bad = [
    null,
    "race",
    [],
    { ...watch, commandId: "" },
    { ...watch, commandId: "  " },
    { ...watch, commandId: 7 },
    { ...watch, commandId: "x".repeat(129) },
    { ...watch, raceNo: 0 },
    { ...watch, raceNo: 1.5 },
    { ...watch, raceNo: "1" },
    { commandId: "race-1", raceNo: 1 },
    { commandId: "race-1", raceNo: 1, pick: null },
    { commandId: "race-1", raceNo: 1, amount: null },
    { ...watch, pick: "GREEN" },
    { ...watch, pick: "red" },
    { ...watch, pick: 1 },
    { ...watch, pick: "RED", amount: 100 },
    { ...watch, pick: "RED", amount: "0" },
    { ...watch, pick: "RED", amount: "-100" },
    { ...watch, pick: "RED", amount: "1e3" },
    { ...watch, pick: "RED", amount: "100.5" },
    // Points need a side.
    { ...watch, amount: "100" },
  ];

  for (const request of bad) {
    refused(() => start(context(), request), "INVALID_REQUEST");
  }
});

test("a seed must be 64 hex characters", () => {
  assert.throws(() => start(context(), { commandId: "race-1", raceNo: 1, pick: null, amount: null }, "a".repeat(32)));

  // Upper case is read as lower case.
  const upper = start(context(), { commandId: "race-1", raceNo: 1, pick: null, amount: null }, seedOf("case").toUpperCase());

  assert.equal(upper.slalom.races[0].seed, seedOf("case"));
});

test("a retried start returns the race it ran, once", () => {
  const request = { commandId: "race-1", raceNo: 1, pick: "BLUE", amount: "500" };
  const first = start(context(), request);
  const again = start(first, request, seedOf("other"), nowMs + 60_000);

  assert.equal(again.response.replayed, true);
  assert.equal(again.balance, first.balance);
  assert.deepEqual(again.slalom, first.slalom);
  assert.deepEqual(again.response.race, first.response.race);
  assert.equal(again.response.walletBalance, first.balance);

  refused(() => start(first, { ...request, amount: "1000" }), "IDEMPOTENCY_CONFLICT");
  refused(() => start(first, { ...request, amount: null }), "IDEMPOTENCY_CONFLICT");
  refused(() => start(first, { ...request, pick: "RED" }), "IDEMPOTENCY_CONFLICT");
  refused(() => start(first, { ...request, raceNo: 2 }), "IDEMPOTENCY_CONFLICT");
});

test("the screen replays the race that was settled", () => {
  const raced = start(context(), { commandId: "race-1", raceNo: 1, pick: "RED", amount: "100" }, seedOf("replay"));
  const record = raced.slalom.races[0];
  const replay = replaySlalomLocalRace(record);

  assert.ok(replay);
  assert.ok(replay.race.frames);
  assert.equal(replay.race.winner, record.result.winner);
  assert.equal(
    Date.parse(record.startedAt) + Math.ceil(replay.plan.decidedWall * 1000),
    Date.parse(record.finishedAt),
  );
  assert.deepEqual(replay.plan, planSlalomPlayback(replay.race, "RED"));
  assert.deepEqual(getSlalomLocalReplay(raced.slalom, 1), replay);
  assert.equal(getSlalomLocalReplay(raced.slalom, 2), null);

  // Another engine, or a result this engine would not reach, plays nothing.
  const other = record.result.winner === "RED" ? "BLUE" : "RED";

  assert.equal(replaySlalomLocalRace({ ...record, engineVersion: "slalom-v0" }), null);
  assert.equal(replaySlalomLocalRace({ ...record, result: { ...record.result, winner: other } }), null);
  assert.equal(
    replaySlalomLocalRace({
      ...record,
      result: { ...record.result, times: { RED: 30, BLUE: record.result.times.BLUE } },
    }),
    null,
  );
  assert.equal(
    replaySlalomLocalRace({ ...record, result: { ...record.result, decidedBy: "dnf" } }),
    null,
  );
});

test("the device keeps the last 30 races", () => {
  const seeds = Array.from({ length: 32 }, (_, index) => seedOf(`keep-${index}`));
  const { current } = raceAll(seeds);

  assert.equal(current.slalom.races.length, 30);
  assert.equal(current.slalom.races[0].raceNo, 3);
  assert.equal(current.slalom.nextRaceNo, 33);
});

test("the recent strip shows the latest 20 results and the side on a run", () => {
  const blue = Array.from({ length: 3 }, (_, index) => seedWonBy("BLUE", index));
  const red = Array.from({ length: 22 }, (_, index) => seedWonBy("RED", index));
  // BLUE wins three, then RED wins 22: the strip holds RED's last 20, and
  // the run counts all 22.
  const { current, at } = raceAll([...blue, ...red]);
  const recent = getSlalomLocalRecent(current.slalom, at);

  assert.equal(recent.races.length, 20);
  assert.deepEqual(recent.races.map((race) => race.raceNo), Array.from({ length: 20 }, (_, index) => index + 6));
  assert.deepEqual(recent.counts, { RED: 20, BLUE: 0 });
  assert.deepEqual(recent.streak, { side: "RED", count: 22 });
  assert.deepEqual(getSlalomLocalView(current, at).recent, recent);

  // A race on screen stays out of the strip and the run until its result.
  const live = start(
    current,
    { commandId: "race-26", raceNo: 26, pick: null, amount: null },
    seedWonBy("BLUE", 3),
    at,
  );

  assert.deepEqual(getSlalomLocalRecent(live.slalom, at), recent);

  const finishedAtMs = Date.parse(live.slalom.races[live.slalom.races.length - 1].finishedAt);
  const after = getSlalomLocalRecent(live.slalom, finishedAtMs);

  assert.deepEqual(after.races.map((race) => race.winner), [...Array<SlalomSide>(19).fill("RED"), "BLUE"]);
  assert.deepEqual(after.counts, { RED: 19, BLUE: 1 });
  assert.deepEqual(after.streak, { side: "BLUE", count: 1 });
});

test("the strip keeps every race whose result was in when the clock goes back", () => {
  const { current } = raceAll([
    seedWonBy("RED"),
    seedWonBy("RED", 1),
    seedWonBy("BLUE"),
  ]);
  // The device clock goes back into race 1. The latest race is on screen
  // again, but races 1 and 2 had their results in before the next one could
  // start: the strip and the run keep them, as lastRace does.
  const view = getSlalomLocalView(current, nowMs + 10_000);

  assert.equal(view.liveRace?.raceNo, 3);
  assert.equal(view.lastRace?.raceNo, 2);
  assert.deepEqual(view.recent, {
    races: [
      { raceNo: 1, winner: "RED" },
      { raceNo: 2, winner: "RED" },
    ],
    counts: { RED: 2, BLUE: 0 },
    streak: { side: "RED", count: 2 },
  });
});

test("a run counts only within the 30 stored races", () => {
  const red = Array.from({ length: 33 }, (_, index) => seedWonBy("RED", index));
  const { current, at } = raceAll(red);
  const recent = getSlalomLocalRecent(current.slalom, at);

  assert.deepEqual(recent.streak, { side: "RED", count: 30 });
  assert.equal(recent.races.length, 20);
});

test("a stored state reads back, and a damaged race is dropped", () => {
  const first = start(context(), { commandId: "race-1", raceNo: 1, pick: "RED", amount: "100" });
  const finishedAtMs = Date.parse(first.slalom.races[0].finishedAt);
  const second = start(first, { commandId: "race-2", raceNo: 2, pick: null, amount: null }, seedOf("second"), finishedAtMs);
  const stored = JSON.parse(JSON.stringify(second.slalom)) as {
    version: number;
    nextRaceNo: unknown;
    races: Record<string, unknown>[];
  };

  assert.deepEqual(parseSlalomLocalState(stored), second.slalom);
  assert.equal(parseSlalomLocalState({ ...stored, version: 2 }), null);
  assert.equal(parseSlalomLocalState("slalom"), null);
  assert.equal(parseSlalomLocalState(null), null);

  const result = stored.races[0].result as Record<string, unknown>;
  const damagedRaces = [
    { ...stored.races[0], result: null },
    { ...stored.races[0], result: { ...result, winner: "GREEN" } },
    { ...stored.races[0], result: { ...result, decidedBy: "draw" } },
    { ...stored.races[0], result: { ...result, times: { RED: "25" } } },
    { ...stored.races[0], result: { ...result, gates: { RED: 21, BLUE: 20 } } },
    { ...stored.races[0], seed: "a".repeat(32) },
    { ...stored.races[0], pick: "BLUE" },
    { ...stored.races[0], bet: { ...(stored.races[0].bet as object), won: "yes" } },
    { ...stored.races[0], finishedAt: "later" },
  ];

  for (const race of damagedRaces) {
    const damaged = parseSlalomLocalState({ ...stored, races: [race, stored.races[1]] });

    assert.equal(damaged?.races.length, 1);
    assert.equal(damaged?.races[0].raceNo, 2);
    assert.equal(damaged?.nextRaceNo, 3);
  }

  // The next race never goes back behind a stored one.
  assert.equal(parseSlalomLocalState({ ...stored, nextRaceNo: 1 })?.nextRaceNo, 3);
  assert.equal(parseSlalomLocalState({ ...stored, nextRaceNo: "x" })?.nextRaceNo, 3);
  assert.equal(parseSlalomLocalState({ ...stored, nextRaceNo: 9 })?.nextRaceNo, 9);
  assert.deepEqual(parseSlalomLocalState({ version: 1 }), createSlalomLocalState());
});

test("a winning bet's payout is held until its result is in or the player skips ahead", () => {
  const won = start(context(), { commandId: "race-1", raceNo: 1, pick: "RED", amount: "500" }, seedWonBy("RED"));
  const finishedAtMs = Date.parse(won.slalom.races[0].finishedAt);
  const held = { amount: "985", until: finishedAtMs };

  assert.deepEqual(getSlalomLocalHeldWinnings(won.slalom, nowMs), held);
  assert.deepEqual(getSlalomLocalHeldWinnings(won.slalom, finishedAtMs - 1), held);
  assert.equal(getSlalomLocalHeldWinnings(won.slalom, finishedAtMs), null);

  // Skipping ahead puts the result up, and the hold ends with it.
  const skippedAt = nowMs + 5_000;
  const skipped = revealSlalomLocalRace(won.slalom, 1, skippedAt);

  assert.deepEqual(getSlalomLocalHeldWinnings(won.slalom, skippedAt), held);
  assert.equal(getSlalomLocalHeldWinnings(skipped, skippedAt), null);

  // A lost bet, a watched race and a new device hold nothing.
  const lost = start(context(), { commandId: "race-1", raceNo: 1, pick: "RED", amount: "500" }, seedWonBy("BLUE"));
  const watched = start(context(), { commandId: "race-1", raceNo: 1, pick: null, amount: null }, seedWonBy("RED"));

  assert.equal(getSlalomLocalHeldWinnings(lost.slalom, nowMs), null);
  assert.equal(getSlalomLocalHeldWinnings(watched.slalom, nowMs), null);
  assert.equal(getSlalomLocalHeldWinnings(createSlalomLocalState(), nowMs), null);
});

test("a bet may not spend winnings held on a screen", () => {
  let draws = 0;
  const startHeld = (balance: string, held: string | undefined, raceNo = 1, amount = "1000") =>
    startSlalomLocalRace(
      context(balance),
      { commandId: "race-1", raceNo, pick: "RED", amount },
      {
        nowMs,
        createSeed: () => {
          draws += 1;
          return seedOf("held");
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

  assert.equal(startHeld("1600", "600").slalom.races.length, 1);
  assert.equal(startHeld("1000", "0").slalom.races.length, 1);
  assert.equal(startHeld("1000", undefined).slalom.races.length, 1);
  assert.equal(draws, 3);

  // A malformed hold is the caller's mistake, not a refused bet.
  for (const held of ["-1", "1.5", "", "abc"]) {
    assert.throws(
      () => startHeld("5000", held),
      (error: unknown) => error instanceof Error && !(error instanceof SlalomLocalError),
    );
  }
});

test("a retried start returns its race whatever is held now", () => {
  const request = { commandId: "race-1", raceNo: 1, pick: "BLUE", amount: "1000" };
  const first = start(context("1000"), request);
  const again = startSlalomLocalRace(first, request, {
    nowMs: nowMs + 1_000,
    createSeed: () => seedOf("other"),
    held: "1000000",
  });

  assert.equal(again.response.replayed, true);
  assert.equal(again.balance, first.balance);
  assert.deepEqual(again.slalom, first.slalom);
  assert.deepEqual(again.response.race, first.response.race);
});

test("the balance the screen may show never goes below 0", () => {
  const request = {
    commandId: "race-1",
    raceNo: 1,
    pick: "RED",
    amount: "1000",
  };
  const raced = start(context("1000"), request, seedWonBy("RED"));
  // A card table, or a tab still on an older version, spent the winnings
  // while the race was on screen.
  const spent = context("100", raced.slalom);

  assert.equal(getSlalomLocalHeldWinnings(spent.slalom, nowMs)?.amount, "1970");
  assert.equal(getSlalomLocalView(spent, nowMs).walletBalance, "0");

  const again = startSlalomLocalRace(spent, request, {
    nowMs,
    createSeed: () => seedOf("unused"),
  });

  assert.equal(again.response.replayed, true);
  assert.equal(again.response.walletBalance, "0");
});
