"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import {
  claimDeviceDailyReward,
  getDeviceDailyReward,
  subscribeToDeviceChanges,
  type DeviceDailyReward,
} from "@/lib/device-store";

// The reward date turns over at midnight Korea time while the page is open.
const rewardRefreshMs = 60_000;

// The device's daily reward for a game screen. `onClaimed` receives the new
// balance after a successful claim.
export function useDeviceDailyReward(onClaimed: (balance: string) => void) {
  const onClaimedRef = useRef(onClaimed);
  const [reward, setReward] = useState<DeviceDailyReward | null>(null);
  const [isClaiming, setIsClaiming] = useState(false);

  useEffect(() => {
    onClaimedRef.current = onClaimed;
  }, [onClaimed]);

  useEffect(() => {
    let isActive = true;
    const load = () => {
      Promise.resolve()
        .then(getDeviceDailyReward)
        .then((next) => {
          if (isActive) {
            setReward(next);
          }
        })
        .catch(() => undefined);
    };

    load();

    const unsubscribe = subscribeToDeviceChanges(load);
    const timer = window.setInterval(load, rewardRefreshMs);

    return () => {
      isActive = false;
      unsubscribe();
      window.clearInterval(timer);
    };
  }, []);

  const claim = useCallback(async () => {
    setIsClaiming(true);

    try {
      const result = await claimDeviceDailyReward();

      setReward(result.reward);
      onClaimedRef.current(result.balance);
    } catch {
      // Nothing was saved; the button stays available to try again.
    } finally {
      setIsClaiming(false);
    }
  }, []);

  return {
    canClaim: reward !== null && !reward.claimedToday && !isClaiming,
    claim,
    isClaiming,
    reward,
  };
}
