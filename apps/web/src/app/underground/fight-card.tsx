"use client";

import { useState } from "react";
import {
  getUndergroundPayout,
  getUndergroundSlipOdds,
  rankUndergroundStandings,
  undergroundLocalRules,
  undergroundUpsetOdds,
  type UndergroundCorner,
  type UndergroundLocalFight,
  type UndergroundLocalFighterProfile,
  type UndergroundLocalFightRecord,
  type UndergroundLocalMatchup,
  type UndergroundLocalStartRequest,
  type UndergroundStanding,
} from "@bk-games/shared/src/underground-local";

import {
  Flag,
  getUndergroundProfile,
  indexStandings,
  Portrait,
  RecordLine,
  RingName,
} from "./fighter-bits";
import {
  formatBoutLabel,
  formatOdds,
  formatPoints,
  formatRecord,
  formatShortMethod,
} from "./underground-format";
import styles from "./underground.module.css";

// The night open for slips: five bouts, every one of them bettable. The
// player picks a winner in one to all five and stakes one amount on them
// all; the slip pays the product of the picked odds if every pick wins.

type Picks = Partial<Record<number, UndergroundCorner>>;
type Lookup = ReturnType<typeof indexStandings>;

const amountChips = [100, 500, 1_000, 3_000] as const;
const minBet = BigInt(undergroundLocalRules.minBet);
const maxBet = BigInt(undergroundLocalRules.maxBet);

function oddsOf(matchup: UndergroundLocalMatchup, corner: UndergroundCorner) {
  return corner === "RED" ? matchup.odds.red : matchup.odds.blue;
}

function FighterCorner({
  fighter,
  corner,
  lookup,
}: {
  fighter: UndergroundLocalFighterProfile;
  corner: UndergroundCorner;
  lookup: Lookup;
}) {
  return (
    <div
      className={
        corner === "RED"
          ? styles.corner
          : `${styles.corner} ${styles.cornerBlue}`
      }
    >
      <Portrait fighter={fighter} />
      <div className={styles.cornerInfo}>
        <RingName fighter={fighter} />
        <span className={styles.realName}>{fighter.realName}</span>
        <RecordLine
          rank={lookup.rank(fighter.id)}
          standing={lookup.standing(fighter.id)}
        />
      </div>
    </div>
  );
}

function FighterDetails({
  fighter,
  standing,
}: {
  fighter: UndergroundLocalFighterProfile;
  standing: UndergroundStanding | undefined;
}) {
  const recent = standing ? [...standing.recent].reverse().slice(0, 5) : [];

  return (
    <div className={styles.detailSide}>
      <p>{fighter.background}</p>
      {recent.length === 0 ? (
        <span className={styles.hint}>아직 데뷔전 전이에요.</span>
      ) : (
        <ul className={styles.recentList}>
          {recent.map((entry) => {
            const opponent = getUndergroundProfile(entry.opponentId);

            return (
              <li key={`${entry.fightNo}-${entry.opponentId}`}>
                <span
                  className={`${styles.resultChip} ${entry.result === "W" ? styles.resultW : styles.resultL}`}
                >
                  {entry.result === "W" ? "승" : "패"}
                </span>
                <Flag country={opponent.country} />
                <span className={styles.recentName}>{opponent.ringName}</span>
                <em>
                  {formatShortMethod(entry)} · {formatOdds(entry.odds)}
                </em>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function BoutCard({
  boutNo,
  matchup,
  pick,
  lookup,
  onPick,
}: {
  boutNo: number;
  matchup: UndergroundLocalMatchup;
  pick: UndergroundCorner | undefined;
  lookup: Lookup;
  onPick: (corner: UndergroundCorner) => void;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const red = getUndergroundProfile(matchup.red);
  const blue = getUndergroundProfile(matchup.blue);

  return (
    <article
      className={`${styles.card} ${styles.bout} ${boutNo === 1 ? styles.boutMain : ""}`}
    >
      <div className={styles.boutTop}>
        <span className={styles.boutLabel}>{formatBoutLabel(boutNo)}</span>
        <button
          aria-expanded={isOpen}
          className={styles.detailsToggle}
          onClick={() => setIsOpen((open) => !open)}
          type="button"
        >
          {isOpen ? "접기" : "전적 보기"}
        </button>
      </div>
      <div className={styles.boutRow}>
        <FighterCorner corner="RED" fighter={red} lookup={lookup} />
        <span className={styles.vs}>VS</span>
        <FighterCorner corner="BLUE" fighter={blue} lookup={lookup} />
      </div>
      <div className={styles.oddsRow}>
        {(["RED", "BLUE"] as const).map((corner) => {
          const fighter = corner === "RED" ? red : blue;

          return (
            <button
              aria-pressed={pick === corner}
              className={`${styles.oddsButton} ${corner === "RED" ? styles.oddsRed : styles.oddsBlue}`}
              key={corner}
              onClick={() => onPick(corner)}
              type="button"
            >
              <span>{fighter.ringName} 승</span>
              <strong>{formatOdds(oddsOf(matchup, corner))}</strong>
            </button>
          );
        })}
      </div>
      {isOpen ? (
        <div className={styles.details}>
          <FighterDetails fighter={red} standing={lookup.standing(red.id)} />
          <FighterDetails fighter={blue} standing={lookup.standing(blue.id)} />
        </div>
      ) : null}
    </article>
  );
}

export function FightCard({
  fight,
  standings,
  balance,
  lastFight,
  isBusy,
  onStart,
  onReplay,
}: {
  fight: UndergroundLocalFight;
  standings: UndergroundStanding[];
  balance: string;
  lastFight: UndergroundLocalFightRecord | null;
  isBusy: boolean;
  onStart: (slip: UndergroundLocalStartRequest["slip"]) => Promise<boolean>;
  onReplay: (fight: UndergroundLocalFightRecord, boutNo: number) => void;
}) {
  const [picks, setPicks] = useState<Picks>({});
  const [amount, setAmount] = useState("1000");
  const ranked = rankUndergroundStandings(standings);
  const lookup = indexStandings(standings, ranked);
  const pickList = fight.bouts.flatMap((matchup, index) => {
    const corner = picks[index + 1];

    return corner
      ? [{ boutNo: index + 1, corner, odds: oddsOf(matchup, corner), matchup }]
      : [];
  });
  const oddsList = pickList.map((pick) => pick.odds);
  const amountValue = /^\d{1,18}$/.test(amount) ? BigInt(amount) : null;
  const wallet = BigInt(balance);
  let problem: string | null = null;

  if (amountValue === null) {
    problem = "걸 포인트를 숫자로 적어 주세요.";
  } else if (amountValue < minBet) {
    problem = `최소 ${formatPoints(minBet)}P부터 걸 수 있어요.`;
  } else if (amountValue > maxBet) {
    problem = `한 슬립에 최대 ${formatPoints(maxBet)}P까지예요.`;
  } else if (amountValue > wallet) {
    problem = "포인트가 모자라요. 오늘의 보상을 받아 보세요.";
  }

  const combinedOdds =
    oddsList.length > 0 ? getUndergroundSlipOdds(oddsList) : null;
  const payout =
    oddsList.length > 0 && amountValue !== null
      ? getUndergroundPayout(amountValue, oddsList)
      : null;
  const canBet = pickList.length > 0 && problem === null && !isBusy;
  const maxAmount = wallet < maxBet ? wallet : maxBet;
  const topRanked = ranked
    .filter((standing) => standing.wins + standing.losses > 0)
    .slice(0, 5);

  const togglePick = (boutNo: number, corner: UndergroundCorner) => {
    setPicks((current) => ({
      ...current,
      [boutNo]: current[boutNo] === corner ? undefined : corner,
    }));
  };

  const placeSlip = async () => {
    if (!canBet || amountValue === null) {
      return;
    }

    const placed = await onStart({
      amount: amountValue.toString(),
      picks: pickList.map(({ boutNo, corner }) => ({ boutNo, corner })),
    });

    if (placed) {
      setPicks({});
    }
  };

  return (
    <div className={styles.grid}>
      <div className={styles.column}>
        <div className={styles.cardHead}>
          <div>
            <h2>FIGHT #{fight.fightNo}</h2>
            <p>
              다섯 경기가 동시에 열려요. 원하는 경기만 골라 한 장의 슬립으로
              거세요. 모두 맞히면 배당을 곱해서 드려요.
            </p>
          </div>
        </div>
        <div className={styles.boutList}>
          {fight.bouts.map((matchup, index) => (
            <BoutCard
              boutNo={index + 1}
              key={`${fight.fightNo}-${index}`}
              lookup={lookup}
              matchup={matchup}
              onPick={(corner) => togglePick(index + 1, corner)}
              pick={picks[index + 1]}
            />
          ))}
        </div>
      </div>

      <aside className={styles.side}>
        <section className={`${styles.card} ${styles.panel}`} id="slip">
          <h2 className={styles.panelTitle}>
            내 슬립 <small>최대 {undergroundLocalRules.maxPicks}경기</small>
          </h2>
          {pickList.length === 0 ? (
            <p className={styles.slipEmpty}>
              경기에서 이길 것 같은 선수의 배당을 눌러 주세요.
              <br />한 경기만 골라도 되고, 다섯 경기 전부 골라도 돼요.
            </p>
          ) : (
            <ul className={styles.slipList}>
              {pickList.map((pick) => {
                const fighter = getUndergroundProfile(
                  pick.corner === "RED" ? pick.matchup.red : pick.matchup.blue,
                );

                return (
                  <li
                    className={`${styles.slipPick} ${pick.corner === "RED" ? styles.slipPickRed : styles.slipPickBlue}`}
                    key={pick.boutNo}
                  >
                    <span className={styles.slipPickName}>
                      <small>{formatBoutLabel(pick.boutNo)}</small>
                      <span>
                        <Flag country={fighter.country} />
                        {fighter.ringName} 승
                      </span>
                    </span>
                    <strong>{formatOdds(pick.odds)}</strong>
                    <button
                      aria-label={`${formatBoutLabel(pick.boutNo)} 픽 빼기`}
                      className={styles.slipRemove}
                      onClick={() => togglePick(pick.boutNo, pick.corner)}
                      type="button"
                    >
                      ×
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          <label className={styles.fieldLabel} htmlFor="underground-amount">
            걸 포인트 ({formatPoints(minBet)}~{formatPoints(maxBet)}P)
          </label>
          <input
            className={styles.amountInput}
            id="underground-amount"
            inputMode="numeric"
            onChange={(event) =>
              setAmount(event.target.value.replace(/[^\d]/g, "").slice(0, 18))
            }
            value={amount}
          />
          <div className={styles.chips}>
            {amountChips.map((chip) => (
              <button
                key={chip}
                onClick={() => setAmount(String(chip))}
                type="button"
              >
                {formatPoints(chip)}
              </button>
            ))}
            <button
              disabled={maxAmount < minBet}
              onClick={() => setAmount(maxAmount.toString())}
              type="button"
            >
              최대
            </button>
          </div>

          <div className={styles.totals}>
            <div>
              <span>
                {pickList.length > 1
                  ? `${pickList.length}픽 합산 배당`
                  : "배당"}
              </span>
              <strong>
                {combinedOdds === null ? "-" : formatOdds(combinedOdds)}
              </strong>
            </div>
            <div className={styles.totalsPayout}>
              <span>모두 맞히면</span>
              <strong>
                {payout === null ? "-" : `${formatPoints(payout)}P`}
              </strong>
            </div>
          </div>
          {pickList.length > 1 ? (
            <p className={styles.hint}>하나라도 틀리면 슬립 전체가 0P예요.</p>
          ) : null}
          {problem && pickList.length > 0 ? (
            <p className={styles.warning}>{problem}</p>
          ) : null}

          <button
            className={`${styles.primaryButton} ${styles.betButton}`}
            disabled={!canBet}
            onClick={() => {
              void placeSlip();
            }}
            type="button"
          >
            {isBusy ? "거는 중…" : "슬립 걸고 경기 시작"}
          </button>
          <button
            className={styles.secondaryButton}
            disabled={isBusy}
            onClick={() => {
              void onStart(null);
            }}
            type="button"
          >
            베팅 없이 관전
          </button>
        </section>

        {lastFight ? (
          <section className={`${styles.card} ${styles.panel}`}>
            <h2 className={styles.panelTitle}>
              지난 밤 <small>FIGHT #{lastFight.fightNo}</small>
            </h2>
            <ul className={styles.lastList}>
              {lastFight.bouts.map((bout, index) => {
                const winner = getUndergroundProfile(
                  bout.result.winner === "RED" ? bout.red : bout.blue,
                );
                const winnerOdds = oddsOf(bout, bout.result.winner);

                return (
                  <li key={index}>
                    <span className={styles.lastWinner}>
                      <Flag country={winner.country} />
                      {winner.ringName}
                      {winnerOdds >= undergroundUpsetOdds ? (
                        <span className={styles.upset}>이변</span>
                      ) : null}
                    </span>
                    <span className={styles.lastMeta}>
                      {formatShortMethod(bout.result)}
                    </span>
                    <button
                      className={styles.smallButton}
                      onClick={() => onReplay(lastFight, index + 1)}
                      type="button"
                    >
                      다시보기
                    </button>
                  </li>
                );
              })}
            </ul>
            {lastFight.slip ? (
              <div
                className={`${styles.slipOutcome} ${lastFight.slip.status === "WON" ? styles.slipWon : styles.slipLost}`}
              >
                {lastFight.slip.status === "WON"
                  ? `슬립 적중! +${formatPoints(lastFight.slip.payoutAmount)}P`
                  : `슬립 실패 -${formatPoints(lastFight.slip.amount)}P`}
              </div>
            ) : null}
          </section>
        ) : null}

        <section className={`${styles.card} ${styles.panel}`}>
          <h2 className={styles.panelTitle}>
            랭킹 <small>전적 기준</small>
          </h2>
          {topRanked.length === 0 ? (
            <p className={styles.hint}>첫 경기가 끝나면 랭킹이 생겨요.</p>
          ) : (
            <ol className={styles.rankList}>
              {topRanked.map((standing, index) => {
                const fighter = getUndergroundProfile(standing.fighterId);

                return (
                  <li key={standing.fighterId}>
                    <span className={styles.rankNo}>{index + 1}</span>
                    <Flag country={fighter.country} />
                    <span className={styles.rankName}>{fighter.ringName}</span>
                    <span className={styles.lastMeta}>
                      {formatRecord(standing)}
                    </span>
                  </li>
                );
              })}
            </ol>
          )}
        </section>
      </aside>

      {pickList.length > 0 ? (
        <a className={styles.mobileSlipBar} href="#slip">
          <span>
            {pickList.length}픽 ·{" "}
            {combinedOdds === null ? "" : formatOdds(combinedOdds)}
          </span>
          <strong>슬립 보기 ↓</strong>
        </a>
      ) : null}
    </div>
  );
}
