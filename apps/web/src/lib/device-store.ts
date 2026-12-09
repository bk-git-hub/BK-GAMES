import {
  claimDeviceLocalDailyReward,
  createDeviceLocalState,
  getDeviceLocalDailyReward,
  getDeviceLocalHeldWinnings,
  getDeviceLocalShownBalance,
  migrateRacingLocalState,
  parseDeviceLocalState,
  redeemDeviceLocalCoupon,
  type DeviceLocalCouponStatus,
  type DeviceLocalDailyReward,
  type DeviceLocalHeldGame,
  type DeviceLocalHeldWinnings,
  type DeviceLocalState,
} from "@bk-games/shared/src/device-local";
import { parseRacingLocalState } from "@bk-games/shared/src/racing-local";

// Everything BK Games keeps on this device: the points every game shares, the
// daily reward, BK Derby's races and the blackjack and baccarat tables, in one
// stored document. Browser-only: call these from event handlers and effects,
// never during a server render.
//
// Every change re-reads the document inside a Web Lock and writes it once, so
// two open tabs never spend the same points twice and a bet is never saved
// apart from the points it spends. Without storage (a private window that
// blocks it), the games still run from memory until the page closes.

const storageKey = "bk-games:device:v1";
// BK Derby's own document from before the card games came to the device. It
// is read until the first change, which saves the new document and removes it.
const legacyDerbyKey = "bk-games:bk-derby:v1";
const lockName = "bk-games:device";

let memoryState: DeviceLocalState | null = null;
let hasAskedForPersistence = false;

export type DeviceDailyReward = DeviceLocalDailyReward;
export type DeviceCouponStatus = DeviceLocalCouponStatus;
export type DeviceHeldGame = DeviceLocalHeldGame;
export type DeviceHeldWinnings = DeviceLocalHeldWinnings;

// The balance as every screen shows it, and when it next changes on its own.
export type DeviceShownBalance = {
  balance: string;
  // When the first winnings held now are shown (epoch ms); null when
  // nothing is held.
  until: number | null;
};

export function readDeviceState(): DeviceLocalState {
  const stored = readStoredState();

  if (stored) {
    memoryState = stored;
    return stored;
  }

  memoryState ??= createDeviceLocalState();

  return memoryState;
}

// Runs `update` on the latest document inside the device lock and saves what
// it returns, unless it returns the same document.
export async function updateDeviceState<T>(
  update: (state: DeviceLocalState) => { state: DeviceLocalState; result: T },
): Promise<T> {
  const run = () => {
    const current = readDeviceState();
    const { state, result } = update(current);

    if (state !== current) {
      writeDeviceState(state);
    }

    return result;
  };
  const locks = getLockManager();

  return locks ? locks.request(lockName, run) : run();
}

// Calls `onChange` when another tab changes the stored document.
export function subscribeToDeviceChanges(onChange: () => void) {
  const handleStorage = (event: StorageEvent) => {
    if (
      event.key === storageKey ||
      event.key === legacyDerbyKey ||
      event.key === null
    ) {
      onChange();
    }
  };

  window.addEventListener("storage", handleStorage);

  return () => {
    window.removeEventListener("storage", handleStorage);
  };
}

export function getDeviceBalance() {
  return readDeviceState().balance;
}

// Winnings no screen has shown yet, in every game but `except`; see
// getDeviceLocalHeldWinnings.
export function getDeviceHeldWinnings(
  except?: DeviceHeldGame,
): DeviceHeldWinnings {
  return getDeviceLocalHeldWinnings(readDeviceState(), Date.now(), { except });
}

// The points less every game's held winnings: the balance to show anywhere
// but a game screen, which shows its own winnings in step with its playback.
export function getDeviceShownBalance(): DeviceShownBalance {
  const state = readDeviceState();
  const nowMs = Date.now();

  return {
    balance: getDeviceLocalShownBalance(state, nowMs),
    until: getDeviceLocalHeldWinnings(state, nowMs).until,
  };
}

export function getDeviceDailyReward(): DeviceDailyReward {
  return getDeviceLocalDailyReward(readDeviceState(), Date.now());
}

// Pays the daily reward once per Korea-time day, shared by every game.
export async function claimDeviceDailyReward() {
  return updateDeviceState((state) => {
    const result = claimDeviceLocalDailyReward(state, Date.now());

    return {
      state: result.state,
      result: {
        balance: result.state.balance,
        claimed: result.claimed,
        reward: result.reward,
      },
    };
  });
}

// Adds a coupon's points to the balance every game shares, every time it is
// redeemed.
export async function redeemDeviceCoupon(code: string) {
  return updateDeviceState((state) => {
    const result = redeemDeviceLocalCoupon(state, code);

    return {
      state: result.state,
      result: {
        balance: result.state.balance,
        status: result.status,
        amount: result.amount,
      },
    };
  });
}

export function createRandomHex(byteLength: number) {
  const bytes = new Uint8Array(byteLength);

  crypto.getRandomValues(bytes);

  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join(
    "",
  );
}

export function createRandomId() {
  return createRandomHex(16);
}

// A uniform number in [0, 1) from the browser's cryptographic generator, with
// the full 53 bits a double holds. The card games shuffle with it, as the
// server shuffles with node:crypto.
export function randomUnit() {
  const words = new Uint32Array(2);

  crypto.getRandomValues(words);

  const high = words[0] ?? 0;
  const low = words[1] ?? 0;

  return (high * 2 ** 21 + (low >>> 11)) / 2 ** 53;
}

function readStoredState(): DeviceLocalState | null {
  try {
    const stored = window.localStorage.getItem(storageKey);

    if (stored !== null) {
      const state = parseDeviceLocalState(JSON.parse(stored) as unknown);

      if (state) {
        return state;
      }
    }

    const legacy = window.localStorage.getItem(legacyDerbyKey);

    if (legacy !== null) {
      const racing = parseRacingLocalState(JSON.parse(legacy) as unknown);

      if (racing) {
        return migrateRacingLocalState(racing);
      }
    }
  } catch {
    // Unreadable storage or a damaged value: the caller falls back to memory.
  }

  return null;
}

function writeDeviceState(state: DeviceLocalState) {
  memoryState = state;

  try {
    window.localStorage.setItem(storageKey, JSON.stringify(state));
    window.localStorage.removeItem(legacyDerbyKey);
  } catch {
    // Full or blocked storage: this page keeps playing from memory.
  }

  askForPersistentStorage();
}

function getLockManager(): LockManager | null {
  try {
    return typeof navigator !== "undefined" && "locks" in navigator
      ? navigator.locks
      : null;
  } catch {
    return null;
  }
}

// Asks the browser not to clear these points under storage pressure. Installed
// apps and often-used sites are usually granted it without a prompt.
function askForPersistentStorage() {
  if (hasAskedForPersistence) {
    return;
  }

  hasAskedForPersistence = true;

  try {
    void navigator.storage?.persist?.().catch(() => undefined);
  } catch {
    // Not supported: nothing to do.
  }
}
