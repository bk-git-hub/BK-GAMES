"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import {
  bmxRoster,
  getBmxCadenceLength,
  getBmxLocalRevealAt,
  getBmxOdds,
  getBmxPlaybackTime,
  getBmxRider,
  replayBmxLocalRace,
  type BmxLocalRaceRecord,
  type BmxLocalReplay,
  type BmxLocalView,
} from "@bk-games/shared/src/bmx-local";

import { formatCompactPoints } from "@/lib/compact-points";
import {
  useOtherHeldWinnings,
  withoutHeldWinnings,
} from "@/lib/use-device-held-winnings";

import { getBmxAudio } from "./bmx-audio";
import { buildBmxFeed, getBmxLiveRows } from "./bmx-commentary";
import { BmxFeed } from "./bmx-feed";
import { bmxDisplayFont } from "./bmx-fonts";
import { BmxRiders } from "./bmx-riders";
import { BmxStage, type BmxRun } from "./bmx-stage";
import styles from "./bmx.module.css";
import { formatBmxPoints, useBmx, useClockUntil } from "./use-bmx";

// "all" stakes the whole wallet.
type Stake = "100" | "500" | "1000" | "all" | null;
type Phase = "idle" | "cadence" | "race" | "result";

const stakes: { value: Stake; label: string }[] = [
  { value: null, label: "구경만" },
  { value: "100", label: "100" },
  { value: "500", label: "500" },
  { value: "1000", label: "1,000" },
  { value: "all", label: "올인" },
];

// The rider rows and the commentary keep up with the race this often.
const domTickMs = 160;

// A race played back on screen is run again from its seed, frames and all;
// keep the last two so the screen does not run them again every update.
const replayCache = new Map<string, BmxLocalReplay | null>();

function getReplay(record: BmxLocalRaceRecord) {
  const key = `${record.commandId}:${record.seed}`;

  if (!replayCache.has(key)) {
    replayCache.set(key, replayBmxLocalRace(record));

    for (const oldKey of replayCache.keys()) {
      if (replayCache.size <= 2) break;
      replayCache.delete(oldKey);
    }
  }

  return replayCache.get(key) ?? null;
}

// The wallet as the screen may show it: a winning bet is already paid on the
// device, but its payout appears only once the race is over on screen.
function getShownBalance(view: BmxLocalView) {
  const bet = view.liveRace?.bet;

  return bet?.status === "WON"
    ? (BigInt(view.walletBalance) - BigInt(bet.payoutAmount)).toString()
    : view.walletBalance;
}

function getGoMs(run: BmxRun) {
  return (
    run.cadenceStartMs +
    getBmxCadenceLength(run.race.gateDelay, run.fast) * 1000
  );
}

function getRunPhase(run: BmxRun, nowMs: number): Exclude<Phase, "idle"> {
  if (run.skipped) return "result";

  const goMs = getGoMs(run);

  if (nowMs < goMs) return "cadence";

  return getBmxPlaybackTime(run.plan, (nowMs - goMs) / 1000) >= run.race.endT
    ? "result"
    : "race";
}

function getRunTime(run: BmxRun, nowMs: number) {
  if (run.skipped) return run.plan.end;

  return getBmxPlaybackTime(run.plan, (nowMs - getGoMs(run)) / 1000);
}

function formatOdds(tenths: number) {
  return `x${(tenths / 10).toFixed(1)}`;
}

function payoutFor(amount: bigint, tenths: number) {
  return (amount * BigInt(tenths)) / BigInt(10);
}

// The points a stake chip bets: going all in bets the whole balance a bet
// may spend, which leaves out winnings other games have yet to show.
function stakeAmount(stake: Stake, balance: string | null) {
  return stake === "all" ? balance : stake;
}

export function BmxClient() {
  const game = useBmx();
  const { view, dailyReward } = game;
  const otherHeld = useOtherHeldWinnings("bmx");
  // Races whose result came in before this page opened stay off the track.
  const [openedAtMs] = useState(() => Date.now());
  const [pick, setPick] = useState<number | null>(null);
  const [stake, setStake] = useState<Stake>("100");
  const [sound, setSound] = useState(false);
  const [replay, setReplay] = useState<{
    raceNo: number;
    startMs: number;
    skipped: boolean;
    count: number;
  } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // The race whose result the slip was changed after: the card then shows
  // the new slip instead of that result.
  const [slipEditedAfter, setSlipEditedAfter] = useState<number | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);

  const live = view?.liveRace ?? null;
  const last = view?.lastRace ?? null;
  const isReplay =
    !live && replay !== null && last !== null && last.raceNo === replay.raceNo;
  const record =
    live ??
    (last && (isReplay || getBmxLocalRevealAt(last) > openedAtMs)
      ? last
      : null);
  const playback = record ? getReplay(record) : null;
  const run: BmxRun | null =
    record && playback
      ? {
          race: playback.race,
          plan: playback.plan,
          raceNo: record.raceNo,
          pick: record.pick,
          bet:
            record.pick === null
              ? null
              : {
                  riderId: record.pick,
                  amount: Number(record.bet?.amount ?? 0),
                  payout: Number(record.bet?.payoutAmount ?? 0),
                  won: record.results[0]?.riderId === record.pick,
                },
          cadenceStartMs:
            isReplay && replay ? replay.startMs : Date.parse(record.lockedAt),
          fast: isReplay,
          skipped:
            isReplay && replay ? replay.skipped : record.revealedAt !== null,
          runId: record.raceNo * 1000 + (isReplay && replay ? replay.count : 0),
        }
      : null;

  const ticked = useClockUntil(
    run && !run.skipped ? getGoMs(run) + run.plan.endWall * 1000 + 100 : null,
    domTickMs,
  );
  const nowMs = Math.max(
    ticked ?? 0,
    view?.nowMs ?? 0,
    isReplay && replay ? replay.startMs : 0,
  );
  const phase: Phase = run
    ? getRunPhase(run, nowMs)
    : record
      ? live
        ? "race"
        : "result"
      : "idle";
  const isRacing = phase === "cadence" || phase === "race";
  const shownT = run && phase !== "cadence" ? getRunTime(run, nowMs) : 0;
  const liveRows =
    run && (phase === "race" || phase === "result")
      ? getBmxLiveRows(run.race, shownT)
      : null;
  const feed =
    run && (phase === "race" || phase === "result")
      ? buildBmxFeed(run.race, shownT, run.pick)
      : [];
  // Other games' winnings stay out of it too until their screens show them.
  const balance =
    view && otherHeld
      ? withoutHeldWinnings(getShownBalance(view), otherHeld)
      : null;
  const isRewardClaimed = dailyReward.reward?.claimedToday ?? false;
  const canReplay = last !== null && !isRacing && !live;
  const raceNo = record && phase !== "idle" ? record.raceNo : (view?.nextRaceNo ?? 1);
  const showsResult =
    phase === "result" && record !== null && slipEditedAfter !== record.raceNo;

  const editSlip = () => {
    if (phase === "result" && record) {
      setSlipEditedAfter(record.raceNo);
    }
  };

  const startRace = async () => {
    // Going all in waits until the spendable balance is known.
    if (!view || isRacing || (stake === "all" && balance === null)) return;

    if (sound) getBmxAudio().unlock();
    game.clearError();
    setNotice(null);
    setReplay(null);

    const response = await game.start(
      view.nextRaceNo,
      pick,
      stakeAmount(stake, balance),
    );

    if (response) {
      revealStage();
    }
  };

  const replayRace = () => {
    if (!last || !canReplay) return;

    if (!getReplay(last)) {
      setNotice("이 레이스는 이 기기에서 다시 볼 수 없어요.");
      return;
    }

    if (sound) getBmxAudio().unlock();
    game.clearError();
    setNotice(null);
    setSlipEditedAfter(null);
    setReplay((current) => ({
      raceNo: last.raceNo,
      startMs: Date.now(),
      skipped: false,
      count: (current?.count ?? 0) + 1,
    }));
    revealStage();
  };

  const skip = () => {
    if (!isRacing) return;

    if (isReplay) {
      setReplay((current) => (current ? { ...current, skipped: true } : current));
    } else if (live) {
      void game.reveal(live.raceNo);
    }
  };

  const toggleSound = () => {
    const next = !sound;
    const audio = getBmxAudio();

    if (next) audio.unlock();
    audio.setEnabled(next);
    setSound(next);
  };

  // On a phone the track sits above the controls: bring it into view.
  function revealStage() {
    const stage = stageRef.current;

    if (!stage) return;

    const box = stage.getBoundingClientRect();

    if (box.top < 0 || box.bottom > window.innerHeight) {
      stage.scrollIntoView({
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "auto"
          : "smooth",
        block: "start",
      });
    }
  }

  return (
    <main className={`${styles.page} ${bmxDisplayFont.variable}`}>
      <header className={styles.top}>
        <div className={styles.brand}>
          <span className={styles.mark}>BK</span>
          <div>
            <h1>BK BMX</h1>
            <p>
              <span className={styles.long}>BMX 레이스 · </span>8명 · 380m ·
              점프 4개 · 베름 3개
            </p>
          </div>
        </div>
        <div className={styles.wallet}>
          <span>보유 포인트</span>
          <strong
            title={balance === null ? undefined : formatBmxPoints(balance)}
          >
            {balance === null ? "-" : formatCompactPoints(balance)}
          </strong>
        </div>
        <div className={styles.topActions}>
          <button
            className={styles.reward}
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
                  ? `오늘의 보상 +${formatBmxPoints(dailyReward.reward.amount)}P`
                  : "오늘의 보상"}
          </button>
          <button
            aria-label="사운드"
            aria-pressed={sound}
            className={styles.sound}
            onClick={toggleSound}
            title="사운드"
            type="button"
          >
            <svg aria-hidden="true" viewBox="0 0 24 24">
              <path className={styles.speaker} d="M4 9.2h3.6L12.5 5v14l-4.9-4.2H4z" />
              {sound ? (
                <path d="M15.8 9a4.4 4.4 0 0 1 0 6M18.4 6.4a8.2 8.2 0 0 1 0 11.2" />
              ) : (
                <path d="M16.2 9.6l4.8 4.8M21 9.6l-4.8 4.8" />
              )}
            </svg>
          </button>
          <Link className={styles.home} href="/">
            홈
          </Link>
        </div>
      </header>

      <div className={styles.grid}>
        <div className={styles.stageArea} ref={stageRef}>
          <BmxStage
            idleLanes={last?.results ? lanesOf(last) : defaultLanes}
            idlePick={pick}
            run={run}
            sound={sound}
          />
        </div>

        <aside className={styles.side}>
          <section className={`${styles.card} ${styles.race}`}>
            <div className={styles.raceHead}>
              <h2>레이스 #{raceNo}</h2>
              <span
                className={`${styles.chip} ${
                  isRacing ? styles.chipLive : phase === "result" ? styles.chipDone : ""
                }`}
              >
                {phase === "idle"
                  ? "대기"
                  : phase === "cadence"
                    ? "게이트"
                    : phase === "race"
                      ? isReplay
                        ? "다시 보기"
                        : "진행 중"
                      : "결과"}
              </span>
            </div>

            <PickLine
              error={game.error ?? notice}
              isRacing={isRacing}
              isReplay={isReplay}
              pick={pick}
              record={record}
              showsResult={showsResult}
              stakePoints={stakeAmount(stake, balance)}
            />

            <div aria-label="베팅 금액" className={styles.stakes} role="group">
              {stakes.map((entry) => (
                <button
                  aria-pressed={stake === entry.value}
                  disabled={isRacing}
                  key={entry.label}
                  onClick={() => {
                    setStake(entry.value);
                    editSlip();
                  }}
                  type="button"
                >
                  {entry.label}
                </button>
              ))}
            </div>

            <button
              className={styles.go}
              disabled={!view || isRacing || game.isBusy}
              onClick={() => {
                void startRace();
              }}
              type="button"
            >
              {isRacing
                ? "레이스 진행 중"
                : phase === "result"
                  ? "다음 레이스 출발"
                  : "출발"}
            </button>

            <div className={styles.row2}>
              <button
                className={styles.ghost}
                disabled={!canReplay}
                onClick={replayRace}
                type="button"
              >
                다시 보기
              </button>
              <button
                className={styles.ghost}
                disabled={!isRacing}
                onClick={skip}
                type="button"
              >
                결과로 건너뛰기
              </button>
            </div>

            <p className={styles.seed}>
              {record && phase !== "idle"
                ? `시드 ${record.seed} · 출발 게이트 ${bmxRoster
                    .map((rider) => `#${rider.id}→${laneOf(record, rider.id)}`)
                    .join(" ")}`
                : "시드는 출발 버튼을 누른 뒤에 정해집니다."}
            </p>
          </section>

          <BmxRiders
            disabled={isRacing}
            live={liveRows}
            onPick={(id) => {
              setPick((current) => (current === id ? null : id));
              editSlip();
            }}
            pick={pick}
          />
        </aside>

        <div className={styles.feedArea}>
          <BmxFeed items={feed} />
        </div>
      </div>

      <p className={styles.foot}>
        포인트는 이 기기에만 있는 무료 포인트이며 다른 무엇으로도 바뀌지
        않습니다. 같은 시드는 언제나 같은 레이스를 만듭니다.
      </p>
    </main>
  );
}

const defaultLanes = bmxRoster.map((rider) => rider.id);

function laneOf(record: BmxLocalRaceRecord, riderId: number) {
  return record.results.find((result) => result.riderId === riderId)?.lane ?? 0;
}

function lanesOf(record: BmxLocalRaceRecord) {
  return bmxRoster.map((rider) => laneOf(record, rider.id) || rider.id);
}

function PickLine({
  error,
  isRacing,
  isReplay,
  pick,
  record,
  showsResult,
  stakePoints,
}: {
  error: string | null;
  isRacing: boolean;
  isReplay: boolean;
  pick: number | null;
  record: BmxLocalRaceRecord | null;
  // The race's result, until the slip is changed after it.
  showsResult: boolean;
  // The points the chosen stake would bet; null to watch.
  stakePoints: string | null;
}) {
  if (error) {
    return (
      <div className={styles.pickLine} role="alert">
        {error}
      </div>
    );
  }

  if (showsResult && record?.pick) {
    const rider = getBmxRider(record.pick);
    const result = record.results.find((entry) => entry.riderId === record.pick);
    const won = record.results[0]?.riderId === record.pick;
    const amount = BigInt(record.bet?.amount ?? 0);
    const odds = record.bet?.odds ?? getBmxOdds(record.pick) ?? 0;
    const place = !result ? "-" : result.status === "dnf" ? "DNF" : `${result.place}위`;

    return (
      <div className={styles.pickLine} role="status">
        <b>
          #{rider?.id} {rider?.name}
        </b>{" "}
        {place} ·{" "}
        <span className={won ? styles.win : styles.lose}>
          {won
            ? amount
              ? `적중! +${formatCompactPoints(record.bet?.payoutAmount ?? "0")}P (${formatOdds(odds)})`
              : "적중!"
            : amount
              ? `낙첨 -${formatCompactPoints(amount)}P`
              : "아쉽네요"}
        </span>
        {isReplay ? " (다시 보기)" : null}
      </div>
    );
  }

  const shownPick = isRacing && record ? (record.pick ?? pick) : pick;

  if (shownPick === null) {
    return (
      <div className={styles.pickLine}>
        라이더를 골라 단승 베팅을 걸어 보세요. 고르지 않으면 구경만 합니다.
      </div>
    );
  }

  const rider = getBmxRider(shownPick);
  const odds = getBmxOdds(shownPick) ?? 0;
  const amount = BigInt(
    (isRacing && record ? record.bet?.amount : stakePoints) ?? 0,
  );

  return (
    <div className={styles.pickLine}>
      <b>
        #{rider?.id} {rider?.name}
      </b>
      {` 단승 · ${formatOdds(odds)}${
        amount
          ? ` · ${formatCompactPoints(amount)}P → ${formatCompactPoints(payoutFor(amount, odds))}P`
          : " · 구경만"
      }`}
    </div>
  );
}
