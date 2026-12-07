import { useSyncExternalStore } from "react";
import type { RacingLocalCountdown } from "@bk-games/shared/src/racing-local";

// The countdown the player picked for their races: the standard ten seconds
// or the quick three. A setting for this browser, so it has its own storage
// key, apart from the device's points and races.

const storageKey = "bk-games:bk-derby:countdown";
const listeners = new Set<() => void>();
// Read from storage on first use; kept here too in case storage refuses the
// write.
let currentCountdown: RacingLocalCountdown | null = null;

export function useCountdownPreference() {
  return useSyncExternalStore(subscribe, getCountdown, getDefaultCountdown);
}

export function saveCountdownPreference(countdown: RacingLocalCountdown) {
  currentCountdown = countdown;

  try {
    window.localStorage.setItem(storageKey, countdown);
  } catch {
    // Storage is full or blocked: the choice holds until the page closes.
  }

  for (const listener of listeners) {
    listener();
  }
}

function getCountdown(): RacingLocalCountdown {
  currentCountdown ??= readStoredCountdown();

  return currentCountdown;
}

function getDefaultCountdown(): RacingLocalCountdown {
  return "standard";
}

function readStoredCountdown(): RacingLocalCountdown {
  try {
    return window.localStorage.getItem(storageKey) === "quick"
      ? "quick"
      : "standard";
  } catch {
    return "standard";
  }
}

function subscribe(onChange: () => void) {
  // Another tab changed the choice, or cleared the site's storage.
  const handleStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === storageKey) {
      currentCountdown = null;
      onChange();
    }
  };

  listeners.add(onChange);
  window.addEventListener("storage", handleStorage);

  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", handleStorage);
  };
}
