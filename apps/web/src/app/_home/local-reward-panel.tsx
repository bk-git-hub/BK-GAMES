"use client";

import { useEffect, useState } from "react";
import {
  CalendarDays,
  Check,
  Coins,
  Gift,
  Loader2,
  Smartphone,
  WalletCards,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  claimDeviceDailyReward,
  getDeviceBalance,
  getDeviceDailyReward,
  subscribeToDeviceChanges,
  type DeviceDailyReward,
} from "@/lib/device-store";

type WalletView = {
  balance: string;
  reward: DeviceDailyReward;
};

type ClaimStatus = "idle" | "claiming" | "claimed" | "already-claimed" | "error";

const pointsFormatter = new Intl.NumberFormat("en-US");
// The reward date turns over at midnight Korea time while the page is open.
const rewardRefreshMs = 60_000;

// The wallet on this device: no account, so the points and the daily reward
// live in this browser, shared by every game.
export function LocalRewardPanel() {
  const [wallet, setWallet] = useState<WalletView | null>(null);
  const [claimStatus, setClaimStatus] = useState<ClaimStatus>("idle");

  useEffect(() => {
    let isActive = true;
    const load = () => {
      Promise.resolve()
        .then(() => ({
          balance: getDeviceBalance(),
          reward: getDeviceDailyReward(),
        }))
        .then((next) => {
          if (isActive) {
            setWallet(next);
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

  const handleClaim = async () => {
    setClaimStatus("claiming");

    try {
      const result = await claimDeviceDailyReward();

      setWallet({ balance: result.balance, reward: result.reward });
      setClaimStatus(result.claimed ? "claimed" : "already-claimed");
    } catch {
      setClaimStatus("error");
    }
  };

  const isClaimed = wallet?.reward.claimedToday ?? false;
  const isClaiming = claimStatus === "claiming";

  return (
    <section className="overflow-hidden rounded-[1.35rem] border-[2px] border-[#111827] bg-[#0b3b73] text-white shadow-[8px_9px_0_#c8272e]">
      <div className="border-b border-white/15 p-5 sm:p-6">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <WalletCards className="size-5 text-[#8fc4e8]" />
              <h2 className="text-3xl font-black tracking-normal">
                Player points
              </h2>
            </div>
            <p className="mt-2 max-w-3xl text-sm leading-6 font-bold text-[#d8ecff]">
              No account needed. Your points, race tickets, and fight slips are
              saved in this browser on this device. Clearing site data resets
              them.
            </p>
          </div>

          <span className="inline-flex h-10 items-center justify-center gap-2 rounded-full bg-[#f5c95f] px-4 text-xs font-black tracking-normal text-[#111827] uppercase">
            <Smartphone className="size-4" />
            On this device
          </span>
        </div>
      </div>

      <div className="grid gap-4 p-5 lg:grid-cols-[minmax(0,1fr)_minmax(320px,0.88fr)] sm:p-6">
        <div className="rounded-[1.1rem] border border-white/15 bg-[#071c3f] p-4">
          <div className="flex items-center gap-2 text-[#8fc4e8]">
            <Coins className="size-4" />
            <p className="text-xs font-black tracking-normal uppercase">
              Balance
            </p>
          </div>
          <p
            aria-live="polite"
            className="mt-3 text-4xl font-black tracking-normal break-words"
          >
            {wallet ? `${formatPoints(wallet.balance)} pts` : "—"}
          </p>
          <p className="mt-3 text-sm leading-6 font-bold text-[#d8ecff]">
            BK Derby tickets, BK Underground slips, and BK BMX bets use this
            balance. Practice races are always free.
          </p>
        </div>

        <div className="rounded-[1.15rem] border border-white/15 bg-[#071c3f] p-4">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <div className="flex items-center gap-2 text-[#8fc4e8]">
                <Gift className="size-4" />
                <p className="text-xs font-black tracking-normal uppercase">
                  Daily reward
                </p>
              </div>
              <p className="mt-3 text-2xl font-black tracking-normal">
                {wallet ? `${formatPoints(wallet.reward.amount)} pts` : "—"}
              </p>
              <div className="mt-3 flex items-center gap-2 text-sm font-bold text-[#d8ecff]">
                <CalendarDays className="size-4 text-[#8fc4e8]" />
                Today: {wallet?.reward.date ?? "—"}
              </div>
            </div>

            <Button
              type="button"
              disabled={!wallet || isClaimed || isClaiming}
              onClick={() => {
                void handleClaim();
              }}
              className="h-12 w-full min-w-40 rounded-md border border-[#071c3f] bg-[#f5c95f] text-sm font-black tracking-normal text-[#111827] uppercase shadow-[0_5px_0_#071c3f] transition hover:-translate-y-0.5 hover:bg-[#fff8ed] disabled:translate-y-0 disabled:bg-[#d8ecff] disabled:text-[#0b3b73] disabled:shadow-none sm:w-auto"
            >
              {isClaiming ? (
                <Loader2 className="animate-spin" />
              ) : isClaimed ? (
                <Check />
              ) : (
                <Gift />
              )}
              {isClaiming
                ? "Claiming..."
                : isClaimed
                  ? "Reward claimed"
                  : "Claim reward"}
            </Button>
          </div>

          <div className="mt-4">
            <RewardMessage
              claimStatus={claimStatus}
              date={wallet?.reward.date ?? null}
              isClaimed={isClaimed}
            />
          </div>
        </div>
      </div>
    </section>
  );
}

function RewardMessage({
  claimStatus,
  date,
  isClaimed,
}: {
  claimStatus: ClaimStatus;
  date: string | null;
  isClaimed: boolean;
}) {
  if (claimStatus === "error") {
    return (
      <p
        className="rounded-[1rem] border border-[#f5c95f] bg-[#fff0ef] px-4 py-3 text-sm leading-6 font-bold text-[#c8272e]"
        role="alert"
      >
        The reward could not be saved on this device. Try again.
      </p>
    );
  }

  if (claimStatus === "claimed" && isClaimed) {
    return (
      <p className="rounded-[1rem] border border-[#8fc4e8] bg-[#d8ecff] px-4 py-3 text-sm leading-6 font-bold text-[#0b3b73]">
        {date ? `Daily reward claimed for ${date}.` : "Daily reward claimed."}
      </p>
    );
  }

  if (isClaimed) {
    return (
      <p className="rounded-[1rem] border border-white/15 bg-white/10 px-4 py-3 text-sm leading-6 font-bold text-[#d8ecff]">
        Today&apos;s reward was already claimed. Come back tomorrow.
      </p>
    );
  }

  return (
    <p className="text-sm leading-6 font-bold text-[#d8ecff]">
      Available now. A new reward opens every day at midnight Korea time.
    </p>
  );
}

function formatPoints(value: string) {
  return /^\d+$/.test(value) ? pointsFormatter.format(BigInt(value)) : value;
}
