import {
  rankUndergroundStandings,
  type UndergroundStanding,
} from "@bk-games/shared/src/underground-local";

import {
  getUndergroundProfile,
  indexStandings,
  Portrait,
  RecordLine,
  RingName,
} from "./fighter-bits";
import {
  formatOdds,
  formatShortMethod,
  undergroundCountryNames,
} from "./underground-format";
import styles from "./underground.module.css";

// All forty fighters in league order. Only what a spectator could know is on
// the cards: the record, the last opponents and the streak. Stats, traits and
// twists stay hidden, so a record can lie.

export function RosterView({
  standings,
}: {
  standings: UndergroundStanding[];
}) {
  const ranked = rankUndergroundStandings(standings);
  const lookup = indexStandings(standings, ranked);

  return (
    <div className={styles.column}>
      <div className={styles.cardHead}>
        <div>
          <h2>파이터 40인</h2>
          <p>
            능력치는 비공개예요. 전적과 최근 상대, 연승만 보고 판단하세요.
            겉보기와 다른 선수도 숨어 있어요.
          </p>
        </div>
      </div>
      <div className={styles.rosterGrid}>
        {ranked.map((standing) => {
          const fighter = getUndergroundProfile(standing.fighterId);
          const bouts = standing.wins + standing.losses;
          const recent = [...standing.recent].reverse().slice(0, 5);

          return (
            <article
              className={`${styles.card} ${styles.fighterCard}`}
              key={fighter.id}
            >
              <div className={styles.fighterTop}>
                <Portrait fighter={fighter} large />
                <div className={styles.cornerInfo}>
                  <RingName fighter={fighter} />
                  <span className={styles.realName}>
                    {fighter.realName} ·{" "}
                    {undergroundCountryNames[fighter.country] ??
                      fighter.country}
                  </span>
                  <RecordLine
                    rank={lookup.rank(fighter.id)}
                    standing={standing}
                  />
                </div>
              </div>
              <p className={styles.fighterQuote}>{fighter.background}</p>
              <div className={styles.statRow}>
                <div>
                  <strong>{standing.wins}</strong>
                  <span>승</span>
                </div>
                <div>
                  <strong>{standing.losses}</strong>
                  <span>패</span>
                </div>
                <div>
                  <strong>{standing.koWins}</strong>
                  <span>KO승</span>
                </div>
                <div>
                  <strong>
                    {bouts > 0
                      ? `${Math.round((standing.wins / bouts) * 100)}%`
                      : "-"}
                  </strong>
                  <span>승률</span>
                </div>
              </div>
              {recent.length > 0 ? (
                <div className={styles.formRow} aria-label="최근 경기, 최신 순">
                  {recent.map((entry) => {
                    const opponent = getUndergroundProfile(entry.opponentId);

                    return (
                      <span
                        className={`${styles.resultChip} ${entry.result === "W" ? styles.resultW : styles.resultL}`}
                        key={`${entry.fightNo}-${entry.opponentId}`}
                        title={`#${entry.fightNo} vs ${opponent.ringName} · ${formatShortMethod(entry)} · ${formatOdds(entry.odds)}`}
                      >
                        {entry.result === "W" ? "승" : "패"}
                      </span>
                    );
                  })}
                  <span className={styles.formHint}>
                    최근 경기 (왼쪽이 최신)
                  </span>
                </div>
              ) : (
                <span className={styles.hint}>아직 데뷔전 전이에요.</span>
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
}
