import {
  actBlackjackLocal,
  getBlackjackLocalTableState,
  leaveBlackjackLocalSeat,
  placeBlackjackLocalBet,
  startBlackjackLocalRound,
  takeBlackjackLocalSeat,
  type BlackjackLocalContext,
  type BlackjackLocalOptions,
  type BlackjackLocalResult,
  type BlackjackLocalStep,
} from "@bk-games/shared/src/blackjack-local";
import type {
  BlackjackPlayerAction,
  BlackjackTableState,
} from "@bk-games/shared/src/socket-events";

import {
  createRandomId,
  randomUnit,
  readDeviceState,
  updateDeviceState,
} from "@/lib/device-store";

// Blackjack on this device. The table and the points it plays with live in
// the device document (see device-store), so every command saves the table and
// the wallet together. A command plays the round as far as it goes without the
// player, the dealer included, and returns the steps for the screen to replay
// at the server's pace. Browser-only. A refused command throws a
// BlackjackLocalError carrying the socket contract's error code.

export type LocalBlackjackTable = {
  balance: string;
  tableState: BlackjackTableState;
};

export type LocalBlackjackCommandResult = {
  balance: string;
  // Empty when the command was a retry of one already applied.
  steps: BlackjackLocalStep[];
};

export function loadLocalBlackjackTable(): LocalBlackjackTable {
  const device = readDeviceState();

  return {
    balance: device.balance,
    tableState: getBlackjackLocalTableState(device.blackjack),
  };
}

export function takeLocalBlackjackSeat(seatNo: number) {
  return runCommand((context, options) =>
    takeBlackjackLocalSeat(context, { seatNo }, options),
  );
}

export function leaveLocalBlackjackSeat(seatNo: number) {
  return runCommand((context, options) =>
    leaveBlackjackLocalSeat(context, { seatNo }, options),
  );
}

export function placeLocalBlackjackBet(input: {
  commandId: string;
  seatNo: number;
  amount: string;
}) {
  return runCommand((context, options) =>
    placeBlackjackLocalBet(context, input, options),
  );
}

// Closes betting and deals, as the server's betting timer would.
export function dealLocalBlackjackRound(commandId: string) {
  return runCommand((context, options) =>
    startBlackjackLocalRound(context, { commandId }, options),
  );
}

export function actLocalBlackjack(input: {
  commandId: string;
  seatNo: number;
  action: BlackjackPlayerAction;
  handNo?: number;
}) {
  return runCommand((context, options) =>
    actBlackjackLocal(context, input, options),
  );
}

function runCommand(
  command: (
    context: BlackjackLocalContext,
    options: BlackjackLocalOptions,
  ) => BlackjackLocalResult,
): Promise<LocalBlackjackCommandResult> {
  return updateDeviceState((device) => {
    const result = command(
      { balance: device.balance, table: device.blackjack },
      { nowMs: Date.now(), createId: createRandomId, random: randomUnit },
    );
    const changed =
      result.table !== device.blackjack || result.balance !== device.balance;

    return {
      state: changed
        ? { ...device, balance: result.balance, blackjack: result.table }
        : device,
      result: { balance: result.balance, steps: result.steps },
    };
  });
}
