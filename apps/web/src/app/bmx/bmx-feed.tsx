import type { BmxFeedItem } from "./bmx-commentary";
import styles from "./bmx-stage.module.css";

// The 중계 list: every mistake, crash, pass and finish so far, newest first.

export type BmxFeedProps = {
  items: BmxFeedItem[];
  className?: string;
};

export function BmxFeed({ items, className }: BmxFeedProps) {
  return (
    <section className={[styles.card, styles.feed, className].filter(Boolean).join(" ")}>
      <header className={styles.cardHead}>
        <h2>중계</h2>
        <small>이벤트 {items.length}</small>
      </header>
      <ol className={styles.feedList}>
        {items.length === 0 ? (
          <li className={styles.empty}>
            레이스가 시작되면 실수와 크래시, 추월이 여기에 쌓입니다. 케이스(착지가 짧음),
            오버슈트(너무 멀리 날아 평지 착지), 펌핑 실수, 매뉴얼(앞바퀴를 들고 롤러를 넘는
            기술)과 그 실수, 페달 슬립, 베름 몸싸움, 슬립스트림 추월(앞 라이더 뒤에 붙어 바람을
            피하다가 추월), 크래시와 연쇄 크래시가 나옵니다.
          </li>
        ) : (
          items.map((item) => (
            <li className={styles[item.tone]} key={item.key}>
              <time>{item.t.toFixed(1)}s</time>
              <i />
              <span>{item.text}</span>
            </li>
          ))
        )}
      </ol>
    </section>
  );
}
