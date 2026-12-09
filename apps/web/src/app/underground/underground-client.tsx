"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import {
  getUndergroundLocalSlipDecidedAt,
  type UndergroundLocalFightRecord,
  type UndergroundLocalView,
} from "@bk-games/shared/src/underground-local";

import { formatCompactPoints } from "@/lib/compact-points";
import {
  useOtherHeldWinnings,
  withoutHeldWinnings,
} from "@/lib/use-device-held-winnings";

import { FightCard } from "./fight-card";
import { HistoryView } from "./history-view";
import { LiveNight } from "./live-night";
import { ReplayDialog } from "./replay-dialog";
import { RosterView } from "./roster-view";
import { formatPoints } from "./underground-format";
import styles from "./underground.module.css";
import { useNow, useUnderground } from "./use-underground";

type Tab = "match" | "roster" | "history";

const tabs: { id: Tab; label: string }[] = [
  { id: "match", label: "매치" },
  { id: "roster", label: "파이터 40인" },
  { id: "history", label: "기록" },
];

// The cage ticks fast enough for punches only while it is on screen.
const arenaTickMs = 50;
const backgroundTickMs = 500;

// The wallet as the screen may show it: a winning slip is already paid on the
// device, but its payout appears only once the bout that decides it is over.
function getShownBalance(view: UndergroundLocalView, nowMs: number) {
  const slip = view.liveFight?.slip;

  if (!view.liveFight || slip?.status !== "WON") {
    return view.walletBalance;
  }

  const decidedAt = getUndergroundLocalSlipDecidedAt(view.liveFight);

  return decidedAt !== null && nowMs < decidedAt
    ? (BigInt(view.walletBalance) - BigInt(slip.payoutAmount)).toString()
    : view.walletBalance;
}

export function UndergroundClient() {
  const game = useUnderground();
  const [tab, setTab] = useState<Tab>("match");
  const [replay, setReplay] = useState<{
    fight: UndergroundLocalFightRecord;
    boutNo: number;
  } | null>(null);
  const view = game.data?.view ?? null;
  const live = view?.liveFight ?? null;
  const ticked = useNow(
    live ? (tab === "match" && !replay ? arenaTickMs : backgroundTickMs) : null,
  );
  const nowMs = Math.max(ticked ?? 0, view?.nowMs ?? 0);
  const otherHeld = useOtherHeldWinnings("underground");
  // Other games' winnings stay out of it too until their screens show them;
  // the slip box checks a slip against this balance.
  const balance =
    view && otherHeld
      ? withoutHeldWinnings(getShownBalance(view, nowMs), otherHeld)
      : null;
  const { dailyReward } = game;
  const isRewardClaimed = dailyReward.reward?.claimedToday ?? false;
  const openReplay = useCallback(
    (fight: UndergroundLocalFightRecord, boutNo: number) => {
      setReplay({ fight, boutNo });
    },
    [],
  );
  const closeReplay = useCallback(() => {
    setReplay(null);
  }, []);

  return (
    <main className={styles.page}>
      <div className={styles.shell}>
        <header className={`${styles.card} ${styles.header}`}>
          <div className={styles.brand}>
            <span className={styles.brandMark}>BK</span>
            <div>
              <h1 className={styles.brandTitle}>BK Underground</h1>
              <p className={styles.brandSub}>지하 격투장 · 하룻밤 다섯 경기</p>
            </div>
          </div>

          <nav aria-label="BK Underground 메뉴" className={styles.tabs}>
            {tabs.map((entry) => (
              <button
                aria-pressed={tab === entry.id}
                className={styles.tab}
                key={entry.id}
                onClick={() => setTab(entry.id)}
                type="button"
              >
                {entry.label}
                {entry.id === "match" && live ? (
                  <span aria-label="경기 중" className={styles.tabLive} />
                ) : null}
              </button>
            ))}
          </nav>

          <div className={styles.wallet}>
            <div className={styles.balance}>
              <span>보유 포인트</span>
              <strong
                title={
                  balance === null ? undefined : `${formatPoints(balance)}P`
                }
              >
                {balance === null ? "-" : `${formatCompactPoints(balance)}P`}
              </strong>
            </div>
            <button
              className={styles.rewardButton}
              disabled={!dailyReward.canClaim}
              onClick={() => {
                void dailyReward.claim();
              }}
              type="button"
            >
              {dailyReward.isClaiming
                ? "받는 중…"
                : isRewardClaimed
                  ? "오늘 보상 받음"
                  : dailyReward.reward
                    ? `오늘의 보상 +${formatPoints(dailyReward.reward.amount)}P`
                    : "오늘의 보상"}
            </button>
            <Link className={styles.homeLink} href="/">
              홈
            </Link>
          </div>
        </header>

        {game.error ? (
          <div className={styles.error} role="alert">
            <span>{game.error}</span>
            <button aria-label="닫기" onClick={game.clearError} type="button">
              ×
            </button>
          </div>
        ) : null}

        {!view || balance === null ? (
          <div className={`${styles.card} ${styles.loading}`}>
            지하 격투장 문을 여는 중…
          </div>
        ) : tab === "roster" ? (
          <RosterView standings={view.standings} />
        ) : tab === "history" ? (
          <HistoryView nights={game.data?.nights ?? []} onReplay={openReplay} />
        ) : live ? (
          <LiveNight
            fight={live}
            isBusy={game.isBusy}
            key={live.fightNo}
            nowMs={nowMs}
            onClose={() => {
              void game.close(live.fightNo);
            }}
            onReplay={(boutNo) => openReplay(live, boutNo)}
            onReveal={() => {
              void game.reveal(live.fightNo);
            }}
          />
        ) : view.nextFight ? (
          <FightCard
            balance={balance}
            fight={view.nextFight}
            isBusy={game.isBusy}
            key={view.nextFight.fightNo}
            lastFight={view.lastFight}
            onReplay={openReplay}
            onStart={(slip) => game.start(view.nextFight?.fightNo ?? 0, slip)}
            standings={view.standings}
          />
        ) : null}
      </div>

      {replay ? (
        <ReplayDialog
          boutNo={replay.boutNo}
          fight={replay.fight}
          key={`${replay.fight.fightNo}-${replay.boutNo}`}
          onClose={closeReplay}
        />
      ) : null}
    </main>
  );
}
