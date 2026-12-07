import {
  getDeviceRacingState,
  withDeviceRacingState,
} from "@bk-games/shared/src/device-local";
import {
  getRacingLocalStateResponse,
  listRacingLocalBets,
  listRacingLocalRaces,
  startRacingLocalRace,
  type RacingLocalCountdown,
} from "@bk-games/shared/src/racing-local";
import type {
  RacingSoloBetsResponse,
  RacingSoloRacesResponse,
  RacingSoloStartRequest,
  RacingSoloStartResponse,
  RacingSoloStateResponse,
} from "@bk-games/shared/src/racing-solo";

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

export function loadLocalDerbyState(): RacingSoloStateResponse {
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

// Throws a RacingLocalError carrying the HTTP API's error code when the slip
// is refused. The countdown is the standard ten seconds unless the player
// picked the quick one.
export async function startLocalDerbyRace(
  request: RacingSoloStartRequest,
  options: { countdown?: RacingLocalCountdown } = {},
): Promise<RacingSoloStartResponse> {
  return updateDeviceState((device) => {
    const racing = getDeviceRacingState(device);
    const result = startRacingLocalRace(racing, request, {
      nowMs: Date.now(),
      createSeed: () => createRandomHex(32),
      createRaceId: () => `local-${createRandomHex(16)}`,
      countdown: options.countdown,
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

export function listLocalDerbyBets(limit: number): RacingSoloBetsResponse {
  return { bets: listRacingLocalBets(readRacingState(), limit) };
}

// Calls `onChange` when another tab changes the stored points or races.
export function subscribeToLocalDerbyChanges(onChange: () => void) {
  return subscribeToDeviceChanges(onChange);
}

function readRacingState() {
  return getDeviceRacingState(readDeviceState());
}
