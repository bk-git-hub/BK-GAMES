import {
  createBaccaratLocalState,
  parseBaccaratLocalState,
  type BaccaratLocalState,
} from "./baccarat-local.js";
import {
  createBmxLocalState,
  getBmxLocalHeldWinnings,
  parseBmxLocalState,
  type BmxLocalState,
} from "./bmx-local.js";
import {
  createBlackjackLocalState,
  parseBlackjackLocalState,
  type BlackjackLocalState,
} from "./blackjack-local.js";
import type { RacingStableRecords } from "./racing-form.js";
import {
  RACING_LOCAL_STATE_VERSION,
  claimRacingLocalDailyReward,
  createRacingLocalState,
  getRacingLocalDailyReward,
  getRacingLocalHeldWinnings,
  parseRacingLocalState,
  type RacingLocalDailyReward,
  type RacingLocalNextRace,
  type RacingLocalRaceRecord,
  type RacingLocalState,
} from "./racing-local.js";
import {
  createSlalomLocalState,
  getSlalomLocalHeldWinnings,
  parseSlalomLocalState,
  type SlalomLocalState,
} from "./slalom-local.js";
import {
  createUndergroundLocalState,
  getUndergroundLocalHeldWinnings,
  parseUndergroundLocalState,
  type UndergroundLocalState,
} from "./underground-local.js";

// Everything BK Games keeps on one device, in one document: the points and
// daily reward every game shares, BK Derby's race history, horse records and
// bought picks, the blackjack and baccarat tables, the BK Underground league,
// and BK BMX's and BK Slalom's races. One document means one write per
// change, so a bet and the points it spends can never be saved apart.

export const DEVICE_LOCAL_STATE_VERSION = 1;

// Coupon codes and the points each adds. A code refills the points every
// time it is redeemed, with no limit: free points like every other point
// here, they convert to nothing. A code that works only once would need a
// server to remember it, since another device or browser never sees this
// document.
export const deviceLocalCoupons: Readonly<Record<string, string>> = {
  BK99: "10000",
};

export type DeviceLocalState = {
  version: typeof DEVICE_LOCAL_STATE_VERSION;
  // Points on this device, as a decimal string so JSON keeps it exact.
  balance: string;
  // Korea-time date (YYYY-MM-DD) of the last daily reward.
  lastDailyRewardDate: string | null;
  racing: {
    nextRaceNo: number;
    // Oldest first.
    races: RacingLocalRaceRecord[];
    // Every stable horse's record; see racing-form.
    records: RacingStableRecords;
    // The next race, once a tipster's pick for it has been bought.
    nextRace: RacingLocalNextRace | null;
  };
  blackjack: BlackjackLocalState;
  baccarat: BaccaratLocalState;
  underground: UndergroundLocalState;
  bmx: BmxLocalState;
  slalom: SlalomLocalState;
};

export type DeviceLocalDailyReward = RacingLocalDailyReward;

export type DeviceLocalCouponStatus = "REDEEMED" | "UNKNOWN_CODE";

// The games that can hold winnings. Each settles a bet when it starts but
// shows the result only later, on screen; blackjack and baccarat show every
// result as it is dealt, so they hold nothing.
export type DeviceLocalHeldGame = "racing" | "underground" | "bmx" | "slalom";

// Winnings already in the balance whose result no screen has shown yet. No
// balance on the device shows them and no bet may spend them until then;
// they are never lost or moved.
export type DeviceLocalHeldWinnings = {
  // Points, as a decimal string; "0" when nothing is held.
  amount: string;
  // When the first of those results is shown (epoch ms), and the amount
  // drops; null when nothing is held.
  until: number | null;
};

// Each game's held winnings, as its own module decides them: only it knows
// when its screen shows a result.
const heldWinningsByGame: Record<
  DeviceLocalHeldGame,
  (
    device: DeviceLocalState,
    nowMs: number,
  ) => { amount: string; until: number } | null
> = {
  racing: (device, nowMs) => getRacingLocalHeldWinnings(device.racing, nowMs),
  underground: (device, nowMs) =>
    getUndergroundLocalHeldWinnings(device.underground, nowMs),
  bmx: (device, nowMs) => getBmxLocalHeldWinnings(device.bmx, nowMs),
  slalom: (device, nowMs) => getSlalomLocalHeldWinnings(device.slalom, nowMs),
};

export function createDeviceLocalState(): DeviceLocalState {
  return migrateRacingLocalState(createRacingLocalState());
}

// BK Derby kept its own document before the card games came to the device;
// its points, reward date and races carry over unchanged.
export function migrateRacingLocalState(
  racing: RacingLocalState,
): DeviceLocalState {
  return {
    version: DEVICE_LOCAL_STATE_VERSION,
    balance: racing.balance,
    lastDailyRewardDate: racing.lastDailyRewardDate,
    racing: {
      nextRaceNo: racing.nextRaceNo,
      races: racing.races,
      records: racing.records,
      nextRace: racing.nextRace,
    },
    blackjack: createBlackjackLocalState(),
    baccarat: createBaccaratLocalState(),
    underground: createUndergroundLocalState(),
    bmx: createBmxLocalState(),
    slalom: createSlalomLocalState(),
  };
}

// BK Derby's engine works on its own state shape; these two convert.
export function getDeviceRacingState(
  device: DeviceLocalState,
): RacingLocalState {
  return {
    version: RACING_LOCAL_STATE_VERSION,
    balance: device.balance,
    lastDailyRewardDate: device.lastDailyRewardDate,
    nextRaceNo: device.racing.nextRaceNo,
    races: device.racing.races,
    records: device.racing.records,
    nextRace: device.racing.nextRace,
  };
}

export function withDeviceRacingState(
  device: DeviceLocalState,
  racing: RacingLocalState,
): DeviceLocalState {
  return {
    ...device,
    balance: racing.balance,
    lastDailyRewardDate: racing.lastDailyRewardDate,
    racing: {
      nextRaceNo: racing.nextRaceNo,
      races: racing.races,
      records: racing.records,
      nextRace: racing.nextRace,
    },
  };
}

export function getDeviceLocalDailyReward(
  device: DeviceLocalState,
  nowMs: number,
): DeviceLocalDailyReward {
  return getRacingLocalDailyReward(getDeviceRacingState(device), nowMs);
}

// Pays the reward once per Korea-time day; a second claim changes nothing.
export function claimDeviceLocalDailyReward(
  device: DeviceLocalState,
  nowMs: number,
): {
  state: DeviceLocalState;
  claimed: boolean;
  reward: DeviceLocalDailyReward;
} {
  const result = claimRacingLocalDailyReward(
    getDeviceRacingState(device),
    nowMs,
  );

  return {
    state: result.claimed ? withDeviceRacingState(device, result.state) : device,
    claimed: result.claimed,
    reward: result.reward,
  };
}

// A coupon code as typed, in the form the coupon table uses: full-width
// letters and digits made plain, spaces dropped, and upper case, so " bk 99"
// and "ＢＫ９９" both read as "BK99".
export function getCouponCode(input: string) {
  return input.normalize("NFKC").replace(/\s+/g, "").toUpperCase();
}

// Adds a coupon's points, every time it is redeemed; a code not in the
// table changes nothing.
export function redeemDeviceLocalCoupon(
  device: DeviceLocalState,
  input: string,
): {
  state: DeviceLocalState;
  status: DeviceLocalCouponStatus;
  // The points added; null for an unknown code.
  amount: string | null;
} {
  const code = getCouponCode(input);
  const amount = Object.hasOwn(deviceLocalCoupons, code)
    ? deviceLocalCoupons[code]
    : undefined;

  if (amount === undefined) {
    return { state: device, status: "UNKNOWN_CODE", amount: null };
  }

  return {
    state: {
      ...device,
      balance: (BigInt(device.balance) + BigInt(amount)).toString(),
    },
    status: "REDEEMED",
    amount,
  };
}

// Every game's held winnings at `nowMs`, or every game's but `except`'s: a
// game's screen leaves its own out, as it shows its own result in step with
// its playback.
export function getDeviceLocalHeldWinnings(
  device: DeviceLocalState,
  nowMs: number,
  options: { except?: DeviceLocalHeldGame } = {},
): DeviceLocalHeldWinnings {
  let amount = BigInt(0);
  let until: number | null = null;

  for (const [game, getHeld] of Object.entries(heldWinningsByGame)) {
    const held = game === options.except ? null : getHeld(device, nowMs);

    if (held) {
      amount += BigInt(held.amount);
      until = until === null ? held.until : Math.min(until, held.until);
    }
  }

  return { amount: amount.toString(), until };
}

// The balance to show at `nowMs`: the points less every game's held
// winnings. Never below 0, though held winnings are paid into the balance
// before they are held: blackjack and baccarat spend without asking what
// other games hold.
export function getDeviceLocalShownBalance(
  device: DeviceLocalState,
  nowMs: number,
): string {
  const shown =
    BigInt(device.balance) -
    BigInt(getDeviceLocalHeldWinnings(device, nowMs).amount);

  return (shown > BigInt(0) ? shown : BigInt(0)).toString();
}

// Reads a stored document back. Returns null only when the wallet itself is
// unreadable; a damaged race history, table or league starts over on its
// own, so the points survive it. A document from before BK Underground gets
// a new league, and one from before BK BMX or BK Slalom a new race history
// for that game. The redeemedCoupons list from when coupons paid once per
// device is left behind.
export function parseDeviceLocalState(value: unknown): DeviceLocalState | null {
  if (!isRecord(value) || value.version !== DEVICE_LOCAL_STATE_VERSION) {
    return null;
  }

  const wallet = {
    balance: value.balance,
    lastDailyRewardDate: value.lastDailyRewardDate,
  };
  const racing = isRecord(value.racing) ? value.racing : {};
  const racingState =
    parseRacingLocalState({
      version: RACING_LOCAL_STATE_VERSION,
      ...wallet,
      nextRaceNo: racing.nextRaceNo,
      races: racing.races,
      records: racing.records,
      nextRace: racing.nextRace,
    }) ?? parseRacingLocalState({ ...createRacingLocalState(), ...wallet });

  if (!racingState) {
    return null;
  }

  return {
    ...migrateRacingLocalState(racingState),
    blackjack:
      parseBlackjackLocalState(value.blackjack) ?? createBlackjackLocalState(),
    baccarat:
      parseBaccaratLocalState(value.baccarat) ?? createBaccaratLocalState(),
    underground:
      parseUndergroundLocalState(value.underground) ??
      createUndergroundLocalState(),
    bmx: parseBmxLocalState(value.bmx) ?? createBmxLocalState(),
    slalom: parseSlalomLocalState(value.slalom) ?? createSlalomLocalState(),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
