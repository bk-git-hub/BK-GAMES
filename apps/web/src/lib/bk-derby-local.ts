import {
  claimRacingLocalDailyReward,
  createRacingLocalState,
  getRacingLocalDailyReward,
  getRacingLocalStateResponse,
  listRacingLocalBets,
  listRacingLocalRaces,
  parseRacingLocalState,
  startRacingLocalRace,
  type RacingLocalDailyReward,
  type RacingLocalState,
} from "@bk-games/shared/src/racing-local";
import type {
  RacingSoloBetsResponse,
  RacingSoloRacesResponse,
  RacingSoloStartRequest,
  RacingSoloStartResponse,
  RacingSoloStateResponse,
} from "@bk-games/shared/src/racing-solo";

// BK Derby's points and races on this device. Browser-only: call these from
// event handlers and effects, never during a server render.
//
// Every change re-reads the stored state inside a Web Lock, so two open tabs
// never spend the same points twice. Without storage (a private window that
// blocks it), the game still runs from memory until the page closes.

const storageKey = "bk-games:bk-derby:v1";
const lockName = "bk-games:bk-derby";

let memoryState: RacingLocalState | null = null;
let hasAskedForPersistence = false;

export type LocalDerbyDailyReward = RacingLocalDailyReward;

export function loadLocalDerbyState(): RacingSoloStateResponse {
  return getRacingLocalStateResponse(readState(), Date.now());
}

export function getLocalDerbyDailyReward(): LocalDerbyDailyReward {
  return getRacingLocalDailyReward(readState(), Date.now());
}

export function getLocalDerbyBalance() {
  return readState().balance;
}

export async function claimLocalDerbyDailyReward() {
  return updateState((state) => {
    const result = claimRacingLocalDailyReward(state, Date.now());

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

// Throws a RacingLocalError carrying the HTTP API's error code when the slip
// is refused.
export async function startLocalDerbyRace(
  request: RacingSoloStartRequest,
): Promise<RacingSoloStartResponse> {
  return updateState((state) => {
    const result = startRacingLocalRace(state, request, {
      nowMs: Date.now(),
      createSeed: () => createRandomHex(32),
      createRaceId: () => `local-${createRandomHex(16)}`,
    });

    return { state: result.state, result: result.response };
  });
}

export function listLocalDerbyRaces(limit: number): RacingSoloRacesResponse {
  return { races: listRacingLocalRaces(readState(), Date.now(), limit) };
}

export function listLocalDerbyBets(limit: number): RacingSoloBetsResponse {
  return { bets: listRacingLocalBets(readState(), limit) };
}

// Calls `onChange` when another tab changes the stored state.
export function subscribeToLocalDerbyChanges(onChange: () => void) {
  const handleStorage = (event: StorageEvent) => {
    if (event.key === storageKey || event.key === null) {
      onChange();
    }
  };

  window.addEventListener("storage", handleStorage);

  return () => {
    window.removeEventListener("storage", handleStorage);
  };
}

function readState(): RacingLocalState {
  try {
    const stored = window.localStorage.getItem(storageKey);

    if (stored !== null) {
      const state = parseRacingLocalState(JSON.parse(stored) as unknown);

      if (state) {
        memoryState = state;
        return state;
      }
    }
  } catch {
    // Unreadable storage or a damaged value: fall back to memory below.
  }

  memoryState ??= createRacingLocalState();

  return memoryState;
}

function writeState(state: RacingLocalState) {
  memoryState = state;

  try {
    window.localStorage.setItem(storageKey, JSON.stringify(state));
  } catch {
    // Full or blocked storage: this page keeps playing from memory.
  }

  askForPersistentStorage();
}

async function updateState<T>(
  update: (state: RacingLocalState) => { state: RacingLocalState; result: T },
): Promise<T> {
  const run = () => {
    const current = readState();
    const { state, result } = update(current);

    if (state !== current) {
      writeState(state);
    }

    return result;
  };
  const locks = getLockManager();

  return locks ? locks.request(lockName, run) : run();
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

function createRandomHex(byteLength: number) {
  const bytes = new Uint8Array(byteLength);

  crypto.getRandomValues(bytes);

  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join(
    "",
  );
}
