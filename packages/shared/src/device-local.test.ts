import assert from "node:assert/strict";
import { test } from "node:test";

import {
  createSlalomSeedFromKey,
  runBmxRace,
  runSlalomRace,
  type SlalomSide,
} from "@bk-games/game-engine";

import { playBaccaratLocalRound } from "./baccarat-local.js";
import {
  createBmxLocalState,
  getBmxLocalHeldWinnings,
  startBmxLocalRace,
} from "./bmx-local.js";
import {
  createBlackjackLocalState,
  placeBlackjackLocalBet,
  takeBlackjackLocalSeat,
} from "./blackjack-local.js";
import {
  claimDeviceLocalDailyReward,
  createDeviceLocalState,
  deviceLocalCoupons,
  getCouponCode,
  getDeviceLocalDailyReward,
  getDeviceLocalHeldWinnings,
  getDeviceLocalShownBalance,
  getDeviceRacingState,
  migrateRacingLocalState,
  parseDeviceLocalState,
  redeemDeviceLocalCoupon,
  withDeviceRacingState,
  type DeviceLocalState,
} from "./device-local.js";
import { getRacingPreseasonRecords } from "./racing-form.js";
import {
  RacingLocalError,
  buyRacingLocalTip,
  createRacingLocalState,
  getRacingLocalHeldWinnings,
  startRacingLocalRace,
  type RacingLocalState,
} from "./racing-local.js";
import {
  createSlalomLocalState,
  getSlalomLocalHeldWinnings,
  revealSlalomLocalRace,
  startSlalomLocalRace,
} from "./slalom-local.js";
import {
  createUndergroundLocalState,
  getUndergroundLocalHeldWinnings,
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

// A win ticket on every horse of a race: exactly one of them wins.
function everyHorse(amount: string) {
  return [1, 2, 3, 4, 5, 6].map((number) => ({
    betType: "WIN" as const,
    entryNumbers: [number],
    amount,
  }));
}

// The winner of the open night's main bout for a seed, found by watching it.
function mainBoutWinner(device: DeviceLocalState, seed: string) {
  const watched = startUndergroundLocalFight(
    { balance: device.balance, underground: device.underground },
    { commandId: "probe", fightNo: 1, slip: null },
    { nowMs, createSeed: () => seed },
  );
  const winner = watched.response.fight.bouts[0]?.result.winner;

  assert.ok(winner);

  return winner;
}

// A seed whose BK BMX race the rider wins.
function bmxSeedWonBy(riderId: number) {
  for (let index = 0; index < 500; index += 1) {
    const seed = `device-${riderId}-${index}`;

    if (runBmxRace(seed).results[0]?.id === riderId) {
      return seed;
    }
  }

  throw new Error(`No test seed is won by rider ${riderId}.`);
}

// A seed whose BK Slalom race the side wins.
function slalomSeedWonBy(side: SlalomSide) {
  for (let index = 0; index < 500; index += 1) {
    const seed = createSlalomSeedFromKey(`device-${side}-${index}`);

    if (runSlalomRace(seed).winner === side) {
      return seed;
    }
  }

  throw new Error(`No test seed is won by ${side}.`);
}

type Hold = { amount: string; until: number };

function totalOf(holds: Hold[]) {
  return holds
    .reduce((total, hold) => total + BigInt(hold.amount), 0n)
    .toString();
}

function firstUntil(holds: Hold[]) {
  return holds.length > 0 ? Math.min(...holds.map((hold) => hold.until)) : null;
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
  assert.deepEqual(device.slalom, createSlalomLocalState());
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
  assert.deepEqual(updated.slalom, device.slalom);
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

test("the BK99 coupon adds 10,000 points every time it is redeemed", () => {
  assert.equal(deviceLocalCoupons.BK99, "10000");

  const device = { ...createDeviceLocalState(), balance: "250" };
  const first = redeemDeviceLocalCoupon(device, "BK99");

  assert.equal(first.status, "REDEEMED");
  assert.equal(first.amount, "10000");
  assert.equal(first.state.balance, "10250");
  assert.deepEqual(first.state.racing, device.racing);
  assert.deepEqual(first.state.bmx, device.bmx);
  assert.deepEqual(first.state.slalom, device.slalom);
  assert.deepEqual(roundTrip(first.state), first.state);

  // However it is typed, the code pays again each time: an unlimited refill.
  let state = first.state;

  for (const input of ["BK99", " bk99 ", "Bk 99", "ＢＫ９９"]) {
    const again = redeemDeviceLocalCoupon(state, input);

    assert.equal(again.status, "REDEEMED", input);
    assert.equal(again.amount, "10000");
    state = again.state;
  }

  assert.equal(state.balance, "50250");

  // The daily reward, which every game's points pass through, adds to it.
  const rewarded = claimDeviceLocalDailyReward(state, nowMs).state;

  assert.equal(rewarded.balance, "51250");
  assert.equal(
    redeemDeviceLocalCoupon(rewarded, "bk99").state.balance,
    "61250",
  );
});

test("a code reads the same in any case, width, or spacing", () => {
  for (const input of [" bk99", "bK99\n", "ＢＫ９９", "\tB K 9 9 "]) {
    assert.equal(getCouponCode(input), "BK99", input);

    const result = redeemDeviceLocalCoupon(createDeviceLocalState(), input);

    assert.equal(result.status, "REDEEMED", input);
    assert.equal(result.state.balance, "10000");
  }
});

test("an unknown code adds nothing", () => {
  const device = { ...createDeviceLocalState(), balance: "500" };

  for (const input of [
    "",
    "   ",
    "BK98",
    "BK999",
    "BK-99",
    "ㅠㅏ99",
    "constructor",
    "__proto__",
    "toString",
  ]) {
    const result = redeemDeviceLocalCoupon(device, input);

    assert.equal(result.status, "UNKNOWN_CODE", input);
    assert.equal(result.amount, null);
    assert.equal(result.state, device);
  }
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
  assert.deepEqual(updated.slalom, device.slalom);
  assert.deepEqual(roundTrip(updated), updated);
});

test("a BK Slalom race spends the shared points and reads back", () => {
  const device = { ...createDeviceLocalState(), balance: "3000" };
  const raced = startSlalomLocalRace(
    { balance: device.balance, slalom: device.slalom },
    { commandId: "slalom-1", raceNo: 1, pick: "BLUE", amount: "1000" },
    { nowMs, createSeed: () => "c".repeat(64) },
  );
  const updated: DeviceLocalState = {
    ...device,
    balance: raced.balance,
    slalom: raced.slalom,
  };
  const bet = updated.slalom.races[0].bet;

  assert.equal(
    updated.balance,
    bet?.won ? (2000 + Number(bet.payout)).toString() : "2000",
  );
  assert.equal(updated.slalom.races.length, 1);
  assert.equal(updated.slalom.nextRaceNo, 2);
  assert.deepEqual(updated.racing, device.racing);
  assert.deepEqual(updated.underground, device.underground);
  assert.deepEqual(updated.bmx, device.bmx);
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

  const brokenSlalom = parseDeviceLocalState({ ...stored, slalom: [] });

  assert.equal(brokenSlalom?.balance, device.balance);
  assert.deepEqual(brokenSlalom?.racing, device.racing);
  assert.deepEqual(brokenSlalom?.bmx, device.bmx);
  assert.deepEqual(brokenSlalom?.slalom, createSlalomLocalState());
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

test("a document from before BK Slalom gets a new race history", () => {
  const device = { ...createDeviceLocalState(), balance: "3000" };
  const raced = startBmxLocalRace(
    { balance: device.balance, bmx: device.bmx },
    { commandId: "bmx-1", raceNo: 1, pick: null, amount: null },
    { nowMs, createSeed: () => "c".repeat(32) },
  );
  const stored = JSON.parse(
    JSON.stringify({ ...device, bmx: raced.bmx }),
  ) as Record<string, unknown>;

  delete stored.slalom;

  const parsed = parseDeviceLocalState(stored);

  assert.equal(parsed?.balance, "3000");
  assert.deepEqual(parsed?.bmx, raced.bmx);
  assert.deepEqual(parsed?.slalom, createSlalomLocalState());
});

test("a document from when coupons paid once reads back, and BK99 pays", () => {
  const stored = JSON.parse(
    JSON.stringify(migrateRacingLocalState(racingWithHistory())),
  ) as Record<string, unknown>;

  // The list that version kept of the coupons already redeemed.
  stored.redeemedCoupons = ["BK99"];

  const device = parseDeviceLocalState(stored);

  assert.ok(device);
  assert.equal(device.balance, stored.balance);
  assert.equal(device.racing.races.length, 1);
  assert.equal("redeemedCoupons" in device, false);

  const redeemed = redeemDeviceLocalCoupon(device, "BK99");

  assert.equal(redeemed.status, "REDEEMED");
  assert.equal(
    redeemed.state.balance,
    (BigInt(device.balance) + 10_000n).toString(),
  );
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

test("a new device holds nothing and shows its whole balance", () => {
  const device = { ...createDeviceLocalState(), balance: "2500" };

  assert.deepEqual(getDeviceLocalHeldWinnings(device, nowMs), {
    amount: "0",
    until: null,
  });
  assert.equal(getDeviceLocalShownBalance(device, nowMs), "2500");
});

test("every game's winnings are held until its screen shows them", () => {
  // A win in each game, all started now, staking 3,600 of 20,000 points.
  let device: DeviceLocalState = {
    ...createDeviceLocalState(),
    balance: "20000",
  };
  const derby = startRacingLocalRace(
    getDeviceRacingState(device),
    { commandId: "derby-1", raceNo: 1, tickets: everyHorse("100") },
    {
      nowMs,
      createSeed: () => "a".repeat(64),
      createRaceId: () => "race-1",
    },
  );

  device = withDeviceRacingState(device, derby.state);

  const night = startUndergroundLocalFight(
    { balance: device.balance, underground: device.underground },
    {
      commandId: "night-1",
      fightNo: 1,
      slip: {
        amount: "1000",
        picks: [{ boutNo: 1, corner: mainBoutWinner(device, "held-night") }],
      },
    },
    { nowMs, createSeed: () => "held-night" },
  );

  device = {
    ...device,
    balance: night.balance,
    underground: night.underground,
  };

  const bmx = startBmxLocalRace(
    { balance: device.balance, bmx: device.bmx },
    { commandId: "bmx-1", raceNo: 1, pick: 3, amount: "1000" },
    { nowMs, createSeed: () => bmxSeedWonBy(3) },
  );

  device = { ...device, balance: bmx.balance, bmx: bmx.bmx };

  const slalom = startSlalomLocalRace(
    { balance: device.balance, slalom: device.slalom },
    { commandId: "slalom-1", raceNo: 1, pick: "RED", amount: "1000" },
    { nowMs, createSeed: () => slalomSeedWonBy("RED") },
  );

  device = { ...device, balance: slalom.balance, slalom: slalom.slalom };

  const racingHold = getRacingLocalHeldWinnings(device.racing, nowMs);
  const undergroundHold = getUndergroundLocalHeldWinnings(
    device.underground,
    nowMs,
  );
  const bmxHold = getBmxLocalHeldWinnings(device.bmx, nowMs);
  const slalomHold = getSlalomLocalHeldWinnings(device.slalom, nowMs);

  assert.ok(racingHold && undergroundHold && bmxHold && slalomHold);

  const holds = [racingHold, undergroundHold, bmxHold, slalomHold];

  assert.deepEqual(getDeviceLocalHeldWinnings(device, nowMs), {
    amount: totalOf(holds),
    until: firstUntil(holds),
  });
  assert.equal(BigInt(device.balance), 16_400n + BigInt(totalOf(holds)));
  assert.equal(getDeviceLocalShownBalance(device, nowMs), "16400");

  // A game's own screen leaves its own winnings out.
  const others = (hold: Hold) => holds.filter((other) => other !== hold);

  for (const [game, hold] of [
    ["racing", racingHold],
    ["underground", undergroundHold],
    ["bmx", bmxHold],
    ["slalom", slalomHold],
  ] as const) {
    assert.deepEqual(
      getDeviceLocalHeldWinnings(device, nowMs, { except: game }),
      { amount: totalOf(others(hold)), until: firstUntil(others(hold)) },
      game,
    );
  }

  // Each hold ends when its own result is shown, the earliest first.
  for (const hold of holds) {
    const left = holds.filter((other) => other.until > hold.until);

    assert.deepEqual(getDeviceLocalHeldWinnings(device, hold.until), {
      amount: totalOf(left),
      until: firstUntil(left),
    });
  }

  const lastUntil = Math.max(...holds.map((hold) => hold.until));

  assert.deepEqual(getDeviceLocalHeldWinnings(device, lastUntil), {
    amount: "0",
    until: null,
  });
  assert.equal(getDeviceLocalShownBalance(device, lastUntil), device.balance);

  // Skipping ahead in one game shows its result; only its hold ends.
  const skippedAt = nowMs + 1_000;
  const skipped = {
    ...device,
    slalom: revealSlalomLocalRace(device.slalom, 1, skippedAt),
  };

  assert.ok(skippedAt < (firstUntil(holds) ?? 0));
  assert.deepEqual(getDeviceLocalHeldWinnings(skipped, skippedAt), {
    amount: totalOf(others(slalomHold)),
    until: firstUntil(others(slalomHold)),
  });
});

test("the balance shown never goes below 0", () => {
  // Blackjack and baccarat spend without asking what other games hold.
  const raced = startSlalomLocalRace(
    { balance: "1000", slalom: createSlalomLocalState() },
    { commandId: "slalom-1", raceNo: 1, pick: "BLUE", amount: "1000" },
    { nowMs, createSeed: () => slalomSeedWonBy("BLUE") },
  );
  const device: DeviceLocalState = {
    ...createDeviceLocalState(),
    balance: "100",
    slalom: raced.slalom,
  };

  assert.equal(getDeviceLocalHeldWinnings(device, nowMs).amount, "1970");
  assert.equal(getDeviceLocalShownBalance(device, nowMs), "0");
});

test("a pick may not spend the winnings of the race still running", () => {
  const start = { ...createDeviceLocalState(), balance: "6000" };
  const raced = startRacingLocalRace(
    getDeviceRacingState(start),
    { commandId: "derby-1", raceNo: 1, tickets: everyHorse("1000") },
    {
      nowMs,
      createSeed: () => "a".repeat(64),
      createRaceId: () => "race-1",
    },
  );
  const device = withDeviceRacingState(start, raced.state);
  const finishedAtMs = Date.parse(raced.response.race.finishedAt ?? "");
  // The 200-point pick for the next race, bought as the wallet buys it.
  const buyAt = (atMs: number) =>
    buyRacingLocalTip(
      getDeviceRacingState(device),
      { commandId: "pick-1", raceNo: 2, tipsterId: "dream" },
      {
        nowMs: atMs,
        createSeed: () => "b".repeat(64),
        held: getDeviceLocalHeldWinnings(device, atMs).amount,
      },
    );

  assert.ok(BigInt(device.balance) >= 1_000n);
  assert.equal(getDeviceLocalShownBalance(device, nowMs), "0");
  assert.throws(
    () => buyAt(nowMs),
    (error: unknown) =>
      error instanceof RacingLocalError &&
      error.code === "INSUFFICIENT_BALANCE",
  );
  assert.equal(
    getDeviceLocalShownBalance(device, finishedAtMs),
    device.balance,
  );
  assert.equal(
    buyAt(finishedAtMs).state.balance,
    (BigInt(device.balance) - 200n).toString(),
  );
});
