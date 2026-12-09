import { getDeviceLocalHeldWinnings } from "@bk-games/shared/src/device-local";
import {
  getBmxLocalView,
  revealBmxLocalRace,
  startBmxLocalRace,
  type BmxLocalStartRequest,
  type BmxLocalStartResponse,
  type BmxLocalView,
} from "@bk-games/shared/src/bmx-local";

import {
  createRandomHex,
  readDeviceState,
  updateDeviceState,
} from "@/lib/device-store";

// BK BMX on this device. The races live in the device document beside the
// points every game shares (see device-store), so a bet saves together with
// the points it spends. Browser-only: call these from event handlers and
// effects, never during a server render. A refused bet throws a
// BmxLocalError.

export function loadLocalBmx(): BmxLocalView {
  const device = readDeviceState();

  return getBmxLocalView(
    { balance: device.balance, bmx: device.bmx },
    Date.now(),
  );
}

// Places the bet (or none, to watch) and runs the whole race at once; the
// screen plays it back from the returned record. The bet may not spend
// winnings any game has yet to show on screen.
export function startLocalBmxRace(
  request: BmxLocalStartRequest,
): Promise<BmxLocalStartResponse> {
  return updateDeviceState((device) => {
    const nowMs = Date.now();
    const result = startBmxLocalRace(
      { balance: device.balance, bmx: device.bmx },
      request,
      {
        nowMs,
        createSeed: () => createRandomHex(32),
        held: getDeviceLocalHeldWinnings(device, nowMs).amount,
      },
    );
    const changed =
      result.bmx !== device.bmx || result.balance !== device.balance;

    return {
      state: changed
        ? { ...device, balance: result.balance, bmx: result.bmx }
        : device,
      result: result.response,
    };
  });
}

// Shows the result of the race on screen now.
export function revealLocalBmxRace(raceNo: number) {
  return updateDeviceState((device) => {
    const bmx = revealBmxLocalRace(device.bmx, raceNo, Date.now());

    return {
      state: bmx === device.bmx ? device : { ...device, bmx },
      result: undefined,
    };
  });
}
