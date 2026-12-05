import {
  getBaccaratLocalTableState,
  playBaccaratLocalRound,
  type BaccaratLocalStep,
} from "@bk-games/shared/src/baccarat-local";
import type {
  BaccaratBetType,
  BaccaratTableState,
} from "@bk-games/shared/src/socket-events";

import {
  randomUnit,
  readDeviceState,
  updateDeviceState,
} from "@/lib/device-store";

// Baccarat on this device. The table and the points it plays with live in the
// device document (see device-store), so a round saves the shoe, the history
// and the wallet together. Placing a bet plays the whole round, from the deal
// through the reveals to the payout, and returns the steps for the screen to
// replay at the server's pace. Browser-only. A refused bet throws a
// BaccaratLocalError carrying the socket contract's error code.

export type LocalBaccaratTable = {
  balance: string;
  tableState: BaccaratTableState;
};

export type LocalBaccaratRoundResult = {
  balance: string;
  // Empty when the command was a retry of one already applied.
  steps: BaccaratLocalStep[];
};

export function loadLocalBaccaratTable(): LocalBaccaratTable {
  const device = readDeviceState();

  return {
    balance: device.balance,
    tableState: getBaccaratLocalTableState(device.baccarat),
  };
}

// Plays one round. With no bet, the round is dealt for the roadmap only.
export function playLocalBaccaratRound(input: {
  commandId: string;
  bet: { betType: BaccaratBetType; amount: string } | null;
}): Promise<LocalBaccaratRoundResult> {
  return updateDeviceState((device) => {
    const result = playBaccaratLocalRound(
      { balance: device.balance, table: device.baccarat },
      input,
      { nowMs: Date.now(), random: randomUnit },
    );
    const changed =
      result.table !== device.baccarat || result.balance !== device.balance;

    return {
      state: changed
        ? { ...device, balance: result.balance, baccarat: result.table }
        : device,
      result: { balance: result.balance, steps: result.steps },
    };
  });
}
