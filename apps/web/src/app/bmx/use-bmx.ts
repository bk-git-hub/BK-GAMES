"use client";

import { useCallback, useEffect, useState } from "react";
import {
  BmxLocalError,
  bmxLocalRules,
  getBmxLocalRevealAt,
  type BmxLocalErrorCode,
  type BmxLocalView,
} from "@bk-games/shared/src/bmx-local";

import {
  loadLocalBmx,
  revealLocalBmxRace,
  startLocalBmxRace,
} from "@/lib/bk-bmx-local";
import { createRandomId, subscribeToDeviceChanges } from "@/lib/device-store";
import { useDeviceDailyReward } from "@/lib/use-device-daily-reward";

const pointFormat = new Intl.NumberFormat("ko-KR");

export function formatBmxPoints(value: string | number | bigint) {
  return pointFormat.format(typeof value === "string" ? BigInt(value) : value);
}

const errorMessages: Record<BmxLocalErrorCode, string> = {
  INVALID_REQUEST: "베팅을 다시 확인해 주세요.",
  INSUFFICIENT_BALANCE: "포인트가 부족합니다. 금액을 낮춰 주세요.",
  BET_TOO_LOW: `최소 ${formatBmxPoints(bmxLocalRules.minBet)}P부터 걸 수 있어요.`,
  BET_TOO_HIGH: `최대 ${formatBmxPoints(bmxLocalRules.maxBet)}P까지 걸 수 있어요.`,
  IDEMPOTENCY_CONFLICT: "같은 베팅이 두 번 들어왔어요. 다시 걸어 주세요.",
  RACE_CLOSED: "그 레이스는 이미 출발했어요. 다음 레이스를 불러왔어요.",
  RACE_IN_PROGRESS: "레이스가 아직 진행 중이에요.",
};

function describeError(error: unknown) {
  return error instanceof BmxLocalError
    ? errorMessages[error.code]
    : "저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.";
}

// BK BMX on this device: the race on screen, the last result, and the
// commands that change them. Another tab's changes load as they happen, and
// the race on screen gives way to its result on its own once the last rider
// is in.
export function useBmx() {
  const [view, setView] = useState<BmxLocalView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const reload = useCallback(() => {
    setView(loadLocalBmx());
  }, []);
  const dailyReward = useDeviceDailyReward(reload);

  useEffect(() => {
    let isActive = true;
    const load = () => {
      Promise.resolve()
        .then(loadLocalBmx)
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
  const revealAt = live ? getBmxLocalRevealAt(live) : null;

  useEffect(() => {
    if (revealAt === null) {
      return;
    }

    const timer = window.setTimeout(
      reload,
      Math.max(0, revealAt - Date.now()) + 30,
    );

    return () => {
      window.clearTimeout(timer);
    };
  }, [revealAt, reload]);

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

  // Picks `pick` to win (null to watch), with `amount` points on it (null
  // for none), and runs the race.
  const start = useCallback(
    (raceNo: number, pick: number | null, amount: string | null) =>
      run(() =>
        startLocalBmxRace({
          commandId: createRandomId(),
          raceNo,
          pick,
          amount: pick === null ? null : amount,
        }),
      ),
    [run],
  );

  const reveal = useCallback(
    (raceNo: number) => run(() => revealLocalBmxRace(raceNo)),
    [run],
  );

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  return { view, error, clearError, isBusy, start, reveal, dailyReward };
}

// The time now, ticking every `intervalMs` until `untilMs` (and once more
// just after), or not at all while `untilMs` is null; null before the first
// tick.
export function useClockUntil(untilMs: number | null, intervalMs: number) {
  const [nowMs, setNowMs] = useState<number | null>(null);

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

      setNowMs(now);

      if (now >= untilMs && timer !== undefined) {
        window.clearInterval(timer);
        timer = undefined;
      }
    };

    void Promise.resolve().then(tick);

    timer = window.setInterval(tick, intervalMs);

    return () => {
      isActive = false;
      window.clearInterval(timer);
    };
  }, [untilMs, intervalMs]);

  return nowMs;
}
