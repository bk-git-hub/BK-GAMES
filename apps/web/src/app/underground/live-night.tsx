"use client";

import { useEffect, useState } from "react";
import {
  getUndergroundLocalRevealAt,
  getUndergroundLocalSlipDecidedAt,
  getUndergroundPayout,
  undergroundUpsetOdds,
  type UndergroundCorner,
  type UndergroundLocalBoutRecord,
  type UndergroundLocalFightRecord,
  type UndergroundLocalPick,
} from "@bk-games/shared/src/underground-local";

import { Arena } from "./arena";
import { getUndergroundBoutFrame } from "./bout-playback";
import { getUndergroundReplay } from "./bout-replays";
import { Flag, getUndergroundProfile, RingName } from "./fighter-bits";
import {
  formatBoutLabel,
  formatClock,
  formatMethod,
  formatOdds,
  formatPoints,
  formatShortMethod,
} from "./underground-format";
import styles from "./underground.module.css";

// The night on screen: five bouts at once, replayed from the seed that
// settled them. Each ring shows its result only once its replay reaches the
// end, and the slip shows its outcome only once the bout that decides it is
// over; the player may cut the replay short and see everything at once.

type BoutState = {
  boutNo: number;
  bout: UndergroundLocalBoutRecord;
  ended: boolean;
  status: string;
};

function pickState(pick: UndergroundLocalPick, state: BoutState, t: number) {
  if (state.ended) {
    return pick.hit
      ? { label: "적중", className: styles.pickHit }
      : { label: "실패", className: styles.pickMiss };
  }

  return t < 0
    ? { label: "대기", className: styles.pickLive }
    : { label: "LIVE", className: styles.pickLive };
}

function cornerName(
  bout: UndergroundLocalBoutRecord,
  corner: UndergroundCorner,
) {
  return getUndergroundProfile(corner === "RED" ? bout.red : bout.blue);
}

export function LiveNight({
  fight,
  nowMs,
  isBusy,
  onReveal,
  onClose,
  onReplay,
}: {
  fight: UndergroundLocalFightRecord;
  nowMs: number;
  isBusy: boolean;
  onReveal: () => void;
  onClose: () => void;
  onReplay: (boutNo: number) => void;
}) {
  const slip = fight.slip;
  const [selected, setSelected] = useState(slip?.picks[0]?.boutNo ?? 1);

  // A slip is placed from the bottom of the card; the night opens at the top.
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);
  const t = nowMs - Date.parse(fight.startedAt);
  const revealAt = getUndergroundLocalRevealAt(fight);
  const isRevealed = nowMs >= revealAt;
  const states: BoutState[] = fight.bouts.map((bout, index) => {
    const boutNo = index + 1;
    const ended = isRevealed || t >= bout.result.atMs;
    let status = "입장 중";

    if (ended) {
      status = formatShortMethod(bout.result);
    } else if (t >= 0) {
      const replay = getUndergroundReplay(fight, boutNo);
      const frame = replay ? getUndergroundBoutFrame(replay, t) : null;

      status = frame
        ? frame.stage === "BREAK"
          ? `${frame.round}R 종료`
          : `${frame.round}R ${formatClock(frame.remainingMs)}`
        : "LIVE";
    }

    return { boutNo, bout, ended, status };
  });
  const current = states[selected - 1] ?? states[0];

  if (!current) {
    return null;
  }

  const replay = getUndergroundReplay(fight, current.boutNo);
  const red = getUndergroundProfile(current.bout.red);
  const blue = getUndergroundProfile(current.bout.blue);
  const nextLive =
    !isRevealed && current.ended
      ? (states.find(
          (state) =>
            !state.ended &&
            slip?.picks.some((pick) => pick.boutNo === state.boutNo),
        ) ?? states.find((state) => !state.ended))
      : undefined;
  const decidedAt = getUndergroundLocalSlipDecidedAt(fight);
  const isDecided = decidedAt !== null && nowMs >= decidedAt;
  const potential = slip
    ? getUndergroundPayout(
        BigInt(slip.amount),
        slip.picks.map((pick) => pick.odds),
      ).toString()
    : "0";
  const closesInSeconds = Math.max(
    0,
    Math.ceil((Date.parse(fight.endsAt) - nowMs) / 1000),
  );

  return (
    <div className={styles.grid}>
      <div className={styles.column}>
        <div className={styles.rings} role="group" aria-label="링 선택">
          {states.map((state) => {
            const pick = slip?.picks.find(
              (entry) => entry.boutNo === state.boutNo,
            );
            const mark = pick ? pickState(pick, state, t) : null;
            const winner = state.ended ? state.bout.result.winner : null;

            return (
              <button
                aria-pressed={state.boutNo === current.boutNo}
                className={styles.ring}
                key={state.boutNo}
                onClick={() => setSelected(state.boutNo)}
                type="button"
              >
                <span className={styles.ringTop}>
                  <span>{formatBoutLabel(state.boutNo)}</span>
                  {mark ? (
                    <span className={`${styles.pickMark} ${mark.className}`}>
                      {mark.label}
                    </span>
                  ) : null}
                </span>
                <span className={styles.ringNames}>
                  {(["RED", "BLUE"] as const).map((corner) => {
                    const fighter = cornerName(state.bout, corner);

                    return (
                      <span
                        className={
                          winner === corner ? styles.ringWinner : undefined
                        }
                        key={corner}
                      >
                        <Flag country={fighter.country} />
                        {fighter.ringName}
                        {pick?.corner === corner ? " ✓" : ""}
                      </span>
                    );
                  })}
                </span>
                <span className={styles.ringStatus}>
                  {!state.ended && t >= 0 ? (
                    <span className={styles.tabLive} aria-hidden="true" />
                  ) : null}{" "}
                  {state.status}
                </span>
              </button>
            );
          })}
        </div>

        {nextLive ? (
          <div className={styles.nextRing}>
            <span>이 경기는 끝났어요. 다른 링은 아직 싸우는 중!</span>
            <button
              className={`${styles.smallButton} ${styles.smallButtonDark}`}
              onClick={() => setSelected(nextLive.boutNo)}
              type="button"
            >
              {formatBoutLabel(nextLive.boutNo)} 보기 →
            </button>
          </div>
        ) : null}

        {replay ? (
          <Arena
            blue={blue}
            bout={replay}
            red={red}
            t={isRevealed ? Math.max(t, current.bout.result.atMs) : t}
            title={`FIGHT #${fight.fightNo} · ${formatBoutLabel(current.boutNo)}`}
          />
        ) : (
          <div className={`${styles.card} ${styles.panel}`}>
            <p className={styles.hint}>
              이 경기는 지금 엔진으로 다시 그릴 수 없어서 결과만 보여드려요.
            </p>
          </div>
        )}

        {isRevealed ? (
          <section className={`${styles.card} ${styles.results}`}>
            <div className={styles.resultsHead}>
              <h2>FIGHT #{fight.fightNo} 결과</h2>
              <span className={styles.resultsNext}>
                <span className={styles.hint}>
                  {closesInSeconds}초 뒤 다음 대진이 열려요
                </span>
                <button
                  className={`${styles.smallButton} ${styles.smallButtonDark}`}
                  disabled={isBusy}
                  onClick={onClose}
                  type="button"
                >
                  다음 경기로
                </button>
              </span>
            </div>
            <ResultRows fight={fight} onReplay={onReplay} />
          </section>
        ) : null}
      </div>

      <aside className={styles.side}>
        <section className={`${styles.card} ${styles.panel}`}>
          <h2 className={styles.panelTitle}>
            내 슬립 <small>FIGHT #{fight.fightNo}</small>
          </h2>
          {slip ? (
            <>
              {isDecided ? (
                slip.status === "WON" ? (
                  <div
                    className={`${styles.slipBanner} ${styles.slipBannerWon}`}
                  >
                    <span>전부 적중!</span>
                    <strong>+{formatPoints(slip.payoutAmount)}P</strong>
                  </div>
                ) : (
                  <div
                    className={`${styles.slipBanner} ${styles.slipBannerLost}`}
                  >
                    <span>아쉽게 빗나갔어요</span>
                    <strong>-{formatPoints(slip.amount)}P</strong>
                  </div>
                )
              ) : (
                <div
                  className={`${styles.slipBanner} ${styles.slipBannerLive}`}
                >
                  <span>모두 맞히면</span>
                  <strong>{formatPoints(potential)}P</strong>
                </div>
              )}
              <ul className={styles.trackerList}>
                {slip.picks.map((pick) => {
                  const state = states[pick.boutNo - 1];

                  if (!state) {
                    return null;
                  }

                  const fighter = cornerName(state.bout, pick.corner);
                  const mark = pickState(pick, state, t);

                  return (
                    <li
                      className={`${styles.trackerRow} ${pick.corner === "RED" ? styles.slipPickRed : styles.slipPickBlue}`}
                      key={pick.boutNo}
                    >
                      <span className={styles.slipPickName}>
                        <small>{formatBoutLabel(pick.boutNo)}</small>
                        <RingName
                          className={styles.trackerName}
                          fighter={fighter}
                        />
                      </span>
                      <span>{formatOdds(pick.odds)}</span>
                      <span
                        className={`${styles.trackerState} ${mark.className}`}
                      >
                        {mark.label}
                      </span>
                    </li>
                  );
                })}
              </ul>
              <div className={styles.totals}>
                <div>
                  <span>건 포인트</span>
                  <strong>{formatPoints(slip.amount)}P</strong>
                </div>
                <div>
                  <span>
                    {slip.picks.length > 1
                      ? `${slip.picks.length}픽 합산 배당`
                      : "배당"}
                  </span>
                  <strong>{formatOdds(slip.odds)}</strong>
                </div>
              </div>
            </>
          ) : (
            <p className={styles.slipEmpty}>
              이번 밤은 베팅 없이 관전 중이에요.
            </p>
          )}

          {isRevealed ? (
            <button
              className={styles.primaryButton}
              disabled={isBusy}
              onClick={onClose}
              type="button"
            >
              다음 경기로
            </button>
          ) : (
            <button
              className={styles.secondaryButton}
              disabled={isBusy}
              onClick={onReveal}
              type="button"
            >
              결과 바로 보기
            </button>
          )}
          <p className={`${styles.hint} ${styles.hintSpaced}`}>
            결과는 슬립을 건 순간 이미 정해졌어요. 지금은 그 경기를 실시간으로
            보여주는 중이에요.
          </p>
        </section>
      </aside>
    </div>
  );
}

// Every bout of a finished night with its winner, how it ended and a replay.
export function ResultRows({
  fight,
  onReplay,
}: {
  fight: UndergroundLocalFightRecord;
  onReplay: (boutNo: number) => void;
}) {
  return (
    <ul className={styles.resultRows}>
      {fight.bouts.map((bout, index) => {
        const boutNo = index + 1;
        const { result } = bout;
        const winnerOdds =
          result.winner === "RED" ? bout.odds.red : bout.odds.blue;
        const pick = fight.slip?.picks.find((entry) => entry.boutNo === boutNo);

        return (
          <li className={styles.resultRow} key={boutNo}>
            <span className={styles.boutLabel}>{formatBoutLabel(boutNo)}</span>
            <span className={styles.resultFighters}>
              {(["RED", "BLUE"] as const).map((corner) => {
                const fighter = cornerName(bout, corner);
                const odds = corner === "RED" ? bout.odds.red : bout.odds.blue;

                return (
                  <span
                    className={
                      result.winner === corner ? undefined : styles.resultLoser
                    }
                    key={corner}
                  >
                    <Flag country={fighter.country} />
                    {fighter.ringName}
                    <small className={styles.resultOdds}>
                      {formatOdds(odds)}
                    </small>
                    {pick?.corner === corner ? (
                      <span
                        className={`${styles.pickMark} ${pick.hit ? styles.pickHit : styles.pickMiss}`}
                      >
                        {pick.hit ? "적중" : "실패"}
                      </span>
                    ) : null}
                  </span>
                );
              })}
            </span>
            <span className={styles.resultMethod}>
              <span>{formatMethod(result)}</span>
              <span className={styles.badges}>
                {winnerOdds >= undergroundUpsetOdds ? (
                  <span className={styles.upset}>이변</span>
                ) : null}
                {result.lucky ? (
                  <span className={styles.lucky}>럭키 펀치</span>
                ) : null}
              </span>
            </span>
            <button
              className={styles.smallButton}
              onClick={() => onReplay(boutNo)}
              type="button"
            >
              다시보기
            </button>
          </li>
        );
      })}
    </ul>
  );
}
