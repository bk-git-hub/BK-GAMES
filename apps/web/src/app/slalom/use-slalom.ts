"use client";

import { useCallback, useEffect, useState } from "react";
import {
  SlalomLocalError,
  getSlalomLocalRevealAt,
  slalomLocalRules,
  type SlalomLocalErrorCode,
  type SlalomLocalView,
  type SlalomSide,
} from "@bk-games/shared/src/slalom-local";

import {
  loadLocalSlalom,
  revealLocalSlalomRace,
  startLocalSlalomRace,
} from "@/lib/bk-slalom-local";
import { createRandomId, subscribeToDeviceChanges } from "@/lib/device-store";
import { useDeviceDailyReward } from "@/lib/use-device-daily-reward";

const pointFormat = new Intl.NumberFormat("ko-KR");

export function formatSlalomPoints(value: string | number | bigint) {
  return pointFormat.format(typeof value === "string" ? BigInt(value) : value);
}

const errorMessages: Record<SlalomLocalErrorCode, string> = {
  INVALID_REQUEST: "베팅을 다시 확인해 주세요.",
  INSUFFICIENT_BALANCE: "포인트가 부족합니다. 금액을 낮춰 주세요.",
  BET_TOO_LOW: `최소 ${formatSlalomPoints(slalomLocalRules.minBet)}P부터 걸 수 있어요.`,
  BET_TOO_HIGH: `최대 ${formatSlalomPoints(slalomLocalRules.maxBet)}P까지 걸 수 있어요.`,
  IDEMPOTENCY_CONFLICT: "같은 베팅이 두 번 들어왔어요. 다시 걸어 주세요.",
  RACE_CLOSED: "그 레이스는 이미 출발했어요. 다음 레이스를 불러왔어요.",
  RACE_IN_PROGRESS: "레이스가 아직 진행 중이에요.",
};

function describeError(error: unknown) {
  return error instanceof SlalomLocalError
    ? errorMessages[error.code]
    : "저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.";
}

// BK Slalom on this device: the race on screen, the last result, the recent
// results, and the commands that change them. Another tab's changes load as
// they happen, and the race on screen gives way to its result on its own
// once it is decided on screen.
export function useSlalom() {
  const [view, setView] = useState<SlalomLocalView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const reload = useCallback(() => {
    setView(loadLocalSlalom());
  }, []);
  const dailyReward = useDeviceDailyReward(reload);

  useEffect(() => {
    let isActive = true;
    const load = () => {
      Promise.resolve()
        .then(loadLocalSlalom)
        .then((next) => {
          if (isActive) {
            setView(next);
          }
        })
        .catch(() => {
          if (isActive) {
            setError("이 기기의 기록을 읽지 못했어요.");
          }
        });
    };

    load();

    const unsubscribe = subscribeToDeviceChanges(load);

    return () => {
      isActive = false;
      unsubscribe();
    };
  }, []);

  const live = view?.liveRace ?? null;
  const revealAt = live ? getSlalomLocalRevealAt(live) : null;

  useEffect(() => {
    if (revealAt === null) {
      return;
    }

    let timer: number | undefined;
    // The result is due by the device clock, which the course on screen
    // follows too, but timers keep their own time: after a clock correction
    // or a phone asleep the two disagree. So look at least once a second,
    // and load the view once the device clock says the result is in; a race
    // still on screen after that keeps being checked.
    const check = () => {
      const wait = revealAt - Date.now();

      if (wait <= 0) {
        const next = loadLocalSlalom();

        setView(next);

        if (
          !next.liveRace ||
          getSlalomLocalRevealAt(next.liveRace) !== revealAt
        ) {
          return;
        }
      }

      schedule(wait);
    };
    const schedule = (wait: number) => {
      timer = window.setTimeout(check, Math.min(Math.max(wait, 0), 1000) + 30);
    };

    schedule(revealAt - Date.now());

    return () => {
      window.clearTimeout(timer);
    };
  }, [revealAt]);

  const run = useCallback(
    async <T>(command: () => Promise<T>): Promise<T | null> => {
      setIsBusy(true);
      setError(null);

      try {
        return await command();
      } catch (caught) {
        setError(describeError(caught));
        return null;
      } finally {
        setIsBusy(false);
        reload();
      }
    },
    [reload],
  );

  // Backs `pick` to win (null to watch), with `amount` points on it (null
  // for none), and runs the race.
  const start = useCallback(
    (raceNo: number, pick: SlalomSide | null, amount: string | null) =>
      run(() =>
        startLocalSlalomRace({
          commandId: createRandomId(),
          raceNo,
          pick,
          amount: pick === null ? null : amount,
        }),
      ),
    [run],
  );

  const reveal = useCallback(
    (raceNo: number) => run(() => revealLocalSlalomRace(raceNo)),
    [run],
  );

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  return { view, error, clearError, isBusy, start, reveal, dailyReward };
}

// The time now, ticking every `intervalMs` until `untilMs` (and once more
// just after), or not at all while `untilMs` is null; null before the first
// tick. It also ticks right at `markMs`, if that is still to come, for a
// moment that must not wait for the next tick.
export function useClockUntil(
  untilMs: number | null,
  intervalMs: number,
  markMs: number | null = null,
) {
  // Each tick belongs to the stretch it was taken for: a new `untilMs` (a
  // new run) starts with no time rather than the last run's.
  const [tick, setTick] = useState<{ untilMs: number; nowMs: number } | null>(
    null,
  );

  useEffect(() => {
    if (untilMs === null) {
      return;
    }

    let isActive = true;
    let timer: number | undefined;
    const tick = () => {
      if (!isActive) {
        return;
      }

      const now = Date.now();

      setTick({ untilMs, nowMs: now });

      if (now >= untilMs && timer !== undefined) {
        window.clearInterval(timer);
        timer = undefined;
      }
    };

    void Promise.resolve().then(tick);

    timer = window.setInterval(tick, intervalMs);

    // A couple of milliseconds late, so the tick is never before the mark.
    const markIn = markMs === null ? -1 : markMs - Date.now() + 2;
    const mark = markIn > 0 ? window.setTimeout(tick, markIn) : undefined;

    return () => {
      isActive = false;
      window.clearInterval(timer);
      window.clearTimeout(mark);
    };
  }, [untilMs, intervalMs, markMs]);

  return tick !== null && tick.untilMs === untilMs ? tick.nowMs : null;
}
