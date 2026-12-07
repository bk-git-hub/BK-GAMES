import type { UndergroundLocalFightRecord } from "@bk-games/shared/src/underground-local";

import { ResultRows } from "./live-night";
import { formatOdds, formatPoints } from "./underground-format";
import styles from "./underground.module.css";

// The last nights kept on this device, newest first. Every bout replays from
// its night's seed.

function formatNightTime(iso: string) {
  return new Date(iso).toLocaleString("ko-KR", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function HistoryView({
  nights,
  onReplay,
}: {
  nights: UndergroundLocalFightRecord[];
  onReplay: (fight: UndergroundLocalFightRecord, boutNo: number) => void;
}) {
  return (
    <div className={styles.column}>
      <div className={styles.cardHead}>
        <div>
          <h2>기록</h2>
          <p>
            최근 30번의 밤을 이 기기에 보관해요. 어떤 경기든 시드로 처음부터
            다시 볼 수 있어요.
          </p>
        </div>
      </div>
      {nights.length === 0 ? (
        <div className={`${styles.card} ${styles.empty}`}>
          아직 끝난 경기가 없어요. 첫 대진에 슬립을 걸어 보세요!
        </div>
      ) : (
        <div className={styles.nightList}>
          {nights.map((fight) => (
            <section
              className={`${styles.card} ${styles.night}`}
              key={fight.fightNo}
            >
              <div className={styles.nightHead}>
                <h3>
                  FIGHT #{fight.fightNo}{" "}
                  <small className={styles.nightTime}>
                    {formatNightTime(fight.lockedAt)}
                  </small>
                </h3>
                {fight.slip ? (
                  <span
                    className={`${styles.slipOutcome} ${styles.slipOutcomeInline} ${fight.slip.status === "WON" ? styles.slipWon : styles.slipLost}`}
                  >
                    {fight.slip.status === "WON"
                      ? `슬립 적중 ${formatOdds(fight.slip.odds)} · +${formatPoints(fight.slip.payoutAmount)}P`
                      : `슬립 실패 · -${formatPoints(fight.slip.amount)}P`}
                  </span>
                ) : (
                  <span className={styles.hint}>관전</span>
                )}
              </div>
              <ResultRows
                fight={fight}
                onReplay={(boutNo) => onReplay(fight, boutNo)}
              />
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
