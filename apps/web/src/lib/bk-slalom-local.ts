import { getDeviceLocalHeldWinnings } from "@bk-games/shared/src/device-local";
import {
  getSlalomLocalReplay,
  getSlalomLocalView,
  revealSlalomLocalRace,
  startSlalomLocalRace,
  type SlalomLocalReplay,
  type SlalomLocalStartRequest,
  type SlalomLocalStartResponse,
  type SlalomLocalView,
} from "@bk-games/shared/src/slalom-local";

import {
  createRandomHex,
  readDeviceState,
  updateDeviceState,
} from "@/lib/device-store";

// BK Slalom on this device. The races live in the device document beside the
// points every game shares (see device-store), so a bet saves together with
// the points it spends. Browser-only: call these from event handlers and
// effects, never during a server render. A refused bet throws a
// SlalomLocalError.

export function loadLocalSlalom(): SlalomLocalView {
  const device = readDeviceState();

  return getSlalomLocalView(
    { balance: device.balance, slalom: device.slalom },
    Date.now(),
  );
}

// The full race of stored race `raceNo`, frames and playback plan included,
// for the screen to play back. The view holds the result of the race on
// screen back, so its replay is read from the stored record here. Null when
// the race is not stored or would not replay the same.
export function loadLocalSlalomReplay(
  raceNo: number,
): SlalomLocalReplay | null {
  return getSlalomLocalReplay(readDeviceState().slalom, raceNo);
}

// Places the bet (or none, to watch) and runs the whole race at once; the
// screen plays it back from the stored record. The bet may not spend
// winnings any game has yet to show on screen.
export function startLocalSlalomRace(
  request: SlalomLocalStartRequest,
): Promise<SlalomLocalStartResponse> {
  return updateDeviceState((device) => {
    const nowMs = Date.now();
    const result = startSlalomLocalRace(
      { balance: device.balance, slalom: device.slalom },
      request,
      {
        nowMs,
        createSeed: () => createRandomHex(32),
        held: getDeviceLocalHeldWinnings(device, nowMs).amount,
      },
    );
    const changed =
      result.slalom !== device.slalom || result.balance !== device.balance;

    return {
      state: changed
        ? { ...device, balance: result.balance, slalom: result.slalom }
        : device,
      result: result.response,
    };
  });
}

// Shows the result of the race on screen now.
export function revealLocalSlalomRace(raceNo: number) {
  return updateDeviceState((device) => {
    const slalom = revealSlalomLocalRace(device.slalom, raceNo, Date.now());

    return {
      state: slalom === device.slalom ? device : { ...device, slalom },
      result: undefined,
    };
  });
}
