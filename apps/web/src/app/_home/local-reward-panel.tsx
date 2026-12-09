"use client";

import { useEffect, useId, useState } from "react";
import {
  Check,
  Gift,
  Loader2,
  Smartphone,
  TicketCheck,
  WalletCards,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  claimDeviceDailyReward,
  getDeviceDailyReward,
  redeemDeviceCoupon,
  subscribeToDeviceChanges,
  type DeviceDailyReward,
} from "@/lib/device-store";
import { formatCompactPoints } from "@/lib/compact-points";
import { useDeviceShownBalance } from "@/lib/use-device-held-winnings";

type ClaimStatus =
  | "idle"
  | "claiming"
  | "claimed"
  | "already-claimed"
  | "error";

type CouponStatus =
  | { kind: "idle" }
  | { kind: "redeeming" }
  | { kind: "redeemed"; amount: string }
  | { kind: "unknown"; typedInKorean: boolean }
  | { kind: "error" };

// Hangul in a code usually means the keyboard was left on Korean: "BK99"
// typed that way comes out as "ㅠㅏ99".
const hangulPattern = /[ᄀ-ᇿㄱ-ㆎ가-힣]/;
const maxCouponLength = 32;

const pointsFormatter = new Intl.NumberFormat("en-US");
// The small uppercase label over each part of the panel.
const labelClass =
  "flex min-h-6 items-center gap-2 text-[0.7rem] leading-4 font-black tracking-[0.14em] text-[#8fc4e8] uppercase";
// The reward date turns over at midnight Korea time while the page is open.
const rewardRefreshMs = 60_000;

// The wallet on this device: no account, so the points, the daily reward and
// coupon refills live in this browser, shared by every game. One card: the
// balance, the reward, and the coupon box, side by side on a wide screen and
// stacked on a phone. The balance leaves out winnings a game has yet to show
// on screen, so it never gives away a result that is still playing out.
export function LocalRewardPanel() {
  const { balance, refresh: refreshBalance } = useDeviceShownBalance();
  const [reward, setReward] = useState<DeviceDailyReward | null>(null);
  const [claimStatus, setClaimStatus] = useState<ClaimStatus>("idle");
  const [couponCode, setCouponCode] = useState("");
  const [coupon, setCoupon] = useState<CouponStatus>({ kind: "idle" });
  const headingId = useId();
  const couponInputId = useId();
  const couponMessageId = useId();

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

  const handleClaim = async () => {
    setClaimStatus("claiming");

    try {
      const result = await claimDeviceDailyReward();

      setReward(result.reward);
      refreshBalance();
      setClaimStatus(result.claimed ? "claimed" : "already-claimed");
    } catch {
      setClaimStatus("error");
    }
  };

  const isRedeeming = coupon.kind === "redeeming";
  const hasCouponCode = couponCode.trim() !== "";

  const handleRedeem = async () => {
    if (isRedeeming || !hasCouponCode) {
      return;
    }

    setCoupon({ kind: "redeeming" });

    try {
      const result = await redeemDeviceCoupon(couponCode);

      setReward(getDeviceDailyReward());
      refreshBalance();

      if (result.status === "REDEEMED") {
        setCouponCode("");
        setCoupon({ kind: "redeemed", amount: result.amount ?? "0" });
      } else {
        setCoupon({
          kind: "unknown",
          typedInKorean: hangulPattern.test(couponCode),
        });
      }
    } catch {
      setCoupon({ kind: "error" });
    }
  };

  const isLoaded = balance !== null && reward !== null;
  const isClaimed = reward?.claimedToday ?? false;
  const isClaiming = claimStatus === "claiming";

  return (
    <section
      aria-labelledby={headingId}
      className="overflow-hidden rounded-[1.35rem] border-2 border-[#111827] bg-[#0b3b73] text-white shadow-[8px_9px_0_#c8272e]"
    >
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.3fr)]">
        <div className="p-4 sm:p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className={labelClass} id={headingId}>
              <WalletCards aria-hidden="true" className="size-4" />
              Player points
            </h2>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[0.68rem] leading-4 font-bold text-[#f5c95f]">
              <Smartphone aria-hidden="true" className="size-3.5" />
              On this device
            </span>
          </div>
          <p
            aria-live="polite"
            className="mt-3 text-4xl leading-none font-black tracking-tight break-words tabular-nums"
            title={
              balance !== null ? `${formatPoints(balance)} pts` : undefined
            }
          >
            {balance !== null ? formatCompactPoints(balance) : "—"}
            <span className="ml-1.5 text-lg font-bold tracking-normal text-[#8fc4e8]">
              pts
            </span>
          </p>
          <p className="mt-2.5 text-xs leading-5 font-medium text-[#d8ecff]/80">
            Shared by every game. Practice races are free.
          </p>
        </div>

        <div className="border-t border-white/15 p-4 sm:p-5 md:border-t-0 md:border-l">
          <h3 className={labelClass}>
            <Gift aria-hidden="true" className="size-4" />
            Daily reward
          </h3>
          <div className="mt-3 flex items-center justify-between gap-3">
            <p className="text-2xl leading-none font-black tracking-tight tabular-nums">
              +{reward ? formatPoints(reward.amount) : "—"}
              <span className="ml-1.5 text-base font-bold tracking-normal text-[#8fc4e8]">
                pts
              </span>
            </p>
            <Button
              type="button"
              disabled={!isLoaded || isClaimed || isClaiming}
              onClick={() => {
                void handleClaim();
              }}
              className="h-10 min-w-24 rounded-lg border border-[#071c3f] bg-[#f5c95f] px-4 text-sm font-bold text-[#111827] shadow-[0_3px_0_#071c3f] hover:bg-[#ffe08a] disabled:border-white/10 disabled:bg-white/10 disabled:text-[#d8ecff] disabled:opacity-100 disabled:shadow-none"
            >
              {isClaiming ? (
                <Loader2 className="animate-spin" />
              ) : isClaimed ? (
                <Check />
              ) : (
                <Gift />
              )}
              {isClaiming ? "Claiming" : isClaimed ? "Claimed" : "Claim"}
            </Button>
          </div>
          <RewardStatus
            claimStatus={claimStatus}
            isClaimed={isClaimed}
            isLoaded={isLoaded}
          />
        </div>

        <form
          className="border-t border-white/15 p-4 sm:p-5 md:col-span-2 xl:col-span-1 xl:border-t-0 xl:border-l"
          onSubmit={(event) => {
            event.preventDefault();
            void handleRedeem();
          }}
        >
          <div className="md:max-w-xl xl:max-w-none">
            <div className="flex min-h-6 items-center justify-between gap-3">
              <label className={labelClass} htmlFor={couponInputId}>
                <TicketCheck aria-hidden="true" className="size-4" />
                Coupon code
              </label>
              <span className="text-[0.7rem] leading-4 font-medium text-[#d8ecff]/70">
                Refill any time
              </span>
            </div>
            <div className="mt-3 flex gap-2">
              <input
                aria-describedby={couponMessageId}
                aria-invalid={coupon.kind === "unknown"}
                autoCapitalize="characters"
                autoComplete="off"
                autoCorrect="off"
                className="h-10 min-w-0 flex-1 rounded-lg border border-white/20 bg-white/10 px-3 text-base font-bold tracking-[0.1em] text-white uppercase outline-none placeholder:font-medium placeholder:tracking-normal placeholder:text-[#8fc4e8] placeholder:normal-case focus-visible:border-[#f5c95f] focus-visible:ring-3 focus-visible:ring-[#f5c95f]/35 aria-invalid:border-[#f5c95f]"
                enterKeyHint="go"
                id={couponInputId}
                maxLength={maxCouponLength}
                name="coupon"
                onChange={(event) => {
                  setCouponCode(event.target.value);

                  if (!isRedeeming) {
                    setCoupon({ kind: "idle" });
                  }
                }}
                placeholder="Enter code"
                spellCheck={false}
                type="text"
                value={couponCode}
              />
              <Button
                type="submit"
                disabled={isRedeeming || !hasCouponCode}
                className="h-10 min-w-24 rounded-lg border border-white bg-white px-4 text-sm font-bold text-[#0b3b73] hover:bg-[#d8ecff] disabled:border-white/10 disabled:bg-white/10 disabled:text-[#d8ecff]/70 disabled:opacity-100"
              >
                {isRedeeming ? <Loader2 className="animate-spin" /> : <Check />}
                {isRedeeming ? "Redeeming" : "Redeem"}
              </Button>
            </div>

            <div aria-live="polite" id={couponMessageId}>
              <CouponMessage status={coupon} />
            </div>
          </div>
        </form>
      </div>

      <p className="border-t border-white/15 bg-[#071c3f]/55 px-4 py-2.5 text-[0.7rem] leading-5 font-medium text-[#d8ecff]/75 sm:px-5">
        No sign-up: points, tickets, and slips stay in this browser on this
        device, and clearing site data resets them.
      </p>
    </section>
  );
}

function CouponMessage({ status }: { status: CouponStatus }) {
  if (status.kind === "redeemed") {
    return (
      <p className="mt-2 flex items-start gap-1.5 text-xs leading-5 font-bold text-[#a7f3c4]">
        <Check aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
        Coupon redeemed: +{formatPoints(status.amount)} pts added to this
        device.
      </p>
    );
  }

  if (status.kind === "unknown" || status.kind === "error") {
    return (
      <p
        className="mt-2 text-xs leading-5 font-bold text-[#ffb3b8]"
        role="alert"
      >
        {status.kind === "error"
          ? "The coupon could not be saved on this device. Try again."
          : status.typedInKorean
            ? "That code has Korean letters. Switch the keyboard to English and type it again."
            : "That code doesn't match a coupon. Check it and try again."}
      </p>
    );
  }

  return null;
}

function RewardStatus({
  claimStatus,
  isClaimed,
  isLoaded,
}: {
  claimStatus: ClaimStatus;
  isClaimed: boolean;
  isLoaded: boolean;
}) {
  if (claimStatus === "error") {
    return (
      <p
        className="mt-2.5 text-xs leading-5 font-bold text-[#ffb3b8]"
        role="alert"
      >
        The reward could not be saved on this device. Try again.
      </p>
    );
  }

  return (
    <p className="mt-2.5 text-xs leading-5 font-medium text-[#d8ecff]/80">
      {!isLoaded
        ? "Checking today's reward."
        : claimStatus === "claimed" && isClaimed
          ? "Added to your points. Next one at midnight Korea time."
          : isClaimed
            ? "Claimed today. Next one at midnight Korea time."
            : "Ready now. New every day at midnight Korea time."}
    </p>
  );
}

function formatPoints(value: string) {
  return /^\d+$/.test(value) ? pointsFormatter.format(BigInt(value)) : value;
}
