import type {
  UndergroundBoutResult,
  UndergroundFoul,
  UndergroundStanding,
  UndergroundStrike,
} from "@bk-games/shared/src/underground-local";

// Words and numbers as BK Underground's screens show them.

export const undergroundCountryNames: Record<string, string> = {
  KR: "대한민국",
  JP: "일본",
  CN: "중국",
  MN: "몽골",
  TH: "태국",
  VN: "베트남",
  PH: "필리핀",
  IN: "인도",
  TR: "튀르키예",
  KE: "케냐",
  JM: "자메이카",
  BR: "브라질",
  MX: "멕시코",
  US: "미국",
  CA: "캐나다",
  GB: "영국",
  IE: "아일랜드",
  FR: "프랑스",
  IT: "이탈리아",
  DE: "독일",
  IS: "아이슬란드",
  FI: "핀란드",
};

export const undergroundStrikeNames: Record<UndergroundStrike, string> = {
  JAB: "잽",
  STRAIGHT: "스트레이트",
  HOOK: "훅",
  UPPERCUT: "어퍼컷",
  HAYMAKER: "헤이메이커",
  FLURRY: "연타",
  DIRTY: "반칙 공격",
};

export const undergroundFoulNames: Record<UndergroundFoul, string> = {
  LOW_BLOW: "낭심 공격",
  HEADBUTT: "박치기",
  THUMB: "눈 찌르기",
};

export function formatPoints(value: string | bigint | number) {
  const digits = typeof value === "string" ? value : value.toString();
  const negative = digits.startsWith("-");
  const grouped = (negative ? digits.slice(1) : digits).replace(
    /\B(?=(\d{3})+(?!\d))/g,
    ",",
  );

  return negative ? `-${grouped}` : grouped;
}

// 142 -> "x1.42", the way the board shows odds.
export function formatOdds(odds: number) {
  return `×${(odds / 100).toFixed(2)}`;
}

export function formatClock(ms: number) {
  const seconds = Math.max(0, Math.ceil(ms / 1000));

  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

export function formatMethod(result: UndergroundBoutResult) {
  if (result.method === "DECISION") {
    const redCards =
      result.scorecards?.filter((card) => card.winner === "RED").length ?? 0;
    const winnerCards = result.winner === "RED" ? redCards : 3 - redCards;

    return `판정 ${winnerCards}-${3 - winnerCards}`;
  }

  return `${result.method} · ${result.round}R ${formatClock(result.clockMs)}`;
}

export function formatShortMethod(
  result: Pick<UndergroundBoutResult, "method" | "round">,
) {
  return result.method === "DECISION"
    ? "판정"
    : `${result.method} ${result.round}R`;
}

export function formatRecord(standing: UndergroundStanding | undefined) {
  return standing ? `${standing.wins}승 ${standing.losses}패` : "0승 0패";
}

export function formatStreak(streak: number) {
  if (streak >= 2) {
    return `${streak}연승`;
  }

  if (streak <= -2) {
    return `${-streak}연패`;
  }

  return "";
}

export function formatBoutLabel(boutNo: number) {
  return boutNo === 1 ? "메인 이벤트" : `제${boutNo}경기`;
}

// Whether a word ends in a consonant, for picking 이/가, 은/는 and the like.
function endsInConsonant(word: string) {
  const last = word.trim().slice(-1);

  if (!last) {
    return false;
  }

  const code = last.charCodeAt(0);

  if (code >= 0xac00 && code <= 0xd7a3) {
    return (code - 0xac00) % 28 !== 0;
  }

  // A unit read out in full: 150km is 백오십 킬로미터.
  if (/km$/i.test(word.trim())) {
    return false;
  }

  // Digits read as Sino-Korean numbers: 영 일 이 삼 사 오 육 칠 팔 구.
  if (/\d/.test(last)) {
    return "0136780".includes(last);
  }

  return /[lmnLMN]/.test(last);
}

const particles = {
  이가: ["이", "가"],
  은는: ["은", "는"],
  을를: ["을", "를"],
  과와: ["과", "와"],
  아야: ["아", "야"],
} as const;

export function withParticle(word: string, pair: keyof typeof particles) {
  const [afterConsonant, afterVowel] = particles[pair];

  return `${word}${endsInConsonant(word) ? afterConsonant : afterVowel}`;
}
