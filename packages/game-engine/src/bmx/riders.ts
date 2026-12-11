// The eight BK BMX riders. Every race runs the same eight; the seed draws
// their gates, their form on the day, and every roll on the way round. Stats
// run from 1 to 10; a bolder rider (risk) sends more jumps and fights more for
// lines, and so falls more often.

export type BmxRiderStats = {
  gate: number;
  speed: number;
  air: number;
  pump: number;
  berm: number;
  stamina: number;
  risk: number;
};

export type BmxRider = {
  id: number;
  name: string;
  tag: string;
  note: string;
  color: string;
  ink: string;
  st: BmxRiderStats;
};

export const BMX_RIDER_COUNT = 8;

export const bmxRoster: readonly BmxRider[] = [
  { id: 1, name: "레오 나바로", tag: "게이트 로켓", note: "반응 속도 최고, 첫 코너를 먼저 잡는다", color: "#e63946", ink: "#ffffff", st: { gate: 10, speed: 7, air: 5, pump: 5, berm: 6, stamina: 6, risk: 6 } },
  { id: 2, name: "미카 사토", tag: "스카이 파일럿", note: "점프 착지가 가장 정확하다", color: "#2f6fde", ink: "#ffffff", st: { gate: 5, speed: 6, air: 10, pump: 7, berm: 5, stamina: 6, risk: 6 } },
  { id: 3, name: "요나스 베리", tag: "디젤 엔진", note: "출발은 느려도 마지막 직선에서 살아난다", color: "#f2c230", ink: "#1b1b1b", st: { gate: 4, speed: 9, air: 5, pump: 6, berm: 6, stamina: 9, risk: 3 } },
  { id: 4, name: "루비 오카포", tag: "베름 불도저", note: "코너 몸싸움으로 자리를 뺏는다", color: "#1f9d63", ink: "#ffffff", st: { gate: 6, speed: 6, air: 5, pump: 6, berm: 10, stamina: 6, risk: 8 } },
  { id: 5, name: "테오 로랑", tag: "리듬 마스터", note: "롤러 구간 펌핑과 매뉴얼로 속도를 번다", color: "#8b5cf6", ink: "#ffffff", st: { gate: 5, speed: 6, air: 7, pump: 10, berm: 5, stamina: 6, risk: 4 } },
  { id: 6, name: "카이 모레노", tag: "와일드카드", note: "빠르지만 무리한 점프로 자주 넘어진다", color: "#ff7a1a", ink: "#1b1b1b", st: { gate: 8, speed: 8, air: 6, pump: 5, berm: 6, stamina: 6, risk: 10 } },
  { id: 7, name: "김하나", tag: "강철 멘탈", note: "실수가 적은 안정형 올라운더", color: "#13b3c6", ink: "#0f1720", st: { gate: 6, speed: 7, air: 7, pump: 7, berm: 6, stamina: 6, risk: 2 } },
  { id: 8, name: "덱스 워커", tag: "스프린터", note: "직선 최고 속도, 후반에는 지친다", color: "#ec4899", ink: "#ffffff", st: { gate: 7, speed: 10, air: 5, pump: 5, berm: 6, stamina: 5, risk: 7 } },
];

export function getBmxRider(id: number): BmxRider | null {
  return bmxRoster.find((rider) => rider.id === id) ?? null;
}
