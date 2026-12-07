"use client";

import { useCallback, useEffect, useState } from "react";
import {
  undergroundLocalRules,
  UndergroundLocalError,
  type UndergroundLocalErrorCode,
  type UndergroundLocalStartRequest,
} from "@bk-games/shared/src/underground-local";

import {
  closeLocalUndergroundNight,
  loadLocalUnderground,
  revealLocalUndergroundNight,
  startLocalUndergroundNight,
  type LocalUnderground,
} from "@/lib/bk-underground-local";
import { createRandomId, subscribeToDeviceChanges } from "@/lib/device-store";
import { useDeviceDailyReward } from "@/lib/use-device-daily-reward";

import { formatPoints } from "./underground-format";

const errorMessages: Record<UndergroundLocalErrorCode, string> = {
  INVALID_REQUEST: "슬립을 다시 확인해 주세요.",
  INSUFFICIENT_BALANCE: "포인트가 모자라요.",
  BET_TOO_LOW: `최소 ${formatPoints(undergroundLocalRules.minBet)}P부터 걸 수 있어요.`,
  BET_TOO_HIGH: `최대 ${formatPoints(undergroundLocalRules.maxBet)}P까지 걸 수 있어요.`,
  IDEMPOTENCY_CONFLICT: "같은 슬립이 두 번 들어왔어요. 다시 걸어 주세요.",
  FIGHT_CLOSED: "그 대진은 이미 끝났어요. 새 대진표를 불러왔어요.",
};

function describeError(error: unknown) {
  return error instanceof UndergroundLocalError
    ? errorMessages[error.code]
    : "저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.";
}

// BK Underground on this device: the league, the night on screen and the
// commands that change them. Another tab's changes load as they happen, and
// the night on screen comes down on its own when its results are over.
export function useUnderground() {
  const [data, setData] = useState<LocalUnderground | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const reload = useCallback(() => {
    setData(loadLocalUnderground());
  }, []);
  const dailyReward = useDeviceDailyReward(reload);

  useEffect(() => {
    let isActive = true;
    const load = () => {
      Promise.resolve()
        .then(loadLocalUnderground)
        .then((next) => {
          if (isActive) {
            setData(next);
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

  const endsAt = data?.view.liveFight?.endsAt ?? null;

  useEffect(() => {
    if (!endsAt) {
      return;
    }

    const timer = window.setTimeout(
      reload,
      Math.max(0, Date.parse(endsAt) - Date.now()) + 30,
    );

    return () => {
      window.clearTimeout(timer);
    };
  }, [endsAt, reload]);

  const run = useCallback(
    async (command: () => Promise<unknown>) => {
      setIsBusy(true);
      setError(null);

      try {
        await command();
        return true;
      } catch (caught) {
        setError(describeError(caught));
        return false;
      } finally {
        setIsBusy(false);
        reload();
      }
    },
    [reload],
  );

  const start = useCallback(
    (
      fightNo: number,
      slip: UndergroundLocalStartRequest["slip"],
    ): Promise<boolean> =>
      run(() =>
        startLocalUndergroundNight({
          commandId: createRandomId(),
          fightNo,
          slip,
        }),
      ),
    [run],
  );

  const reveal = useCallback(
    (fightNo: number) => run(() => revealLocalUndergroundNight(fightNo)),
    [run],
  );

  const close = useCallback(
    (fightNo: number) => run(() => closeLocalUndergroundNight(fightNo)),
    [run],
  );

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  return {
    data,
    error,
    clearError,
    isBusy,
    start,
    reveal,
    close,
    dailyReward,
  };
}

// The time now, ticking every `intervalMs` while it is set; null before the
// first tick. Read only by screens that move with the clock.
export function useNow(intervalMs: number | null) {
  const [nowMs, setNowMs] = useState<number | null>(null);

  useEffect(() => {
    if (intervalMs === null) {
      return;
    }

    let isActive = true;
    const tick = () => {
      if (isActive) {
        setNowMs(Date.now());
      }
    };

    void Promise.resolve().then(tick);

    const timer = window.setInterval(tick, intervalMs);

    return () => {
      isActive = false;
      window.clearInterval(timer);
    };
  }, [intervalMs]);

  return nowMs;
}
