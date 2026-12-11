import type { CSSProperties } from "react";
import {
  bmxRoster,
  getBmxCrashRate,
  getBmxOdds,
  getBmxWinChance,
  type BmxRiderStats,
} from "@bk-games/shared/src/bmx-local";

import type { BmxLiveRow } from "./bmx-commentary";
import styles from "./bmx-stage.module.css";

// The race-day program: the eight riders with their stats, win odds, and
// chances, in roster order; during a run, in the order on track with each
// rider's live line.

const STAT_KEYS: readonly (keyof BmxRiderStats)[] = [
  "gate",
  "speed",
  "air",
  "pump",
  "berm",
  "stamina",
  "risk",
];
const STAT_NAMES: Record<keyof BmxRiderStats, string> = {
  gate: "게이트",
  speed: "스피드",
  air: "점프",
  pump: "펌핑·매뉴얼",
  berm: "코너",
  stamina: "체력",
  risk: "대담함",
};
const LEGEND = ["게", "속", "점", "펌", "코", "체", "대"];

export type BmxRidersProps = {
  pick: number | null;
  // The rider tapped; the race card decides whether that picks or unpicks.
  onPick: (id: number) => void;
  // During the gate call and the race, taps do nothing.
  disabled: boolean;
  // Every rider's live line in the order on track, or null for the program.
  live: BmxLiveRow[] | null;
  className?: string;
};

export function BmxRiders({ pick, onPick, disabled, live, className }: BmxRidersProps) {
  const liveById = new Map((live ?? []).map((row) => [row.riderId, row]));
  const order = live ? live.map((row) => row.riderId) : bmxRoster.map((rider) => rider.id);

  return (
    <section className={[styles.card, styles.riders, className].filter(Boolean).join(" ")}>
      <header className={styles.cardHead}>
        <h2>라이더</h2>
        <small>단승 배당 · 우승 확률</small>
      </header>
      <div aria-hidden="true" className={styles.legend}>
        {LEGEND.map((label) => (
          <span key={label}>{label}</span>
        ))}
      </div>
      <ol className={styles.riderList}>
        {order.map((id) => {
          const rider = bmxRoster[id - 1];
          const odds = getBmxOdds(id);
          const row = live ? liveById.get(id) : undefined;
          const tip = STAT_KEYS.map((key) => `${STAT_NAMES[key]} ${rider.st[key]}`).join(", ");
          const tone =
            row?.state === "fin" ? styles.fin : row?.state === "down" || row?.state === "dnf" ? styles.crash : "";

          return (
            <li key={id}>
              <button
                aria-disabled={disabled || undefined}
                aria-pressed={pick === id}
                className={styles.rider}
                onClick={() => {
                  if (!disabled) onPick(id);
                }}
                style={{ "--c": rider.color, "--k": rider.ink } as CSSProperties}
                title={`${rider.note} (${tip})`}
                type="button"
              >
                <span className={styles.num}>{rider.id}</span>
                <span className={styles.who}>
                  <b>{rider.name}</b>
                  {row ? (
                    <small className={`${styles.st} ${tone}`}>{row.text}</small>
                  ) : (
                    <small>
                      {rider.tag} · 넘어짐 {Math.round(getBmxCrashRate(id) * 100)}%
                    </small>
                  )}
                </span>
                <span aria-hidden="true" className={styles.bars}>
                  {STAT_KEYS.map((key) => (
                    <i
                      className={key === "risk" ? styles.rk : undefined}
                      key={key}
                      style={{ "--v": rider.st[key] } as CSSProperties}
                    />
                  ))}
                </span>
                <span className={styles.odds}>
                  <b>{odds === null ? "x-.-" : `x${(odds / 10).toFixed(1)}`}</b>
                  <small>우승 {Math.round(getBmxWinChance(id) * 100)}%</small>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      <p className={`${styles.hint} ${styles.keynote}`}>
        막대는 게이트 반응·속도·점프·펌핑·코너·체력이고, 빗금 막대는 대담함입니다. 펌핑이 좋을수록
        롤러 매뉴얼이 길고 정확합니다. 대담할수록 무리한 점프와 매뉴얼, 몸싸움이 늘어 더 자주
        넘어집니다.
      </p>
    </section>
  );
}
