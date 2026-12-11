import { type RacingCard } from "./racing-card.js";
import {
  getRacingCrowdRank,
  getRacingDistanceBand,
  getRacingMarketChances,
  type RacingStableRecords,
} from "./racing-form.js";
import { createRacingRandom } from "./racing-random.js";
import {
  getRacingExpectedRank,
  getRacingSelectionCount,
  isRacingTicketWinner,
  orderRacingSelections,
} from "./racing-tickets.js";
import type { RacingBetType } from "./socket-events.js";

// BK Derby's tipsters sell a pick for each race: the three horses they expect
// first, second and third, so a player can build any ticket from it.
//
// Each tipster reads the race's own result, which is drawn before any pick is
// sold, as well as their skill allows: their pick for first is the true
// winner with the chance their skill gives, and otherwise their own read of
// the card, which is also their pick for second and third.
//
// - The Chairman, the dearest by far, owns racehorses and is in-laws with a
//   trainer, so he hears each horse's day and form, which nobody else can
//   see. His first pick wins about 60% of races and finishes in the first two
//   (a place ticket) about 75% of the time.
// - The All-in Gentleman lost his house lately. He now backs only the two
//   horses the crowd likes least, the one he likes better in the paddock
//   first: about 35% and 45%, but his winners pay well.
// - Excel Manager Oh reads the records by distance: about 42% and 63%, where
//   the crowd's favorite manages 28% and 53%.
// - The Racetrack Regular, the cheapest, picks what he dreamt: about 20% and
//   36%, worse than backing the favorite, though his winners pay well.
//
// The dearer the pick, the more a win ticket on it returns on average. The
// screen shows no hit rates: players find the tipsters out for themselves.
//
// A tip depends only on the card, the records before the race, the race's
// seed and its result, so a race always gets the same tips.

// Stored with every pick a device buys, so an id stays when the tipster
// behind it changes: "granny" is the All-in Gentleman and "dream" the
// Racetrack Regular.
export type RacingTipsterId = "chairman" | "granny" | "excel" | "dream";

export type RacingTipster = {
  id: RacingTipsterId;
  // How they are doing lately, shown before the name: why a tipster hits as
  // often as they do.
  epithet: string;
  name: string;
  // A pick for one race, in points.
  price: string;
  // How often, in percent, the pick for first wins, and finishes in the
  // first two: the tipster's long-run rates, measured over many races. Not
  // shown to players.
  winRate: number;
  placeRate: number;
  motto: string;
  // Their profile: the name they were born with, and who they are.
  realName: string;
  profile: string;
};

export type RacingTip = {
  tipsterId: RacingTipsterId;
  // The horses the tipster expects first, second and third.
  entryNumbers: number[];
  line: string;
};

// A race to score the tipsters on: its result and their picks.
export type RacingScoredRace = {
  // Entry numbers, winner first.
  finishOrder: readonly number[];
  tips: ReadonlyArray<Pick<RacingTip, "tipsterId" | "entryNumbers">>;
};

export type RacingTipsterRecord = {
  tipsterId: RacingTipsterId;
  races: number;
  // Races where the ticket made from the pick won, by bet type.
  hits: Record<RacingBetType, number>;
};

// How many races a tipster's record covers.
export const RACING_TIPSTER_RECORD_RACE_COUNT = 30;

// Every ticket a pick can make: the first one, two or three of its horses.
export const RACING_TIP_BET_TYPES: readonly RacingBetType[] = [
  "WIN",
  "PLACE",
  "QUINELLA",
  "EXACTA",
  "QUINELLA_PLACE",
  "TRIO",
  "TRIFECTA",
];

export const RACING_TIPSTERS: readonly RacingTipster[] = [
  {
    id: "chairman",
    epithet: "조교사랑 사돈 맺은",
    name: "마주 회장님",
    price: "100000",
    winRate: 60,
    placeRate: 75,
    motto: "말이 이기면, 제 말이 맞는 겁니다.",
    realName: "정보통",
    profile: "68세 · 말 열두 마리 주인, VIP석 고정",
  },
  {
    id: "granny",
    epithet: "최근 집 날린",
    name: "올인 신사",
    price: "3000",
    winRate: 35,
    placeRate: 45,
    motto: "언제든 끊을 수 있습니다. 이번 경주만 보고요.",
    realName: "전재산",
    profile: "49세 · 남은 건 양복 한 벌",
  },
  {
    id: "excel",
    epithet: "정품 인증 풀린",
    name: "엑셀 오과장",
    price: "1000",
    winRate: 42,
    placeRate: 63,
    motto: "데이터는 거짓말을 안 합니다. 가끔 제가 할 뿐.",
    realName: "오차범",
    profile: "42세 · 13년째 과장, 오늘도 야근",
  },
  {
    id: "dream",
    epithet: "출입 금지 당한",
    name: "경마장 죽돌이",
    price: "200",
    winRate: 20,
    placeRate: 36,
    motto: "꿈은 크게, 마권은 삼쌍승.",
    realName: "한방만",
    profile: "58세 · 20년째 본전 찾는 중",
  },
];

type TipInput = {
  card: RacingCard;
  records: RacingStableRecords;
  seed: string;
  finishOrder: readonly number[];
};

type TipsterRead = {
  // The chance the pick for first is the race's true winner.
  winnerInsight: number;
  // The tipster's own read: every horse, best first.
  read: (input: TipInput, random: () => number) => number[];
  line: (input: TipInput, picks: number[], random: () => number) => string;
};

const bandLabels = ["단거리", "중거리", "장거리"] as const;
// The manager trusts a distance band's average as much as this many races of
// the horse's career, so a band he has seen little of leans on the career.
const excelBandPriorStarts = 3;
// The gentleman calls a horse a long shot when the crowd gives it less than
// this chance, about 10x odds.
const longShotMarketChance = 0.09;
// Since losing his house the gentleman backs only this many of the horses the
// crowd likes least.
const gentlemanLongShotCount = 2;

const chairmanLines = [
  "{a}번 마방에서 직접 듣고 왔습니다. 여기서만 하는 얘기입니다.",
  "사돈이 그러더군요. 오늘은 {a}번 몸이 가볍답니다.",
  "VIP석에선 다 보입니다. {a}-{b}-{c}.",
  "{a}번 기수가 어젯밤 일찍 잤답니다. 그게 다입니다.",
  "10만 포인트짜리 얘기입니다. {a}번. 남한테는 말하지 마세요.",
  "제 말이 안 뛰어도 압니다. {a}-{b}-{c} 순서입니다.",
] as const;

const gentlemanLines = {
  form: [
    "{a}번, 요즘 걸음이 다릅니다. 올라오는 말은 냄새부터 다르죠.",
    "{a}번 상승세입니다. 오르는 건 타야죠. 제 빚도 오르는 중이고요.",
    "요즘 {a}번 물이 올랐습니다. 저도 한때는 그랬습니다.",
  ],
  day: [
    "패독에서 {a}번을 봤습니다. 털에 윤기가 흐르더군요. 제 구두처럼.",
    "{a}번 오늘 눈빛이 살아 있습니다. 저는 사흘째 못 잤습니다만.",
    "{a}번 발걸음이 가볍습니다. 제 지갑처럼요.",
  ],
  longShot: [
    "다들 {a}번을 버렸군요. 버림받은 눈빛, 제가 잘 압니다.",
    "배당판이 {a}번을 무시하네요. 큰돈은 늘 거기서 나옵니다.",
    "집 날리고 깨달았습니다. 인생은 한 방, {a}번입니다.",
    "{a}번 배당이면 집 한 채 다시 삽니다. 이번엔 진짜입니다.",
  ],
  plain: [
    "{a}번. 이 양복 걸고 말씀드립니다. 마지막 남은 양복입니다.",
    "이번에 {a}번만 맞히면 진짜 끊습니다. 진짜로요.",
    "잃은 적은 없습니다. 아직 못 땄을 뿐이죠. {a}번입니다.",
    "집은 날렸어도 감은 살아 있습니다. {a}번.",
  ],
} as const;

const excelLines = [
  "{band} 평균 {rank}위. 피벗 테이블이 {a}-{b}-{c}를 가리킵니다.",
  "부장님 몰래 VLOOKUP 돌렸습니다. {a}, {b}, {c}. 결재 바랍니다.",
  "{a}번 {band} 평균 {rank}위. 통계적으로 유의미합니다. 아마도요.",
  "조건부 서식이 빨갛게 칠한 세 마리, {a}번, {b}번, {c}번입니다.",
  "데이터는 거짓말을 안 합니다. {a}-{b}-{c}. 틀리면 엑셀 탓입니다.",
  "시트 47장 분석 끝. 결론은 {a}-{b}-{c}. 야근 수당은 안 나옵니다.",
] as const;

const dreamLines = [
  "어젯밤 꿈에 {aName} 녀석이 우리 집 냉장고를 열고 있었다. 계시다. {a}-{b}-{c}.",
  "로또 번호 뽑고 남은 숫자가 {a}, {b}, {c}. 버리기 아까워서.",
  "오늘 아침 계란 노른자가 두 개였다. 그러므로 {a}-{b}-{c}. 반박 시 니 말이 맞음.",
  "꿈에 말 세 마리가 줄넘기를 했는데 순서가 {a}, {b}, {c}번이었다.",
  "점심에 짬뽕 곱빼기 먹었다. 곱빼기는 곧 삼쌍승. 번호는 느낌이다. {a}-{b}-{c}.",
  "꿈에서 {a}번이 나한테 돈을 빌려 갔다. 갚으러 1등으로 올 거다. {a}-{b}-{c}.",
  "꿈에 조상님이 숫자 세 개를 불러 주셨다. {a}, {b}, {c}. 근데 좀 졸린 목소리였다.",
  "이 경마장에서만 20년 죽쳤다. 감으로 간다. {a}-{b}-{c}.",
  "이번에 {a}-{b}-{c} 터지면 딱 본전이다. 본전 찾으면 끊는다.",
] as const;

const tipsterReads: Record<RacingTipsterId, TipsterRead> = {
  // Each horse's day and form: its true strength.
  chairman: {
    winnerInsight: 0.41,
    read: ({ card }) =>
      card.entries
        .slice()
        .sort(byStrength)
        .map((entry) => entry.number),
    line: (_input, picks, random) => {
      const [a, b, c] = picks as [number, number, number];

      return fillLine(pickLine(chairmanLines, random), {
        a: String(a),
        b: String(b),
        c: String(c),
      });
    },
  },
  // The horses the crowd likes least, the strongest of them first, then the
  // rest by strength.
  granny: {
    winnerInsight: 0.26,
    read: (input) => {
      const chances = getMarketChances(input);
      const longShots = input.card.entries
        .map((entry, index) => ({ entry, chance: chances[index] ?? 0 }))
        .sort(
          (left, right) =>
            left.chance - right.chance ||
            left.entry.number - right.entry.number,
        )
        .slice(0, gentlemanLongShotCount)
        .map(({ entry }) => entry);
      const rest = input.card.entries.filter(
        (entry) => !longShots.includes(entry),
      );

      return [...longShots.sort(byStrength), ...rest.sort(byStrength)].map(
        (entry) => entry.number,
      );
    },
    line: (input, picks, random) => {
      const [first] = picks as [number];
      const index = input.card.entries.findIndex(
        (entry) => entry.number === first,
      );
      const entry = input.card.entries[index];
      const marketChance = getMarketChances(input)[index] ?? 0;
      const lines =
        marketChance < longShotMarketChance
          ? gentlemanLines.longShot
          : (entry?.formTrend ?? 0) >= 1.5
            ? gentlemanLines.form
            : (entry?.condition ?? 0) >= 1
              ? gentlemanLines.day
              : gentlemanLines.plain;

      return fillLine(pickLine(lines, random), { a: String(first) });
    },
  },
  // The best average at the race's distance band.
  excel: {
    winnerInsight: 0.19,
    read: (input) =>
      getExcelEstimates(input)
        .sort(
          (left, right) =>
            left.estimate - right.estimate || left.number - right.number,
        )
        .map((estimate) => estimate.number),
    line: (input, picks, random) => {
      const [a, b, c] = picks as [number, number, number];
      const estimate = getExcelEstimates(input).find(
        (candidate) => candidate.number === a,
      );

      return fillLine(pickLine(excelLines, random), {
        a: String(a),
        b: String(b),
        c: String(c),
        band: bandLabels[getRacingDistanceBand(input.card.distanceM)],
        rank: (estimate?.estimate ?? 3.5).toFixed(1),
      });
    },
  },
  // Whatever he dreamt.
  dream: {
    winnerInsight: 0.04,
    read: ({ card }, random) => {
      const numbers = card.entries.map((entry) => entry.number);

      for (let index = numbers.length - 1; index > 0; index -= 1) {
        const pick = Math.floor(random() * (index + 1));

        [numbers[index], numbers[pick]] = [
          numbers[pick] as number,
          numbers[index] as number,
        ];
      }

      return numbers;
    },
    line: (input, picks, random) => {
      const [a, b, c] = picks as [number, number, number];
      const first = input.card.entries.find((entry) => entry.number === a);

      return fillLine(pickLine(dreamLines, random), {
        a: String(a),
        b: String(b),
        c: String(c),
        aName: first?.name ?? `${a}번`,
      });
    },
  },
};

export function getRacingTipster(tipsterId: string) {
  return RACING_TIPSTERS.find((tipster) => tipster.id === tipsterId) ?? null;
}

export function isRacingTipsterId(value: unknown): value is RacingTipsterId {
  return RACING_TIPSTERS.some((tipster) => tipster.id === value);
}

// Every tipster's pick for a race whose result is drawn: `finishOrder` holds
// its entry numbers, winner first.
export function getRacingTips(input: TipInput): RacingTip[] {
  return RACING_TIPSTERS.map((tipster) => {
    const tipsterRead = tipsterReads[tipster.id];
    const random = createRacingRandom(
      `bk-derby-tip:${tipster.id}:${input.seed}`,
    );
    const knowsWinner = random() < tipsterRead.winnerInsight;
    const read = tipsterRead.read(input, random);
    const first = (knowsWinner ? input.finishOrder[0] : read[0]) as number;
    const picks = [
      first,
      ...read.filter((number) => number !== first).slice(0, 2),
    ];

    return {
      tipsterId: tipster.id,
      entryNumbers: picks,
      line: tipsterRead.line(input, picks, random),
    };
  });
}

// The ticket a pick makes for a bet type, in settlement order.
export function getRacingTipSelection(
  entryNumbers: readonly number[],
  betType: RacingBetType,
) {
  return orderRacingSelections(
    betType,
    entryNumbers.slice(0, getRacingSelectionCount(betType)),
    (number) => number,
  );
}

// Whether the ticket a pick makes for a bet type won the race.
export function isRacingTipHit(
  entryNumbers: readonly number[],
  betType: RacingBetType,
  finishOrder: readonly number[],
) {
  const selection = getRacingTipSelection(entryNumbers, betType);

  return isRacingTicketWinner(
    betType,
    selection.map((number, index) => {
      const rank = finishOrder.indexOf(number) + 1;

      return {
        rank: rank > 0 ? rank : null,
        expectedRank: getRacingExpectedRank(betType, index),
      };
    }),
    finishOrder.length,
  );
}

// Every tipster's record over the races given.
export function scoreRacingTipsters(
  races: readonly RacingScoredRace[],
): RacingTipsterRecord[] {
  return RACING_TIPSTERS.map((tipster) => {
    const hits = Object.fromEntries(
      RACING_TIP_BET_TYPES.map((betType) => [betType, 0]),
    ) as Record<RacingBetType, number>;
    let count = 0;

    for (const race of races) {
      const tip = race.tips.find(
        (candidate) => candidate.tipsterId === tipster.id,
      );

      if (!tip) {
        continue;
      }

      count += 1;

      for (const betType of RACING_TIP_BET_TYPES) {
        if (isRacingTipHit(tip.entryNumbers, betType, race.finishOrder)) {
          hits[betType] += 1;
        }
      }
    }

    return { tipsterId: tipster.id, races: count, hits };
  });
}

// The crowd's chance for each horse on the card, in card order.
function getMarketChances({ card, records }: TipInput) {
  return getRacingMarketChances(
    card.entries.map((entry) => entry.horseId),
    records,
    card.distanceM,
  );
}

// Strongest first: the horse's true chance on the day.
function byStrength(
  left: RacingCard["entries"][number],
  right: RacingCard["entries"][number],
) {
  return (
    right.winProbability - left.winProbability || left.number - right.number
  );
}

// Where the manager expects each horse to finish at the race's distance band.
function getExcelEstimates({ card, records }: TipInput) {
  const band = getRacingDistanceBand(card.distanceM);

  return card.entries.map((entry) => {
    const record = records[entry.horseId];
    const career = getRacingCrowdRank(
      record ? { ...record, recent: [] } : undefined,
    );
    const bandRecord = record?.bands[band] ?? { starts: 0, rankTotal: 0 };

    return {
      number: entry.number,
      estimate:
        (bandRecord.rankTotal + career * excelBandPriorStarts) /
        (bandRecord.starts + excelBandPriorStarts),
    };
  });
}

function pickLine(lines: readonly string[], random: () => number) {
  return lines[Math.floor(random() * lines.length)] ?? lines[0] ?? "";
}

function fillLine(template: string, values: Record<string, string>) {
  return template.replace(
    /\{(\w+)\}/g,
    (match, key: string) => values[key] ?? match,
  );
}
