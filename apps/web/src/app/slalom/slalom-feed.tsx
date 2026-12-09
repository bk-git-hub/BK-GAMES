import type { SlalomFeedItem } from "./slalom-commentary";
import styles from "./slalom-stage.module.css";

// The 중계 list: the start reactions, the splits, every mistake, fall and
// disqualification, and the finish so far, newest first.

export type SlalomFeedProps = {
  items: SlalomFeedItem[];
  className?: string;
};

const toneClass = {
  fin: styles.fin,
  alert: styles.alert,
  plain: undefined,
} as const;

export function SlalomFeed({ items, className }: SlalomFeedProps) {
  return (
    <section
      className={[styles.card, styles.feed, className]
        .filter(Boolean)
        .join(" ")}
    >
      <header className={styles.cardHead}>
        <h2>중계</h2>
        <small>이벤트 {items.length}</small>
      </header>
      <ol className={styles.feedList}>
        {items.length === 0 ? (
          <li className={styles.empty}>
            레이스가 시작되면 출발 반응, 기문 5·10·15의 중간 기록, 실수와
            넘어짐, 실격, 결승이 여기에 쌓입니다. 늦은 라인은 턴이 커져 시간을
            잃는 것, 엣지 걸림은 보드 날이 눈에 걸려 크게 흔들리는 것이고,
            기문을 놓치면 실격입니다.
          </li>
        ) : (
          items.map((item) => (
            <li className={toneClass[item.tone]} key={item.key}>
              <time>{item.t.toFixed(1)}s</time>
              <span
                className={`${styles.sideTag} ${
                  item.side === "RED" ? styles.red : styles.blue
                }`}
              >
                {item.side}
              </span>
              <span>{item.text}</span>
            </li>
          ))
        )}
      </ol>
    </section>
  );
}
