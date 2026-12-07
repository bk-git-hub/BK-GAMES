// BK Underground (draft): the fighters and what makes each one different.
// Players see a fighter's look, name, flag, background, and record. Stats
// and traits stay hidden, and the odds come from records alone, so a
// fighter who looks nothing like their numbers is a secret worth finding.

export type UndergroundStats = {
  // Damage per landed blow.
  power: number;
  // How often the fighter throws, and how often they slip a blow.
  speed: number;
  // Accuracy, clean (critical) shots, and blocking.
  technique: number;
  // Hit points and knockdown resistance.
  toughness: number;
  // Gas tank: what each action costs and how fast it comes back.
  stamina: number;
};

export type UndergroundStatKey = keyof UndergroundStats;

export type UndergroundTrait =
  // Now and then winds up a haymaker that can end the fight in one blow.
  | "LUCKY_PUNCH"
  // Hard to knock down; once a fight, stays up at 1 HP after a finishing blow.
  | "IRON_CHIN"
  // Below a third of their HP: hits harder and faster, defends worse.
  | "BERSERK"
  // After slipping a blow, often fires straight back.
  | "COUNTER"
  // Headbutts and low blows that stun; there is no referee down here.
  | "DIRTY"
  // Taunts the crowd; each taunt makes their next clean shots bigger.
  | "SHOWBOAT"
  // Flaw: knocked down more easily, and clean shots hurt more.
  | "GLASS_JAW"
  // Miracle dodges, stumbles, and sudden flurries.
  | "DRUNKEN"
  // Weak in the first round, strongest in the last.
  | "SLOW_STARTER"
  // Blocks more often and lets less through the guard.
  | "STONEWALL"
  // Once a fight, comes back from the brink with HP and a full tank.
  | "SECOND_WIND";

// The body the fighter shows on screen. It hints at the stats, and lies for
// the fighters with a twist.
export type UndergroundBuild =
  | "small"
  | "skinny"
  | "lean"
  | "average"
  | "muscular"
  | "chubby"
  | "giant";

export type UndergroundFighter = {
  id: string;
  // Shown together, UFC style: the ring name, then the real name.
  ringName: string;
  realName: string;
  // ISO 3166-1 alpha-2 code; the screen shows its flag beside the name.
  country: string;
  background: string;
  build: UndergroundBuild;
  // Hidden from players: how the fighter differs from their look, if at all.
  twist: string | null;
  // Hidden from players.
  stats: UndergroundStats;
  // Hidden from players.
  traits: readonly UndergroundTrait[];
};

export const undergroundStatKeys: readonly UndergroundStatKey[] = [
  "power",
  "speed",
  "technique",
  "toughness",
  "stamina",
];

export const undergroundTraits: readonly UndergroundTrait[] = [
  "LUCKY_PUNCH",
  "IRON_CHIN",
  "BERSERK",
  "COUNTER",
  "DIRTY",
  "SHOWBOAT",
  "GLASS_JAW",
  "DRUNKEN",
  "SLOW_STARTER",
  "STONEWALL",
  "SECOND_WIND",
];

export const undergroundBuilds: readonly UndergroundBuild[] = [
  "small",
  "skinny",
  "lean",
  "average",
  "muscular",
  "chubby",
  "giant",
];

export const undergroundStatRange = { min: 1, max: 10 } as const;

// The draft roster: 40 fictional fighters. Any resemblance to a real person
// is unintended.
export const undergroundRoster: readonly UndergroundFighter[] = [
  {
    id: "onepunch",
    ringName: "한방",
    realName: "나둔해",
    country: "KR",
    background: "동네 정육점 사장. 칼질은 빠른데 주먹은 느리다.",
    build: "chubby",
    twist: null,
    stats: { power: 4, speed: 1, technique: 2, toughness: 6, stamina: 4 },
    traits: ["LUCKY_PUNCH"],
  },
  {
    id: "zombie",
    ringName: "야근 좀비",
    realName: "김철야",
    country: "KR",
    background: "입사 15년 차 과장. 야근 사흘째에도 안 쓰러진다.",
    build: "average",
    twist: null,
    stats: { power: 4, speed: 3, technique: 5, toughness: 9, stamina: 9 },
    traits: ["IRON_CHIN"],
  },
  {
    id: "gymrat",
    ringName: "3대 500",
    realName: "근육만",
    country: "KR",
    background: "헬스장 고인물. 거울 앞에서는 아직 진 적이 없다.",
    build: "giant",
    twist: "탱크 같은 근육인데 턱은 유리, 체력은 바닥",
    stats: { power: 10, speed: 3, technique: 4, toughness: 3, stamina: 3 },
    traits: ["GLASS_JAW", "SHOWBOAT"],
  },
  {
    id: "goguma",
    ringName: "인간 고구마",
    realName: "고답답",
    country: "KR",
    background: "끝낼 수 있어도 안 끝낸다. 무조건 판정까지 간다.",
    build: "average",
    twist: null,
    stats: { power: 2, speed: 4, technique: 8, toughness: 7, stamina: 8 },
    traits: ["STONEWALL"],
  },
  {
    id: "nightshift",
    ringName: "야간 편돌이",
    realName: "정산중",
    country: "KR",
    background: "새벽 3시 취객 상대 5년 차. 날아오는 건 다 피한다.",
    build: "skinny",
    twist: null,
    stats: { power: 3, speed: 8, technique: 7, toughness: 3, stamina: 6 },
    traits: ["COUNTER"],
  },
  {
    id: "makgeolli",
    ringName: "막걸리 취권",
    realName: "백노인",
    country: "KR",
    background: "막걸리 세 병이면 무림 고수, 네 병이면 숙면.",
    build: "skinny",
    twist: null,
    stats: { power: 4, speed: 5, technique: 9, toughness: 3, stamina: 3 },
    traits: ["DRUNKEN", "SECOND_WIND"],
  },
  {
    id: "taxi",
    ringName: "총알택시",
    realName: "김신호",
    country: "KR",
    background: "개인택시 30년. 신호는 지킨다고 본인은 주장한다.",
    build: "chubby",
    twist: "배 나온 아저씨인데 손이 엄청 빠르다",
    stats: { power: 5, speed: 9, technique: 6, toughness: 5, stamina: 6 },
    traits: [],
  },
  {
    id: "trainee",
    ringName: "만년 연습생",
    realName: "한데뷔",
    country: "KR",
    background: "연습생 7년 차. 데뷔 무대 대신 데뷔전을 뛰었다.",
    build: "lean",
    twist: "곱상한 아이돌 얼굴인데 맷집이 괴물",
    stats: { power: 5, speed: 7, technique: 6, toughness: 9, stamina: 7 },
    traits: ["IRON_CHIN"],
  },
  {
    id: "scrub",
    ringName: "이태리타월",
    realName: "이때밀",
    country: "KR",
    background: "목욕탕 세신 20년. 맞고 나면 이상하게 개운하다.",
    build: "muscular",
    twist: null,
    stats: { power: 8, speed: 4, technique: 5, toughness: 7, stamina: 7 },
    traits: ["SLOW_STARTER"],
  },
  {
    id: "sergeant",
    ringName: "말년 병장",
    realName: "박전역",
    country: "KR",
    background: "전역 D-3. 다칠까 봐 끝까지 몸을 사린다.",
    build: "average",
    twist: null,
    stats: { power: 6, speed: 5, technique: 7, toughness: 6, stamina: 8 },
    traits: ["STONEWALL"],
  },
  {
    id: "goldspoon",
    ringName: "도련님",
    realName: "금수저",
    country: "KR",
    background: "개인 코치만 다섯 명. 맞아 본 적은 아직 없다.",
    build: "lean",
    twist: null,
    stats: { power: 6, speed: 7, technique: 9, toughness: 2, stamina: 5 },
    traits: ["GLASS_JAW"],
  },
  {
    id: "backstab",
    ringName: "뒤통수 장인",
    realName: "구렁태",
    country: "KR",
    background: "악수하자고 손 내밀고 박치기. 사과는 안 한다.",
    build: "lean",
    twist: null,
    stats: { power: 6, speed: 7, technique: 6, toughness: 5, stamina: 6 },
    traits: ["DIRTY"],
  },
  {
    id: "soccer",
    ringName: "조기축구 회장",
    realName: "박공차",
    country: "KR",
    background: "일요일 새벽 6시 조기축구 30년. 배는 나왔어도 폐는 국가대표급.",
    build: "chubby",
    twist: "똥배가 나왔는데 체력은 끝이 없다",
    stats: { power: 5, speed: 5, technique: 4, toughness: 6, stamina: 10 },
    traits: [],
  },
  {
    id: "gamer",
    ringName: "PC방 폐인",
    realName: "박겜돌",
    country: "KR",
    background: "하루 18시간 마우스를 잡는 손. 반응 속도만큼은 프로급.",
    build: "skinny",
    twist: "비실비실해 보이는데 반응 속도가 최상급",
    stats: { power: 3, speed: 10, technique: 6, toughness: 2, stamina: 3 },
    traits: ["COUNTER"],
  },
  {
    id: "commuter",
    ringName: "만원 전철",
    realName: "야마다 츠카레타",
    country: "JP",
    background: "도쿄 출근길 30년. 밀리면 폭발한다.",
    build: "average",
    twist: null,
    stats: { power: 6, speed: 5, technique: 6, toughness: 7, stamina: 8 },
    traits: ["BERSERK"],
  },
  {
    id: "sumo",
    ringName: "곱빼기",
    realName: "오모리 다이스키",
    country: "JP",
    background: "은퇴한 스모 선수. 덩치만 보고 방심하면 끝난다.",
    build: "giant",
    twist: "거구인데 엄청 빠르다",
    stats: { power: 8, speed: 8, technique: 5, toughness: 8, stamina: 4 },
    traits: [],
  },
  {
    id: "nyang",
    ringName: "냥냥 펀치",
    realName: "네코야마 냥타로",
    country: "JP",
    background: "고양이 카페 사장. 냥냥 펀치는 생각보다 아프다.",
    build: "small",
    twist: "쪼꼬미인데 펀치가 세다",
    stats: { power: 8, speed: 6, technique: 5, toughness: 4, stamina: 5 },
    traits: [],
  },
  {
    id: "dimsum",
    ringName: "딤섬 러시",
    realName: "왕샤오룽",
    country: "CN",
    background: "하루 만두 3천 개를 빚는 손. 잽이 만두 빚는 속도다.",
    build: "lean",
    twist: null,
    stats: { power: 4, speed: 9, technique: 8, toughness: 4, stamina: 6 },
    traits: [],
  },
  {
    id: "mahjong",
    ringName: "마작 고수",
    realName: "장쯔모",
    country: "CN",
    background: "공원 마작판 40년 무패. 운의 흐름을 읽는다.",
    build: "average",
    twist: null,
    stats: { power: 3, speed: 3, technique: 7, toughness: 5, stamina: 4 },
    traits: ["LUCKY_PUNCH"],
  },
  {
    id: "herder",
    ringName: "양 300마리",
    realName: "바타르 오치르",
    country: "MN",
    background: "양 300마리를 혼자 몬다. 체력이 초원만큼 넓다.",
    build: "muscular",
    twist: null,
    stats: { power: 8, speed: 5, technique: 6, toughness: 9, stamina: 10 },
    traits: ["SECOND_WIND"],
  },
  {
    id: "elephant",
    ringName: "코끼리 킥",
    realName: "솜차이 쏨땀",
    country: "TH",
    background: "코끼리한테 킥을 배웠다. 코끼리가 이제 그만 오라고 했다.",
    build: "muscular",
    twist: null,
    stats: { power: 9, speed: 8, technique: 8, toughness: 7, stamina: 7 },
    traits: [],
  },
  {
    id: "scooter",
    ringName: "오토바이 5인승",
    realName: "응우옌 반퍼",
    country: "VN",
    background: "오토바이에 다섯 명 태우고 출근한다. 균형 감각이 신의 경지.",
    build: "average",
    twist: null,
    stats: { power: 5, speed: 6, technique: 8, toughness: 6, stamina: 7 },
    traits: ["COUNTER"],
  },
  {
    id: "karaoke",
    ringName: "카라오케 킹",
    realName: "보이 비브라토",
    country: "PH",
    background: "노래방 점수 100점이 안 나오면 주먹이 나간다.",
    build: "average",
    twist: null,
    stats: { power: 7, speed: 6, technique: 5, toughness: 5, stamina: 6 },
    traits: ["SHOWBOAT"],
  },
  {
    id: "cricket",
    ringName: "시속 150km",
    realName: "비크람 볼러",
    country: "IN",
    background: "크리켓 투수 출신. 팔 스윙 하나는 시속 150km.",
    build: "lean",
    twist: null,
    stats: { power: 8, speed: 5, technique: 6, toughness: 6, stamina: 6 },
    traits: [],
  },
  {
    id: "kebab",
    ringName: "회전 케밥",
    realName: "메흐메트 되네르",
    country: "TR",
    background: "케밥처럼 돌면서 친다. 어지러운 건 상대 쪽이다.",
    build: "chubby",
    twist: null,
    stats: { power: 7, speed: 6, technique: 5, toughness: 6, stamina: 6 },
    traits: ["DRUNKEN"],
  },
  {
    id: "marathon",
    ringName: "풀코스",
    realName: "킵고잉 논스톱",
    country: "KE",
    background: "마라톤 풀코스 37회 완주. 3라운드는 몸풀기다.",
    build: "skinny",
    twist: null,
    stats: { power: 4, speed: 6, technique: 5, toughness: 6, stamina: 10 },
    traits: [],
  },
  {
    id: "sprinter",
    ringName: "자칭 번개",
    realName: "데본 슬로우먼",
    country: "JM",
    background: "본인 말로는 100m 9초대. 기록지는 아무도 못 봤다.",
    build: "skinny",
    twist: "스프린터 체형인데 로스터에서 제일 느리다",
    stats: { power: 7, speed: 1, technique: 4, toughness: 8, stamina: 6 },
    traits: ["IRON_CHIN"],
  },
  {
    id: "samba",
    ringName: "카니발",
    realName: "히카르두 삼바",
    country: "BR",
    background: "춤추다 보면 경기가 끝나 있다. 본인도 왜 이겼는지 모른다.",
    build: "lean",
    twist: null,
    stats: { power: 5, speed: 9, technique: 7, toughness: 4, stamina: 8 },
    traits: ["DRUNKEN"],
  },
  {
    id: "groundgame",
    ringName: "바닥 장인",
    realName: "마르셀루 바닥",
    country: "BR",
    background: "주짓수 검은 띠. 넘어지면 오히려 신난다.",
    build: "muscular",
    twist: null,
    stats: { power: 6, speed: 4, technique: 8, toughness: 7, stamina: 7 },
    traits: ["SECOND_WIND"],
  },
  {
    id: "burrito",
    ringName: "엘 부리토 그란데",
    realName: "본명 비공개",
    country: "MX",
    background: "마스크 속 얼굴은 엄마도 모른다.",
    build: "chubby",
    twist: "배 나온 레슬러인데 날아다닌다",
    stats: { power: 6, speed: 9, technique: 6, toughness: 5, stamina: 5 },
    traits: ["SHOWBOAT"],
  },
  {
    id: "streamer",
    ringName: "구독과 좋아요",
    realName: "브랜든 클릭스",
    country: "US",
    background: "경기 중에도 라이브 방송을 켠다. 동시 시청자 3명.",
    build: "lean",
    twist: null,
    stats: { power: 5, speed: 7, technique: 4, toughness: 4, stamina: 5 },
    traits: ["SHOWBOAT", "DIRTY"],
  },
  {
    id: "brisket",
    ringName: "로우 앤 슬로우",
    realName: "빌리 브리스킷",
    country: "US",
    background: "고기를 16시간 굽는 남자. 경기도 천천히 익힌다.",
    build: "giant",
    twist: null,
    stats: { power: 9, speed: 3, technique: 5, toughness: 8, stamina: 7 },
    traits: ["SLOW_STARTER"],
  },
  {
    id: "sorry",
    ringName: "미안합니다",
    realName: "데릭 쏘리",
    country: "CA",
    background: "때릴 때마다 사과한다. 진심이라서 더 무섭다.",
    build: "average",
    twist: null,
    stats: { power: 6, speed: 6, technique: 6, toughness: 6, stamina: 6 },
    traits: ["COUNTER"],
  },
  {
    id: "earlgrey",
    ringName: "오후 네 시",
    realName: "에드워드 얼그레이 경",
    country: "GB",
    background: "4시 정각이면 경기 중에도 홍차를 마신다.",
    build: "lean",
    twist: null,
    stats: { power: 5, speed: 6, technique: 9, toughness: 6, stamina: 6 },
    traits: ["IRON_CHIN"],
  },
  {
    id: "clover",
    ringName: "네잎클로버",
    realName: "패디 맥러키",
    country: "IE",
    background: "평생 운 하나로 살아왔다. 오늘도 운에 건다.",
    build: "average",
    twist: null,
    stats: { power: 5, speed: 4, technique: 4, toughness: 6, stamina: 6 },
    traits: ["LUCKY_PUNCH"],
  },
  {
    id: "mime",
    ringName: "보이지 않는 벽",
    realName: "피에르 실랑스",
    country: "FR",
    background: "보이지 않는 벽을 짚는다. 가끔은 진짜로 막힌다.",
    build: "skinny",
    twist: "깡마르고 날렵해 보이는데 슬로모션처럼 느리다",
    stats: { power: 3, speed: 2, technique: 8, toughness: 5, stamina: 6 },
    traits: ["STONEWALL"],
  },
  {
    id: "oven",
    ringName: "화덕",
    realName: "안토니오 마르게리타",
    country: "IT",
    background: "400도 화덕 앞에서 20년. 열 받으면 더 세진다.",
    build: "chubby",
    twist: null,
    stats: { power: 7, speed: 5, technique: 6, toughness: 7, stamina: 9 },
    traits: ["BERSERK"],
  },
  {
    id: "punctual",
    ringName: "칼퇴",
    realName: "클라우스 펑크틀리히",
    country: "DE",
    background: "1초도 더 싸우지 않는다. 정시에 끝나는 판정을 사랑한다.",
    build: "average",
    twist: null,
    stats: { power: 6, speed: 6, technique: 9, toughness: 7, stamina: 7 },
    traits: [],
  },
  {
    id: "viking",
    ringName: "북극 대구",
    realName: "군나르 피스크손",
    country: "IS",
    background: "영하 20도 바다에서 대구를 맨손으로 잡는다.",
    build: "giant",
    twist: "바이킹 덩치인데 턱이 유리다",
    stats: { power: 9, speed: 5, technique: 5, toughness: 2, stamina: 7 },
    traits: ["GLASS_JAW"],
  },
  {
    id: "sauna",
    ringName: "120도",
    realName: "미카 뢰윌뤼",
    country: "FI",
    background: "사우나 120도에서 세 시간을 버틴다. 땀이 날수록 눈이 돈다.",
    build: "lean",
    twist: null,
    stats: { power: 7, speed: 6, technique: 6, toughness: 7, stamina: 8 },
    traits: ["BERSERK"],
  },
];

export function getUndergroundFighter(fighterId: string): UndergroundFighter {
  const fighter = undergroundRoster.find((entry) => entry.id === fighterId);

  if (!fighter) {
    throw new Error(`Unknown underground fighter: ${fighterId}`);
  }

  return fighter;
}

export function assertUndergroundFighter(fighter: UndergroundFighter) {
  for (const key of undergroundStatKeys) {
    const value = fighter.stats[key];

    if (
      !Number.isInteger(value) ||
      value < undergroundStatRange.min ||
      value > undergroundStatRange.max
    ) {
      throw new Error(
        `Fighter ${fighter.id} has ${key} ${value}; stats run from ${undergroundStatRange.min} to ${undergroundStatRange.max}.`,
      );
    }
  }

  for (const trait of fighter.traits) {
    if (!undergroundTraits.includes(trait)) {
      throw new Error(`Fighter ${fighter.id} has unknown trait ${trait}.`);
    }
  }

  if (!undergroundBuilds.includes(fighter.build)) {
    throw new Error(`Fighter ${fighter.id} has unknown build ${fighter.build}.`);
  }

  if (!/^[A-Z]{2}$/.test(fighter.country)) {
    throw new Error(
      `Fighter ${fighter.id} has country ${fighter.country}; use an ISO 3166-1 alpha-2 code.`,
    );
  }
}
