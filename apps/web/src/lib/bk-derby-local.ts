import {
  getDeviceLocalHeldWinnings,
  getDeviceRacingState,
  withDeviceRacingState,
} from "@bk-games/shared/src/device-local";
import {
  buyRacingLocalTip,
  getRacingLocalStateResponse,
  listRacingLocalBets,
  listRacingLocalRaces,
  startRacingLocalRace,
  type RacingLocalBetHistorySnapshot,
  type RacingLocalBuyTipRequest,
  type RacingLocalBuyTipResponse,
  type RacingLocalCountdown,
  type RacingLocalStartRequest,
  type RacingLocalStartResponse,
  type RacingLocalStateResponse,
} from "@bk-games/shared/src/racing-local";
import type { RacingSoloRacesResponse } from "@bk-games/shared/src/racing-solo";

import {
  claimDeviceDailyReward,
  createRandomHex,
  getDeviceBalance,
  getDeviceDailyReward,
  readDeviceState,
  subscribeToDeviceChanges,
  updateDeviceState,
  type DeviceDailyReward,
} from "@/lib/device-store";

// BK Derby's points and races on this device. The points and the daily reward
// are the device's, shared with blackjack and baccarat; see device-store.
// Browser-only: call these from event handlers and effects, never during a
// server render.

export type LocalDerbyDailyReward = DeviceDailyReward;

export function loadLocalDerbyState(): RacingLocalStateResponse {
  return getRacingLocalStateResponse(readRacingState(), Date.now());
}

export function getLocalDerbyDailyReward(): LocalDerbyDailyReward {
  return getDeviceDailyReward();
}

export function getLocalDerbyBalance() {
  return getDeviceBalance();
}

export async function claimLocalDerbyDailyReward() {
  return claimDeviceDailyReward();
}

// Throws a RacingLocalError carrying the HTTP API's error code, or
// RACE_CARD_CHANGED, when the slip is refused. The countdown is the standard
// ten seconds unless the player picked the quick one. The slip may not spend
// winnings any game has yet to show on screen.
export async function startLocalDerbyRace(
  request: RacingLocalStartRequest,
  options: { countdown?: RacingLocalCountdown } = {},
): Promise<RacingLocalStartResponse> {
  return updateDeviceState((device) => {
    const racing = getDeviceRacingState(device);
    const nowMs = Date.now();
    const result = startRacingLocalRace(racing, request, {
      nowMs,
      createSeed: () => createRandomHex(32),
      createRaceId: () => `local-${createRandomHex(16)}`,
      countdown: options.countdown,
      held: getDeviceLocalHeldWinnings(device, nowMs).amount,
    });

    return {
      state:
        result.state === racing
          ? device
          : withDeviceRacingState(device, result.state),
      result: result.response,
    };
  });
}

// Buys a tipster's pick for the next race; buying it again charges nothing.
// Throws a RacingLocalError carrying the HTTP API's error code, or
// RACE_CARD_CHANGED, when the purchase is refused. The pick may not spend
// winnings any game has yet to show on screen, the race still running here
// included.
export async function buyLocalDerbyTip(
  request: RacingLocalBuyTipRequest,
): Promise<RacingLocalBuyTipResponse> {
  return updateDeviceState((device) => {
    const racing = getDeviceRacingState(device);
    const nowMs = Date.now();
    const result = buyRacingLocalTip(racing, request, {
      nowMs,
      createSeed: () => createRandomHex(32),
      held: getDeviceLocalHeldWinnings(device, nowMs).amount,
    });

    return {
      state:
        result.state === racing
          ? device
          : withDeviceRacingState(device, result.state),
      result: result.response,
    };
  });
}

export function listLocalDerbyRaces(limit: number): RacingSoloRacesResponse {
  return { races: listRacingLocalRaces(readRacingState(), Date.now(), limit) };
}

export function listLocalDerbyBets(limit: number): {
  bets: RacingLocalBetHistorySnapshot[];
} {
  return { bets: listRacingLocalBets(readRacingState(), limit) };
}

// Calls `onChange` when another tab changes the stored points or races.
export function subscribeToLocalDerbyChanges(onChange: () => void) {
  return subscribeToDeviceChanges(onChange);
}

function readRacingState() {
  return getDeviceRacingState(readDeviceState());
}
