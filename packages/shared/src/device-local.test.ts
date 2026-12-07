import assert from "node:assert/strict";
import { test } from "node:test";

import { playBaccaratLocalRound } from "./baccarat-local.js";
import { createBmxLocalState, startBmxLocalRace } from "./bmx-local.js";
import {
  createBlackjackLocalState,
  placeBlackjackLocalBet,
  takeBlackjackLocalSeat,
} from "./blackjack-local.js";
import {
  claimDeviceLocalDailyReward,
  createDeviceLocalState,
  getDeviceLocalDailyReward,
  getDeviceRacingState,
  migrateRacingLocalState,
  parseDeviceLocalState,
  withDeviceRacingState,
  type DeviceLocalState,
} from "./device-local.js";
import { getRacingPreseasonRecords } from "./racing-form.js";
import {
  buyRacingLocalTip,
  createRacingLocalState,
  startRacingLocalRace,
  type RacingLocalState,
} from "./racing-local.js";
import {
  createUndergroundLocalState,
  startUndergroundLocalFight,
} from "./underground-local.js";

const nowMs = Date.parse("2026-12-05T03:00:00.000Z");
const newRacing = {
  nextRaceNo: 1,
  races: [],
  records: getRacingPreseasonRecords(),
  nextRace: null,
};

function roundTrip(state: DeviceLocalState) {
  return parseDeviceLocalState(JSON.parse(JSON.stringify(state)) as unknown);
}

function racingWithHistory(): RacingLocalState {
  const started = startRacingLocalRace(
    { ...createRacingLocalState(), balance: "5000" },
    {
      commandId: "derby-1",
      raceNo: 1,
      tickets: [{ betType: "WIN", entryNumbers: [1], amount: "100" }],
    },
    {
      nowMs,
      createSeed: () => "a".repeat(64),
      createRaceId: () => "race-1",
    },
  );

  return { ...started.state, lastDailyRewardDate: "2026-12-04" };
}

test("a new device starts with no points and empty tables", () => {
  const device = createDeviceLocalState();

  assert.equal(device.balance, "0");
  assert.equal(device.lastDailyRewardDate, null);
  assert.deepEqual(device.racing, newRacing);
  assert.equal(device.blackjack.phase, "WAITING");
  assert.equal(device.baccarat.nextRoundNo, 1);
  assert.deepEqual(device.underground, createUndergroundLocalState());
  assert.equal(device.underground.nextFight.fightNo, 1);
  assert.deepEqual(device.bmx, createBmxLocalState());
  assert.deepEqual(roundTrip(device), device);
});

test("BK Derby's points, reward date and races carry over", () => {
  const racing = racingWithHistory();
  const device = migrateRacingLocalState(racing);

  assert.equal(device.balance, racing.balance);
  assert.equal(device.lastDailyRewardDate, "2026-12-04");
  assert.equal(device.racing.races.length, 1);
  assert.deepEqual(getDeviceRacingState(device), racing);
  assert.deepEqual(roundTrip(device), device);
});

test("the horses' records and a bought pick carry over", () => {
  const racing = racingWithHistory();
  const bought = buyRacingLocalTip(
    racing,
    { commandId: "pick-1", raceNo: 2, tipsterId: "excel" },
    { nowMs, createSeed: () => "b".repeat(64) },
  ).state;
  const device = withDeviceRacingState(migrateRacingLocalState(racing), bought);

  assert.equal(device.balance, bought.balance);
  assert.deepEqual(device.racing.records, racing.records);
  assert.equal(device.racing.nextRace?.seed, "b".repeat(64));
  assert.deepEqual(getDeviceRacingState(device), bought);
  assert.deepEqual(roundTrip(device), device);

  // A document from before records rebuilds them from the races it kept.
  const stored = JSON.parse(JSON.stringify(device)) as DeviceLocalState;
  const { records: _records, nextRace: _nextRace, ...before } = stored.racing;
  const rebuilt = parseDeviceLocalState({ ...stored, racing: before });

  assert.deepEqual(rebuilt?.racing.records, racing.records);
  assert.equal(rebuilt?.racing.nextRace, null);
});

test("racing changes write back without touching the tables", () => {
  const device = {
    ...migrateRacingLocalState(racingWithHistory()),
    blackjack: takeBlackjackLocalSeat(
      { balance: "0", table: createBlackjackLocalState() },
      { seatNo: 2 },
      { nowMs, createId: () => "id" },
    ).table,
  };
  const racing = { ...getDeviceRacingState(device), balance: "123" };
  const updated = withDeviceRacingState(device, racing);

  assert.equal(updated.balance, "123");
  assert.deepEqual(updated.blackjack, device.blackjack);
  assert.deepEqual(updated.baccarat, device.baccarat);
  assert.deepEqual(updated.underground, device.underground);
  assert.deepEqual(updated.bmx, device.bmx);
});

test("the daily reward pays once per Korea-time day across every game", () => {
  const device = createDeviceLocalState();
  const first = claimDeviceLocalDailyReward(device, nowMs);

  assert.equal(first.claimed, true);
  assert.equal(first.state.balance, "1000");
  assert.equal(first.reward.date, "2026-12-05");

  const second = claimDeviceLocalDailyReward(first.state, nowMs + 60_000);

  assert.equal(second.claimed, false);
  assert.equal(second.state, first.state);
  assert.equal(
    getDeviceLocalDailyReward(first.state, nowMs).claimedToday,
    true,
  );
  // Midnight in Korea is 15:00 UTC.
  assert.equal(
    getDeviceLocalDailyReward(
      first.state,
      Date.parse("2026-12-05T15:00:00.000Z"),
    ).claimedToday,
    false,
  );
});

test("every game spends from the same balance", () => {
  const device = { ...createDeviceLocalState(), balance: "3000" };
  const seated = takeBlackjackLocalSeat(
    { balance: device.balance, table: device.blackjack },
    { seatNo: 1 },
    { nowMs, createId: () => "id" },
  );
  const blackjackBet = placeBlackjackLocalBet(
    seated,
    { commandId: "bet-1", seatNo: 1, amount: "1000" },
    { nowMs, createId: () => "id" },
  );
  const afterBlackjack: DeviceLocalState = {
    ...device,
    balance: blackjackBet.balance,
    blackjack: blackjackBet.table,
  };
  const baccarat = playBaccaratLocalRound(
    { balance: afterBlackjack.balance, table: afterBlackjack.baccarat },
    { commandId: "round-1", bet: { betType: "TIE", amount: "2000" } },
    {
      nowMs,
      // Player 6 against banker 7: the tie bet loses.
      createShoe: () => [
        { rank: "6", suit: "spades" },
        { rank: "7", suit: "hearts" },
        { rank: "K", suit: "diamonds" },
        { rank: "Q", suit: "clubs" },
        ...Array.from({ length: 20 }, () => ({
          rank: "K" as const,
          suit: "clubs" as const,
        })),
      ],
    },
  );

  assert.equal(baccarat.balance, "0");
  assert.equal(blackjackBet.table.seats[0]?.bet?.amount, "1000");
});

test("a BK Underground night spends the shared points and reads back", () => {
  const device = { ...createDeviceLocalState(), balance: "3000" };
  const played = startUndergroundLocalFight(
    { balance: device.balance, underground: device.underground },
    {
      commandId: "night-1",
      fightNo: 1,
      slip: { amount: "1000", picks: [{ boutNo: 1, corner: "BLUE" }] },
    },
    { nowMs, createSeed: () => "b".repeat(32) },
  );
  const updated: DeviceLocalState = {
    ...device,
    balance: played.balance,
    underground: played.underground,
  };
  const won = played.response.fight.slip?.status === "WON";

  assert.equal(updated.balance, won ? "4000" : "2000");
  assert.equal(updated.underground.fights.length, 1);
  assert.deepEqual(updated.racing, device.racing);
  assert.deepEqual(roundTrip(updated), updated);
});

test("a BK BMX race spends the shared points and reads back", () => {
  const device = { ...createDeviceLocalState(), balance: "3000" };
  const raced = startBmxLocalRace(
    { balance: device.balance, bmx: device.bmx },
    { commandId: "bmx-1", raceNo: 1, pick: 2, amount: "1000" },
    { nowMs, createSeed: () => "c".repeat(32) },
  );
  const updated: DeviceLocalState = {
    ...device,
    balance: raced.balance,
    bmx: raced.bmx,
  };
  const bet = raced.response.race.bet;

  assert.equal(
    updated.balance,
    bet?.status === "WON" ? (2000 + Number(bet.payoutAmount)).toString() : "2000",
  );
  assert.equal(updated.bmx.races.length, 1);
  assert.equal(updated.bmx.nextRaceNo, 2);
  assert.deepEqual(updated.racing, device.racing);
  assert.deepEqual(updated.underground, device.underground);
  assert.deepEqual(roundTrip(updated), updated);
});

test("a damaged table or race history starts over; the points stay", () => {
  const device = migrateRacingLocalState(racingWithHistory());
  const stored = JSON.parse(JSON.stringify(device)) as Record<string, unknown>;

  const brokenTables = parseDeviceLocalState({
    ...stored,
    blackjack: { version: 1, phase: "DEALING" },
    baccarat: "nope",
  });

  assert.equal(brokenTables?.balance, device.balance);
  assert.deepEqual(brokenTables?.racing, device.racing);
  assert.deepEqual(brokenTables?.blackjack, createDeviceLocalState().blackjack);
  assert.deepEqual(brokenTables?.baccarat, createDeviceLocalState().baccarat);

  const brokenRacing = parseDeviceLocalState({ ...stored, racing: null });

  assert.equal(brokenRacing?.balance, device.balance);
  assert.equal(brokenRacing?.lastDailyRewardDate, "2026-12-04");
  assert.deepEqual(brokenRacing?.racing, newRacing);

  const brokenLeague = parseDeviceLocalState({ ...stored, underground: "nope" });

  assert.equal(brokenLeague?.balance, device.balance);
  assert.deepEqual(brokenLeague?.racing, device.racing);
  assert.deepEqual(brokenLeague?.underground, createUndergroundLocalState());

  const brokenBmx = parseDeviceLocalState({ ...stored, bmx: { version: 9 } });

  assert.equal(brokenBmx?.balance, device.balance);
  assert.deepEqual(brokenBmx?.underground, device.underground);
  assert.deepEqual(brokenBmx?.bmx, createBmxLocalState());
});

test("a document from before BK Underground gets a new league", () => {
  const stored = JSON.parse(
    JSON.stringify(migrateRacingLocalState(racingWithHistory())),
  ) as Record<string, unknown>;

  delete stored.underground;

  const device = parseDeviceLocalState(stored);

  assert.equal(device?.balance, stored.balance);
  assert.equal(device?.racing.races.length, 1);
  assert.deepEqual(device?.underground, createUndergroundLocalState());
});

test("a document from before BK BMX gets a new race history", () => {
  const stored = JSON.parse(
    JSON.stringify(migrateRacingLocalState(racingWithHistory())),
  ) as Record<string, unknown>;

  delete stored.bmx;

  const device = parseDeviceLocalState(stored);

  assert.equal(device?.balance, stored.balance);
  assert.equal(device?.racing.races.length, 1);
  assert.deepEqual(device?.underground, stored.underground);
  assert.deepEqual(device?.bmx, createBmxLocalState());
});

test("an unreadable wallet does not read back", () => {
  const stored = JSON.parse(
    JSON.stringify(createDeviceLocalState()),
  ) as Record<string, unknown>;

  assert.equal(parseDeviceLocalState(null), null);
  assert.equal(parseDeviceLocalState({ ...stored, version: 2 }), null);
  assert.equal(parseDeviceLocalState({ ...stored, balance: "-5" }), null);
  assert.equal(parseDeviceLocalState({ ...stored, balance: 100 }), null);
  assert.equal(
    parseDeviceLocalState({ ...stored, lastDailyRewardDate: "yesterday" }),
    null,
  );
});
