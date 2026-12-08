import { getDeviceLocalHeldWinnings } from "@bk-games/shared/src/device-local";
import {
  closeUndergroundLocalFight,
  getUndergroundLocalView,
  listUndergroundLocalNights,
  revealUndergroundLocalFight,
  startUndergroundLocalFight,
  type UndergroundLocalFightRecord,
  type UndergroundLocalStartRequest,
  type UndergroundLocalStartResponse,
  type UndergroundLocalState,
  type UndergroundLocalView,
} from "@bk-games/shared/src/underground-local";

import {
  createRandomHex,
  readDeviceState,
  updateDeviceState,
} from "@/lib/device-store";

// BK Underground on this device. The league, the fight nights and the slips
// live in the device document beside the points every game shares (see
// device-store), so a slip saves together with the points it spends.
// Browser-only: call these from event handlers and effects, never during a
// server render. A refused slip throws an UndergroundLocalError.

export type LocalUnderground = {
  view: UndergroundLocalView;
  // Played nights whose results have come down, newest first.
  nights: UndergroundLocalFightRecord[];
};

export function loadLocalUnderground(): LocalUnderground {
  const device = readDeviceState();
  const nowMs = Date.now();

  return {
    view: getUndergroundLocalView(
      { balance: device.balance, underground: device.underground },
      nowMs,
    ),
    nights: listUndergroundLocalNights(device.underground, nowMs),
  };
}

// Places the slip (or none, to watch) and plays the whole night at once; the
// screen replays it from the returned record. The slip may not spend
// winnings any game has yet to show on screen.
export function startLocalUndergroundNight(
  request: UndergroundLocalStartRequest,
): Promise<UndergroundLocalStartResponse> {
  return updateDeviceState((device) => {
    const nowMs = Date.now();
    const result = startUndergroundLocalFight(
      { balance: device.balance, underground: device.underground },
      request,
      {
        nowMs,
        createSeed: () => createRandomHex(32),
        held: getDeviceLocalHeldWinnings(device, nowMs).amount,
      },
    );
    const changed =
      result.underground !== device.underground ||
      result.balance !== device.balance;

    return {
      state: changed
        ? {
            ...device,
            balance: result.balance,
            underground: result.underground,
          }
        : device,
      result: result.response,
    };
  });
}

// Shows the results of the night on screen now.
export function revealLocalUndergroundNight(fightNo: number) {
  return updateUnderground((underground, nowMs) =>
    revealUndergroundLocalFight(underground, fightNo, nowMs),
  );
}

// Takes the results down, so the next night opens.
export function closeLocalUndergroundNight(fightNo: number) {
  return updateUnderground((underground, nowMs) =>
    closeUndergroundLocalFight(underground, fightNo, nowMs),
  );
}

function updateUnderground(
  update: (
    underground: UndergroundLocalState,
    nowMs: number,
  ) => UndergroundLocalState,
) {
  return updateDeviceState((device) => {
    const underground = update(device.underground, Date.now());

    return {
      state:
        underground === device.underground
          ? device
          : { ...device, underground },
      result: undefined,
    };
  });
}
