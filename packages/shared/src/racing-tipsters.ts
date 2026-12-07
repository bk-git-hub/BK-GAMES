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
// sold, as well as their grade allows: their pick for first is the true
// winner with the chance their grade gives, and otherwise their own read of
// the card, which is also their pick for second and third.
//
// - Face-reading Granny (gold) reads each horse's day and form from its face,
//   which nobody else can see. Her first pick wins about 60% of races and
//   finishes in the first two (a place ticket) about 75% of the time.
// - Excel Manager Oh (silver) reads the records by distance: about 40% and
//   58%, where the crowd's favorite manages 27% and 49%.
// - The Dream Master (bronze) picks what he dreamt: about 20% and 36%, worse
//   than backing the favorite, though his winners pay well.
//
// A tip depends only on the card, the records before the race, the race's
// seed and its result, so a race always gets the same tips.

export type RacingTipsterId = "granny" | "excel" | "dream";

export type RacingTipsterGrade = "GOLD" | "SILVER" | "BRONZE";

export type RacingTipster = {
  id: RacingTipsterId;
  name: string;
  grade: RacingTipsterGrade;
  // A pick for one race, in points.
  price: string;
  // How often, in percent, the pick for first wins, and finishes in the
  // first two: the grade's long-run rates, measured over many races.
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
    id: "granny",
    name: "관상 할매",
    grade: "GOLD",
    price: "3000",
    winRate: 60,
    placeRate: 75,
    motto: "말 관상만 오십 년이여. 우승마는 얼굴에 다 써 있어.",
    realName: "금복순",
    profile: "81세 · 경마장 앞 국밥집 50년째",
  },
  {
    id: "excel",
    name: "엑셀 오과장",
    grade: "SILVER",
    price: "1000",
    winRate: 40,
    placeRate: 58,
    motto: "데이터는 거짓말을 안 합니다. 가끔 제가 할 뿐.",
    realName: "오차범",
    profile: "42세 · 13년째 과장, 오늘도 야근",
  },
  {
    id: "dream",
    name: "개꿈 도사",
    grade: "BRONZE",
    price: "200",
    winRate: 20,
    placeRate: 36,
    motto: "꿈은 크게, 마권은 삼쌍승.",
    realName: "백일몽",
    profile: "자칭 300세 · 낮잠으로 득도",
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
// Granny calls a horse a long shot when the crowd gives it less than this
// chance, about 10x odds.
const longShotMarketChance = 0.09;

const grannyLines = {
  form: [
    "{a}번 눈빛 좀 봐. 요새 뭘 먹어도 먹은 눈이여.",
    "{a}번이 요즘 물이 올랐어. 할미 눈은 못 속여.",
    "{a}번 걸음걸이가 지난번이랑 딴판이여. 올라오는 말이여.",
  ],
  day: [
    "{a}번 털에 기름이 좔좔 흐르는구먼. 아침밥 두 그릇 먹었어.",
    "{a}번 콧구멍이 오늘 유난히 커. 숨 잘 쉬어지는 날이여.",
    "{a}번 귀가 쫑긋해. 저건 뛰고 싶어 환장한 귀여.",
  ],
  longShot: [
    "배당? 그런 거 몰라. 얼굴 보면 {a}번이여.",
    "다들 {a}번 무시하는디, 할미는 저 얼굴이 맘에 들어.",
  ],
  plain: [
    "이 할미가 말 얼굴만 오십 년을 봤어. {a}번이여.",
    "다들 얼굴이 시원찮은디 그나마 {a}번이 낫구먼.",
    "{a}번이 할미 보고 윙크했어. 아마도.",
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
] as const;

const tipsterReads: Record<RacingTipsterId, TipsterRead> = {
  // Each horse's day and form: its true strength.
  granny: {
    winnerInsight: 0.41,
    read: ({ card }) =>
      card.entries
        .slice()
        .sort(
          (left, right) =>
            right.winProbability - left.winProbability ||
            left.number - right.number,
        )
        .map((entry) => entry.number),
    line: (input, picks, random) => {
      const [first] = picks as [number];
      const index = input.card.entries.findIndex(
        (entry) => entry.number === first,
      );
      const entry = input.card.entries[index];
      const marketChance =
        getRacingMarketChances(
          input.card.entries.map((cardEntry) => cardEntry.horseId),
          input.records,
          input.card.distanceM,
        )[index] ?? 0;
      const lines =
        marketChance < longShotMarketChance
          ? grannyLines.longShot
          : (entry?.formTrend ?? 0) >= 1.5
            ? grannyLines.form
            : (entry?.condition ?? 0) >= 1
              ? grannyLines.day
              : grannyLines.plain;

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
