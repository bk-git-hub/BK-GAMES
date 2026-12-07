"use client";

import { useEffect, useState } from "react";
import type { UndergroundLocalFightRecord } from "@bk-games/shared/src/underground-local";

import { Arena } from "./arena";
import { getUndergroundReplay } from "./bout-replays";
import { getUndergroundProfile } from "./fighter-bits";
import { formatBoutLabel, formatMethod } from "./underground-format";
import styles from "./underground.module.css";

// One bout of a played night, replayed from its seed with play, pause, seek
// and speed. The finish is already known, so the clip ends shortly after it.

const tailMs = 2_500;
const keyMomentLeadMs = 5_000;
const speeds = [1, 2, 4] as const;

export function ReplayDialog({
  fight,
  boutNo,
  onClose,
}: {
  fight: UndergroundLocalFightRecord;
  boutNo: number;
  onClose: () => void;
}) {
  const bout = fight.bouts[boutNo - 1];
  const replay = getUndergroundReplay(fight, boutNo);
  const endMs = (bout?.result.atMs ?? 0) + tailMs;
  const [t, setT] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const [speed, setSpeed] = useState<(typeof speeds)[number]>(1);
  const isAtEnd = t >= endMs;

  useEffect(() => {
    if (!isPlaying) {
      return;
    }

    let last = performance.now();
    const timer = window.setInterval(() => {
      const now = performance.now();
      const step = (now - last) * speed;

      last = now;
      setT((current) => Math.min(endMs, current + step));
    }, 50);

    return () => {
      window.clearInterval(timer);
    };
  }, [endMs, isPlaying, speed]);

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };

    window.addEventListener("keydown", handleKey);

    return () => {
      window.removeEventListener("keydown", handleKey);
    };
  }, [onClose]);

  const title = `FIGHT #${fight.fightNo} · ${formatBoutLabel(boutNo)}`;

  return (
    <div className={styles.overlay} onClick={onClose} role="presentation">
      <div
        aria-label={`${title} 다시보기`}
        aria-modal="true"
        className={`${styles.card} ${styles.dialog}`}
        onClick={(event) => event.stopPropagation()}
        role="dialog"
      >
        <div className={styles.dialogHead}>
          <h2>다시보기 · {title}</h2>
          <button
            className={styles.smallButton}
            onClick={onClose}
            type="button"
          >
            닫기
          </button>
        </div>

        {replay && bout ? (
          <>
            <Arena
              blue={getUndergroundProfile(bout.blue)}
              bout={replay}
              red={getUndergroundProfile(bout.red)}
              t={t}
              title={`${title} · 다시보기`}
            />
            <div className={styles.controls}>
              <button
                className={`${styles.smallButton} ${styles.smallButtonDark}`}
                onClick={() => {
                  if (isAtEnd) {
                    setT(0);
                    setIsPlaying(true);
                  } else {
                    setIsPlaying((playing) => !playing);
                  }
                }}
                type="button"
              >
                {isAtEnd ? "처음부터" : isPlaying ? "일시정지" : "재생"}
              </button>
              <input
                aria-label="재생 위치"
                className={styles.progress}
                max={endMs}
                min={0}
                onChange={(event) => setT(Number(event.target.value))}
                step={100}
                type="range"
                value={Math.round(t)}
              />
              {speeds.map((option) => (
                <button
                  aria-pressed={speed === option}
                  className={styles.smallButton}
                  key={option}
                  onClick={() => setSpeed(option)}
                  type="button"
                >
                  {option}×
                </button>
              ))}
              <button
                className={styles.smallButton}
                onClick={() => {
                  setT(Math.max(0, bout.result.atMs - keyMomentLeadMs));
                  setIsPlaying(true);
                }}
                type="button"
              >
                결정적 장면
              </button>
            </div>
          </>
        ) : (
          <p className={styles.hint}>
            이 경기는 예전 엔진으로 치러져서 다시 그릴 수 없어요.
            {bout ? ` 결과: ${formatMethod(bout.result)}` : ""}
          </p>
        )}
      </div>
    </div>
  );
}
