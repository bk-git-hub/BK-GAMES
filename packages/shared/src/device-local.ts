import {
  createBaccaratLocalState,
  parseBaccaratLocalState,
  type BaccaratLocalState,
} from "./baccarat-local.js";
import {
  createBmxLocalState,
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
  parseRacingLocalState,
  type RacingLocalDailyReward,
  type RacingLocalNextRace,
  type RacingLocalRaceRecord,
  type RacingLocalState,
} from "./racing-local.js";
import {
  createUndergroundLocalState,
  parseUndergroundLocalState,
  type UndergroundLocalState,
} from "./underground-local.js";

// Everything BK Games keeps on one device, in one document: the points and
// daily reward every game shares, BK Derby's race history, horse records and
// bought picks, the blackjack and baccarat tables, the BK Underground league,
// and BK BMX's races. One document means one write per change, so a bet and
// the points it spends can never be saved apart.

export const DEVICE_LOCAL_STATE_VERSION = 1;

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
};

export type DeviceLocalDailyReward = RacingLocalDailyReward;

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

// Reads a stored document back. Returns null only when the wallet itself is
// unreadable; a damaged race history, table or league starts over on its own,
// so the points survive it. A document from before BK Underground gets a new
// league, and one from before BK BMX a new race history.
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
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
