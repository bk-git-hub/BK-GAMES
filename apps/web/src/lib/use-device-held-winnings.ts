"use client";

import { useCallback, useEffect, useState } from "react";

import {
  getDeviceHeldWinnings,
  getDeviceShownBalance,
  subscribeToDeviceChanges,
  type DeviceHeldGame,
  type DeviceHeldWinnings,
} from "@/lib/device-store";

// BK Derby, BK Underground, BK BMX and BK Slalom settle a bet when it starts
// and pay its winnings into the device balance at once, but no screen may
// show them, and no bet may spend them, until their result is shown on
// screen (see getDeviceLocalHeldWinnings). These hooks keep that held amount
// current: they read the device once mounted, again when another tab changes
// it, and again when the first held result is shown. Null until the first
// read.

// The winnings every game but `game` holds. A game screen shows its own
// winnings in step with its own playback, so it takes only the others'.
export function useOtherHeldWinnings(
  game: DeviceHeldGame,
): DeviceHeldWinnings | null {
  const read = useCallback(() => getDeviceHeldWinnings(game), [game]);

  return useDeviceRead(read).value;
}

// The balance to show anywhere but a game screen: the points less every
// game's held winnings. Call `refresh` once this tab changes the points.
export function useDeviceShownBalance() {
  const { value, refresh } = useDeviceRead(getDeviceShownBalance);

  return { balance: value?.balance ?? null, refresh };
}

// A game screen's balance less the winnings other games hold. Never below 0:
// blackjack and baccarat spend without asking what other games hold.
export function withoutHeldWinnings(
  balance: string,
  held: DeviceHeldWinnings,
): string {
  const shown = BigInt(balance) - BigInt(held.amount);

  return (shown > BigInt(0) ? shown : BigInt(0)).toString();
}

function useDeviceRead<T extends { until: number | null }>(read: () => T) {
  const [value, setValue] = useState<T | null>(null);
  const until = value?.until ?? null;

  const refresh = useCallback(() => {
    Promise.resolve()
      .then(read)
      .then(setValue)
      .catch(() => undefined);
  }, [read]);

  // Browser storage can only be read once mounted.
  useEffect(() => {
    refresh();

    return subscribeToDeviceChanges(refresh);
  }, [refresh]);

  useEffect(() => {
    if (until === null) {
      return;
    }

    let timer: number | undefined;
    // The result is shown by the device clock, but timers keep their own
    // time: after a clock correction or a phone asleep the two disagree. So
    // look at least once a second, and read again once the device clock
    // says the result is shown.
    const check = () => {
      const wait = until - Date.now();

      if (wait <= 0) {
        const next = read();

        setValue(next);

        if (next.until !== until) {
          return;
        }
      }

      schedule(wait);
    };
    const schedule = (wait: number) => {
      timer = window.setTimeout(check, Math.min(Math.max(wait, 0), 1000) + 30);
    };

    schedule(until - Date.now());

    return () => {
      window.clearTimeout(timer);
    };
  }, [until, read]);

  return { value, refresh };
}
