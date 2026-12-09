"use client";

import Link from "next/link";
import { useRef, useState, type ReactNode } from "react";
import {
  getSlalomLocalRevealAt,
  getSlalomOdds,
  getSlalomPayout,
  getSlalomSignalLength,
  replaySlalomLocalRace,
  roundSlalomTime,
  slalomEngineVersion,
  slalomPlaybackRules,
  slalomSides,
  type SlalomLocalLiveRace,
  type SlalomLocalRaceRecord,
  type SlalomLocalRecent,
  type SlalomLocalReplay,
  type SlalomSide,
} from "@bk-games/shared/src/slalom-local";

import { loadLocalSlalomReplay } from "@/lib/bk-slalom-local";
import { formatCompactPoints } from "@/lib/compact-points";
import {
  useOtherHeldWinnings,
  withoutHeldWinnings,
} from "@/lib/use-device-held-winnings";
import { getSlalomAudio } from "./slalom-audio";
import {
  buildSlalomFeed,
  describeSlalomLoss,
  describeSlalomWin,
  slalomSideNames,
} from "./slalom-commentary";
import { SlalomFeed } from "./slalom-feed";
import { slalomDisplayFont } from "./slalom-fonts";
import {
  SlalomStage,
  getSlalomRunRevealMs,
  getSlalomRunTime,
  type SlalomRun,
} from "./slalom-stage";
import styles from "./slalom.module.css";
import { formatSlalomPoints, useClockUntil, useSlalom } from "./use-slalom";

// "all" stakes the whole balance a bet may spend.
type Stake = "100" | "500" | "1000" | "all" | null;
type Phase = "idle" | "signal" | "race" | "result";

const stakes: { value: Stake; label: string }[] = [
  { value: null, label: "구경만" },
  { value: "100", label: "100" },
  { value: "500", label: "500" },
  { value: "1000", label: "1,000" },
  { value: "all", label: "올인" },
];

const courses: Record<SlalomSide, string> = {
  RED: "왼쪽 코스",
  BLUE: "오른쪽 코스",
};

const sideClass: Record<SlalomSide, string | undefined> = {
  RED: styles.red,
  BLUE: styles.blue,
};

// The odds on either side: x1.97.
const odds = getSlalomOdds();
const oddsText = `×${(odds / 100).toFixed(2)}`;

// The race card and the commentary keep up with the race this often; the
// course feed runs on its own animation frames.
const domTickMs = 160;

// 사진 판독 다시 보기 joins the replay this long (wall seconds) before the
// photo finish's slow motion, so the run to the line plays before the photo.
const PHOTO_REPLAY_LEAD = 2.5;

// A race played back on screen is run again from its seed, frames and all;
// keep the last two so the screen does not run them again every update.
const replayCache = new Map<string, SlalomLocalReplay | null>();

// The full race of the race on screen (whose result the view holds back, so
// it is read from the stored record) or of the last race.
function getReplay(record: SlalomLocalLiveRace | SlalomLocalRaceRecord) {
  const key = `${record.commandId}:${record.seed}`;

  if (!replayCache.has(key)) {
    replayCache.set(
      key,
      "result" in record
        ? replaySlalomLocalRace(record)
        : loadLocalSlalomReplay(record.raceNo),
    );

    for (const oldKey of replayCache.keys()) {
      if (replayCache.size <= 2) break;
      replayCache.delete(oldKey);
    }
  }

  return replayCache.get(key) ?? null;
}

// Whether a stored race went to the photo-finish review, read from its
// record alone so that offering 사진 판독 다시 보기 runs no race: the
// playback plan's rule (decided at the line, both riders with a time, by
// less than reviewGap), for a race this engine still replays.
function wentToPhotoReview(record: SlalomLocalRaceRecord) {
  const { decidedBy, times } = record.result;

  return (
    record.engineVersion === slalomEngineVersion &&
    decidedBy === "finish" &&
    times.RED !== null &&
    times.BLUE !== null &&
    roundSlalomTime(Math.abs(times.RED - times.BLUE)) <
      slalomPlaybackRules.reviewGap
  );
}

function getRunPhase(run: SlalomRun, nowMs: number): Exclude<Phase, "idle"> {
  if (run.skipped) return "result";
  if (nowMs < run.goMs) return "signal";

  return nowMs >= getSlalomRunRevealMs(run) ? "result" : "race";
}

function payoutFor(amount: string) {
  return getSlalomPayout(BigInt(amount)).toString();
}

// The points a stake chip bets: going all in bets the whole balance a bet
// may spend, which leaves out winnings other games have yet to show.
function stakeAmount(stake: Stake, balance: string | null) {
  return stake === "all" ? balance : stake;
}

// The chip a race's bet was made with: any amount off the chips was all in.
function chipFor(amount: string | null): Stake {
  if (amount === null) return null;

  return stakes.some((entry) => entry.value === amount)
    ? (amount as Stake)
    : "all";
}

export function SlalomClient() {
  const game = useSlalom();
  const { view, dailyReward } = game;
  const otherHeld = useOtherHeldWinnings("slalom");
  // The view's balance leaves out the winnings of the race on screen; other
  // games' winnings stay out of it too until their screens show them.
  const balance =
    view && otherHeld
      ? withoutHeldWinnings(view.walletBalance, otherHeld)
      : null;
  // Races whose result came in before this page opened stay off the course.
  const [openedAtMs] = useState(() => Date.now());
  const [pick, setPick] = useState<SlalomSide | null>(null);
  const [stake, setStake] = useState<Stake>("100");
  const [sound, setSound] = useState(false);
  const [replay, setReplay] = useState<{
    raceNo: number;
    startMs: number;
    skipped: boolean;
    count: number;
    // Wall seconds after the gates open the replay joins at: 0 for the whole
    // race after a short signal, later for 사진 판독 다시 보기.
    from: number;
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
  // The last race stays on the course when its result came in on this page
  // (or the player is watching it again).
  const shownLast =
    last && (isReplay || getSlalomLocalRevealAt(last) > openedAtMs)
      ? last
      : null;
  const record = live ?? shownLast;
  // The race on the card with its result, once the result is in.
  const finished = live ? null : shownLast;
  const playback = record ? getReplay(record) : null;
  const replayRun = isReplay ? replay : null;
  // A replay opens the gates after its short signal, or, joining later, was
  // under way that long already.
  const replaySignalMs = getSlalomSignalLength(true) * 1000;
  const replayGoMs = replayRun
    ? replayRun.from > 0
      ? replayRun.startMs - replayRun.from * 1000
      : replayRun.startMs + replaySignalMs
    : 0;
  const run: SlalomRun | null =
    record && playback
      ? {
          race: playback.race,
          plan: playback.plan,
          raceNo: record.raceNo,
          pick: record.pick,
          amount: record.bet?.amount ?? "0",
          signalStartMs: replayRun
            ? replayGoMs - replaySignalMs
            : Date.parse(record.lockedAt),
          goMs: replayRun ? replayGoMs : Date.parse(record.startedAt),
          replay: replayRun !== null,
          skipped: replayRun ? replayRun.skipped : record.revealedAt !== null,
          runId: record.raceNo * 1000 + (replayRun ? replayRun.count : 0),
        }
      : null;

  const ticked = useClockUntil(
    // Through the replay, and a photo-finish review after it.
    run && !run.skipped
      ? run.goMs +
          Math.max(run.plan.endWall, run.plan.decidedWall) * 1000 +
          100
      : null,
    domTickMs,
    // A replay's result reaches the card as the stage shows FINISH; a live
    // race's comes with the device's reveal (see useSlalom).
    run && run.replay && !run.skipped ? getSlalomRunRevealMs(run) : null,
  );
  const nowMs = Math.max(
    ticked ?? 0,
    view?.nowMs ?? 0,
    replayRun ? replayRun.startMs : 0,
  );
  const phase: Phase = run
    ? getRunPhase(run, nowMs)
    : record
      ? live
        ? "race"
        : "result"
      : "idle";
  const isRacing = phase === "signal" || phase === "race";
  const shownT = run && phase !== "signal" ? getSlalomRunTime(run, nowMs) : 0;
  // A race that goes to the photo-finish review reads to 1/1000 s once its
  // result is in, as the photo did, and the review keeps both finish lines
  // back until then.
  const photoReview = run !== null && run.plan.reviewWall !== null;
  const feed =
    run && (phase === "race" || phase === "result")
      ? buildSlalomFeed(run.race, shownT, {
          photoReview,
          holdFinishes: photoReview && phase !== "result",
        })
      : [];
  const isRewardClaimed = dailyReward.reward?.claimedToday ?? false;
  const canReplay = last !== null && !isRacing && !live;
  // 사진 판독 다시 보기, for a last race that went to the photo-finish
  // review, offered only once its result is in: shown while a race runs, it
  // would tell that race goes to the photo.
  const canReplayPhoto = canReplay && last !== null && wentToPhotoReview(last);
  const raceNo =
    record && phase !== "idle" ? record.raceNo : (view?.nextRaceNo ?? 1);
  const showsResult =
    phase === "result" &&
    finished !== null &&
    slipEditedAfter !== finished.raceNo;
  // While a race runs, the card shows the slip it was started with.
  const shownPick = isRacing && record ? record.pick : pick;
  const racingBet = isRacing && record && record.pick !== null;
  const shownStake: Stake = racingBet
    ? chipFor(record.bet?.amount ?? null)
    : stake;
  const shownAmount = racingBet
    ? (record.bet?.amount ?? null)
    : stakeAmount(stake, balance);
  const winner = showsResult && finished ? finished.result.winner : null;

  // A change to the slip: the card shows the new slip instead of the last
  // result, and an alert about an earlier start no longer applies to it.
  const editSlip = () => {
    game.clearError();
    setNotice(null);

    if (phase === "result" && finished) {
      setSlipEditedAfter(finished.raceNo);
    }
  };

  const startRace = async () => {
    // Going all in waits until the spendable balance is known.
    if (!view || isRacing || live || (stake === "all" && balance === null)) {
      return;
    }

    if (sound) getSlalomAudio().unlock();
    game.clearError();
    setNotice(null);

    const response = await game.start(
      view.nextRaceNo,
      pick,
      stakeAmount(stake, balance),
    );

    if (response) {
      // Only once the new race is on the card: cleared before the start is
      // saved, the card would flash the last result (or, after a replay, the
      // race before it) in the meantime.
      setReplay(null);
      setSlipEditedAfter(null);
      revealStage();
    }
  };

  const replayRace = () => {
    if (!last || !canReplay) return;

    if (!getReplay(last)) {
      setNotice("이 레이스는 이 기기에서 다시 볼 수 없어요.");
      return;
    }

    if (sound) getSlalomAudio().unlock();
    game.clearError();
    setNotice(null);
    setSlipEditedAfter(null);
    setReplay((current) => ({
      raceNo: last.raceNo,
      startMs: Date.now(),
      skipped: false,
      count: (current?.count ?? 0) + 1,
      from: 0,
    }));
    revealStage();
  };

  // The finish of the last race again, from just before its photo-finish
  // slow motion, then the frame-by-frame photo and the result, as it played.
  const replayPhoto = () => {
    if (!last || !canReplay) return;

    const lastRun = getReplay(last);

    if (!lastRun || lastRun.plan.reviewWall === null) {
      setNotice("이 레이스는 이 기기에서 사진 판독을 다시 볼 수 없어요.");
      return;
    }

    const { plan } = lastRun;

    if (sound) getSlalomAudio().unlock();
    game.clearError();
    setNotice(null);
    setSlipEditedAfter(null);
    setReplay((current) => ({
      raceNo: last.raceNo,
      startMs: Date.now(),
      skipped: false,
      count: (current?.count ?? 0) + 1,
      from: Math.max(
        0,
        (plan.photoWall ?? plan.reviewWall ?? 0) - PHOTO_REPLAY_LEAD,
      ),
    }));
    revealStage();
  };

  const skip = () => {
    if (!isRacing) return;

    if (isReplay) {
      setReplay((current) =>
        current ? { ...current, skipped: true } : current,
      );
    } else if (live) {
      void game.reveal(live.raceNo);
    }
  };

  const toggleSound = () => {
    const next = !sound;
    const audio = getSlalomAudio();

    if (next) audio.unlock();
    audio.setEnabled(next);
    setSound(next);
  };

  // On a phone the course sits above the controls: bring it into view.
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
    <main className={`${styles.page} ${slalomDisplayFont.variable}`}>
      <header className={styles.top}>
        <div className={styles.brand}>
          <span className={styles.mark}>BK</span>
          <div>
            <h1>BK Slalom</h1>
            <p>스노보드 평행대회전</p>
          </div>
        </div>
        <div className={styles.wallet}>
          <span>보유 포인트</span>
          <strong
            title={
              balance !== null ? `${formatSlalomPoints(balance)}P` : undefined
            }
          >
            {balance !== null ? formatCompactPoints(balance) : "-"}
            {balance !== null ? <small>P</small> : null}
          </strong>
        </div>
        <div className={styles.topActions}>
          <button
            className={styles.reward}
            disabled={!dailyReward.canClaim}
            onClick={() => {
              // A start refused for want of points can go ahead now.
              game.clearError();
              void dailyReward.claim();
            }}
            type="button"
          >
            {dailyReward.isClaiming
              ? "받는 중…"
              : isRewardClaimed
                ? "오늘 보상 받음"
                : dailyReward.reward
                  ? `오늘의 보상 +${formatSlalomPoints(dailyReward.reward.amount)}P`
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
              <path
                className={styles.speaker}
                d="M4 9.2h3.6L12.5 5v14l-4.9-4.2H4z"
              />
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
          <SlalomStage idlePick={pick} run={run} sound={sound} />
        </div>

        <div className={styles.side}>
          <section className={`${styles.card} ${styles.race}`}>
            <div className={styles.raceHead}>
              <h2>레이스 #{raceNo}</h2>
              <span
                className={`${styles.pill} ${
                  phase === "result"
                    ? styles.pillDone
                    : isReplay && isRacing
                      ? styles.pillReplay
                      : phase === "signal"
                        ? styles.pillSignal
                        : phase === "race"
                          ? styles.pillLive
                          : ""
                }`}
              >
                {phase === "idle"
                  ? "대기"
                  : phase === "result"
                    ? "결과"
                    : isReplay
                      ? "다시 보기"
                      : phase === "signal"
                        ? "출발 신호"
                        : "진행 중"}
              </span>
            </div>

            <div aria-label="쪽 고르기" className={styles.sides} role="group">
              {slalomSides.map((side) => (
                <button
                  aria-pressed={shownPick === side}
                  className={`${styles.sideButton} ${sideClass[side]}`}
                  disabled={isRacing}
                  key={side}
                  onClick={() => {
                    setPick((current) => (current === side ? null : side));
                    editSlip();
                  }}
                  type="button"
                >
                  <span aria-hidden="true" className={styles.sideFlag} />
                  <span className={styles.sideName}>
                    {slalomSideNames[side]}
                  </span>
                  <span aria-hidden="true" className={styles.sideMark} />
                  <span className={styles.sideFoot}>
                    <span className={styles.sideOdds}>{oddsText}</span>
                    <span className={styles.sideCourse}>{courses[side]}</span>
                  </span>
                  {winner === side ? (
                    <span className={styles.sideWon}>우승</span>
                  ) : null}
                </button>
              ))}
            </div>

            <div aria-label="베팅 금액" className={styles.stakes} role="group">
              {stakes.map((entry) => (
                <button
                  aria-pressed={shownStake === entry.value}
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

            <SlipLine
              error={game.error ?? notice}
              finished={showsResult ? finished : null}
              isReplay={isReplay}
              photoReview={photoReview}
              amount={shownAmount}
              pick={shownPick}
            />

            <button
              className={styles.go}
              disabled={!view || isRacing || live !== null || game.isBusy}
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
              {canReplayPhoto ? (
                <button
                  className={`${styles.ghost} ${styles.photoAgain}`}
                  onClick={replayPhoto}
                  type="button"
                >
                  <span aria-hidden="true" className={styles.photoAgainIcon} />
                  사진 판독 다시 보기
                </button>
              ) : null}
            </div>

            <p className={styles.seed}>
              {record && phase !== "idle" ? (
                <>
                  시드 <b>{record.seed}</b>
                </>
              ) : (
                "시드는 출발 버튼을 누른 뒤에 정해집니다."
              )}
            </p>
          </section>

          <RecentStrip recent={view?.recent ?? null} />
        </div>

        <div className={styles.feedArea}>
          <SlalomFeed items={feed} />
        </div>
      </div>

      <p className={styles.foot}>
        포인트는 이 기기에만 있는 무료 포인트이며 다른 무엇으로도 바뀌지
        않습니다. 같은 시드는 언제나 같은 레이스를 만듭니다.
      </p>
    </main>
  );
}

// The line under the amount chips: what the slip pays, the race's result
// once it is in, or why a start was refused.
function SlipLine({
  amount: stake,
  error,
  finished,
  isReplay,
  photoReview,
  pick,
}: {
  // The points the slip bets; null to watch.
  amount: string | null;
  error: string | null;
  // The race whose result the card shows.
  finished: SlalomLocalRaceRecord | null;
  isReplay: boolean;
  // That race went to the photo-finish review: its gap reads to 1/1000 s.
  photoReview: boolean;
  pick: SlalomSide | null;
}) {
  if (error) {
    return (
      <div className={`${styles.payout} ${styles.payoutAlert}`} role="alert">
        <p>
          <span>{error}</span>
        </p>
      </div>
    );
  }

  if (finished) {
    const { result } = finished;
    const backed = finished.pick;
    const won = backed !== null && backed === result.winner;
    const amount = finished.bet?.amount ?? null;
    const again = isReplay ? " · 다시 보기" : "";
    let title: ReactNode;
    let sub: string;
    let tone: string | undefined;

    if (backed === null) {
      title = `${slalomSideNames[result.winner]} 우승`;
      sub = `관전 · ${describeSlalomWin(result, photoReview)}`;
      tone = styles.bannerPlain;
    } else if (amount !== null) {
      const payout = finished.bet?.payout ?? payoutFor(amount);
      const profit = BigInt(payout) - BigInt(amount);

      title = won ? (
        <>
          적중! <b>+{formatCompactPoints(profit)}P</b>
        </>
      ) : (
        <>
          낙첨 <b>−{formatCompactPoints(amount)}P</b>
        </>
      );
      sub = won
        ? `받은 포인트 ${formatCompactPoints(payout)}P · ${describeSlalomWin(result, photoReview)}`
        : describeSlalomLoss(result, backed, photoReview);
      tone = won ? styles.bannerWin : styles.bannerLose;
    } else {
      title = won ? "적중!" : "아쉽네요";
      sub = won
        ? "구경만 · 포인트는 그대로예요"
        : `구경만 · ${describeSlalomLoss(result, backed, photoReview)}`;
      tone = won ? styles.bannerWin : styles.bannerLose;
    }

    return (
      <div className={`${styles.banner} ${tone ?? ""}`} role="status">
        <strong>{title}</strong>
        <small>
          {sub}
          {again}
        </small>
        <span className={`${styles.won} ${sideClass[result.winner]}`}>
          <b>{result.winner}</b>
          <small>우승</small>
        </span>
      </div>
    );
  }

  if (pick === null) {
    return (
      <div className={`${styles.payout} ${styles.payoutMuted}`}>
        <p>
          <span>레드나 블루를 골라 보세요</span>
          <small>고르지 않으면 관전만 합니다</small>
        </p>
        <span className={styles.payoutTag}>관전</span>
      </div>
    );
  }

  const sideName = <em className={sideClass[pick]}>{slalomSideNames[pick]}</em>;

  if (stake === null) {
    return (
      <div className={`${styles.payout} ${styles.payoutMuted}`}>
        <p>
          <span>{sideName} 구경만</span>
          <small>포인트는 움직이지 않아요</small>
        </p>
        <b>
          0<small>P</small>
        </b>
      </div>
    );
  }

  return (
    <div className={styles.payout}>
      <p>
        <span>받을 포인트</span>
        <small>
          {sideName} · {formatCompactPoints(stake)}P × {(odds / 100).toFixed(2)}
        </small>
      </p>
      <b>
        {formatCompactPoints(payoutFor(stake))}
        <small>P</small>
      </b>
    </div>
  );
}

// The latest 20 races whose result is in, as dots (the newest on the
// right), the wins on each side, and the side on a run.
function RecentStrip({ recent }: { recent: SlalomLocalRecent | null }) {
  const slots = 20;
  const races = recent?.races.slice(-slots) ?? [];
  const empty = slots - races.length;
  const streak = recent?.streak ?? null;
  const underline = streak ? Math.min(streak.count, races.length) : 0;

  return (
    <section className={`${styles.card} ${styles.recent}`}>
      <header className={styles.cardHead}>
        <h2>최근 결과</h2>
        <small>
          {races.length === 0
            ? "아직 결과가 없어요"
            : `${races.length}레이스 · 레드 ${recent?.counts.RED ?? 0} · 블루 ${recent?.counts.BLUE ?? 0}`}
        </small>
      </header>
      <div
        aria-label={
          races.length === 0
            ? "아직 결과가 없어요"
            : `최근 ${races.length}레이스 승자, 오른쪽이 최신: ${races
                .map((race) => slalomSideNames[race.winner])
                .join(", ")}`
        }
        className={styles.dots}
        role="img"
      >
        {Array.from({ length: empty }, (_, index) => (
          <i className={styles.dotEmpty} key={`empty-${index}`} />
        ))}
        {races.map((race, index) => (
          <i
            className={`${sideClass[race.winner]} ${
              index === races.length - 1 ? styles.dotNew : ""
            }`}
            key={race.raceNo}
          />
        ))}
        {streak && underline > 0 ? (
          <b
            className={`${styles.streakBar} ${sideClass[streak.side]}`}
            style={{
              gridColumn: `${slots + 1 - underline} / span ${underline}`,
            }}
          />
        ) : null}
      </div>
      <div className={styles.axis}>
        <span>{slots}레이스 전</span>
        <span>최신</span>
      </div>
      <div className={styles.recentFoot}>
        {streak ? (
          <span className={`${styles.streak} ${sideClass[streak.side]}`}>
            {slalomSideNames[streak.side]} {streak.count}연승 중
          </span>
        ) : null}
        <p className={styles.note}>
          <i aria-hidden="true" className={styles.infoIcon} />
          레이스마다 50:50이에요
        </p>
      </div>
    </section>
  );
}
