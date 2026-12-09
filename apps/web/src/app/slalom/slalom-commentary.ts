import {
  getOtherSlalomSide,
  slalomSides,
  type SlalomDecision,
  type SlalomRace,
  type SlalomRaceEvent,
  type SlalomSide,
} from "@bk-games/shared/src/slalom-local";

// What the BK Slalom commentary says: a Korean line for the race events (the
// 중계 list), the English callouts that pop over the riders, and how the
// times, gaps, and results read on the clock, the result board, and the race
// card. Only events the playback has reached are told: the loser's run goes
// on unseen past the end of the replay, so its later events never show.

export const slalomSideNames: Record<SlalomSide, string> = {
  RED: "레드",
  BLUE: "블루",
};

// Both names end in a vowel, so they take 가, 는, 를.
function name(side: SlalomSide) {
  return slalomSideNames[side];
}

// 을 or 를 after a gate number, as it is read aloud: 기문 10을, 기문 9를.
function withObject(gate: number) {
  return `${gate}${[2, 4, 5, 9].includes(gate % 10) ? "를" : "을"}`;
}

// ---- times

// Seconds truncated to `digits` decimals, as timing boards show them. Times
// are stored to 1/1000 s, so the nudge only guards against float error.
function truncate(seconds: number, digits: 2 | 3) {
  const scale = digits === 2 ? 100 : 1000;

  return Math.floor(seconds * scale + 1e-6) / scale;
}

// The race clock: "0:12.71", truncated to hundredths.
export function formatSlalomClock(seconds: number) {
  const t = truncate(Math.max(0, seconds), 2);
  const minutes = Math.floor(t / 60);
  const rest = t - minutes * 60;

  return `${minutes}:${rest.toFixed(2).padStart(5, "0")}`;
}

// Two times side by side read to hundredths, or to thousandths when the
// hundredths alone would tie them: a dead heat to 1/1000 s reads as one too,
// never as two equal hundredths. A race that goes to the photo-finish review
// (`photoReview`, the plan's reviewWall set) reads to thousandths throughout,
// so the boards, the 중계 and the card give the times and the gap the photo
// gave.
export function getSlalomTimeDigits(
  a: number | null,
  b: number | null,
  photoReview = false,
): 2 | 3 {
  return a !== null &&
    b !== null &&
    (photoReview || truncate(a, 2) === truncate(b, 2))
    ? 3
    : 2;
}

export function formatSlalomTime(seconds: number, digits: 2 | 3 = 2) {
  return truncate(seconds, digits).toFixed(digits);
}

// How far `later` is behind `earlier`, as the two times read on the board.
export function formatSlalomGapBetween(
  earlier: number,
  later: number,
  digits: 2 | 3,
) {
  return Math.max(
    0,
    truncate(later, digits) - truncate(earlier, digits),
  ).toFixed(digits);
}

// A split as the plate over the course and the 중계 read it, like an Olympic
// timing board: the riders in the order they went through the gate, each
// with their time to it from the start, and how far the second is behind,
// taken from the two times as they read so the gap is always the difference
// of the times beside it. To hundredths, or thousandths when the hundredths
// tie, as on the boards, but never to thousandths because the race goes to
// the photo-finish review: a split must not give that away. Riders level to
// 1/1000 s are both first, red then blue, with no gap.
export type SlalomSplitRow = {
  side: SlalomSide;
  place: 1 | 2;
  time: string;
  // For the second: how far behind the first ("0.15"); otherwise null.
  gap: string | null;
};

export function readSlalomSplit(
  race: SlalomRace,
  event: SlalomRaceEvent,
): SlalomSplitRow[] {
  const first = event.side;
  const second = getOtherSlalomSide(first);
  const index = (event.split ?? 1) - 1;
  // Both riders are through the gate when its split is taken (the event's
  // time is the second's); the event stands in should a record lack one.
  const secondTime = race.riders[second].splits[index] ?? event.t;
  const firstTime =
    race.riders[first].splits[index] ?? secondTime - (event.gap ?? 0);
  const digits = getSlalomTimeDigits(firstTime, secondTime);
  const gap = formatSlalomGapBetween(firstTime, secondTime, digits);

  if (Number(gap) === 0) {
    const time = formatSlalomTime(firstTime, digits);

    return slalomSides.map(
      (side): SlalomSplitRow => ({ side, place: 1, time, gap: null }),
    );
  }

  return [
    {
      side: first,
      place: 1,
      time: formatSlalomTime(firstTime, digits),
      gap: null,
    },
    {
      side: second,
      place: 2,
      time: formatSlalomTime(secondTime, digits),
      gap,
    },
  ];
}

// ---- results

export type SlalomOutcome = {
  winner: SlalomSide;
  decidedBy: SlalomDecision;
  // To 1/1000 s; null for a rider out of the race.
  times: Record<SlalomSide, number | null>;
  // Gates passed, 0 to 20.
  gates: Record<SlalomSide, number>;
};

// How the race was won, in a few words: "0.13초 차", "0.016초 차" after a
// photo-finish review (`photoReview`), "블루 실격", "블루 미완주", or "두
// 선수 모두 완주 못 함".
export function describeSlalomWin(outcome: SlalomOutcome, photoReview = false) {
  const loser = getOtherSlalomSide(outcome.winner);
  const won = outcome.times[outcome.winner];
  const lost = outcome.times[loser];

  if (won === null) return "두 선수 모두 완주 못 함";
  // A dead heat to 1/1000 s goes to the first across the line, on the photo.
  if (lost === won) return "1/1000초까지 같은 기록 · 사진 판정";
  if (lost !== null) {
    return `${formatSlalomGapBetween(won, lost, getSlalomTimeDigits(won, lost, photoReview))}초 차`;
  }
  if (outcome.decidedBy === "dsq") return `${name(loser)} 실격`;
  if (outcome.decidedBy === "dnf") return `${name(loser)} 미완주`;

  return `${name(loser)} 완주 못 함`;
}

// How the backed side lost: "블루가 0.21초 먼저 들어왔어요" (to 1/1000 s
// after a photo-finish review, `photoReview`), "레드가 실격됐어요".
export function describeSlalomLoss(
  outcome: SlalomOutcome,
  pick: SlalomSide,
  photoReview = false,
) {
  const won = outcome.times[outcome.winner];
  const lost = outcome.times[pick];

  if (won !== null && lost === won) {
    return `1/1000초까지 같은 기록, 사진 판정으로 ${name(outcome.winner)}가 이겼어요`;
  }
  if (won !== null && lost !== null) {
    return `${name(outcome.winner)}가 ${formatSlalomGapBetween(won, lost, getSlalomTimeDigits(won, lost, photoReview))}초 먼저 들어왔어요`;
  }
  if (won === null) {
    // Both out: more gates passed wins, then the earlier through the last.
    return outcome.gates[outcome.winner] === outcome.gates[pick]
      ? "둘 다 완주 못 했고 같은 기문 수에서 늦게 지나 졌어요"
      : "둘 다 완주 못 했고 기문 수에서 졌어요";
  }
  if (outcome.decidedBy === "dsq") return `${name(pick)}가 실격됐어요`;

  return `${name(pick)}가 완주하지 못했어요`;
}

// ---- the 중계 list

export type SlalomTone = "fin" | "alert" | "plain";

export type SlalomFeedItem = {
  key: string;
  // Race time of the event, in seconds.
  t: number;
  // The side the line is about.
  side: SlalomSide;
  text: string;
  tone: SlalomTone;
};

// A start at least this quick is called a fast start.
export const SLALOM_FAST_START = 0.1;

// A finish line: for a race under the photo-finish review (`photoReview`)
// the times and the gap read to 1/1000 s and the winner's line says the
// photo decided it.
function describeFinish(
  race: SlalomRace,
  event: SlalomRaceEvent,
  photoReview: boolean,
): string {
  const side = event.side;
  const other = getOtherSlalomSide(side);
  const me = race.riders[side];
  const them = race.riders[other];
  const time = me.time ?? event.time ?? event.t;

  if (side === race.winner) {
    if (them.time === null) {
      const line = `결승! ${name(side)}가 ${formatSlalomTime(time)}초로 들어왔어요`;
      // The other rider can still be on the course and go out after this:
      // that is told when it happens on screen.
      const exit = race.events.find(
        (candidate) =>
          (candidate.type === "dsq" || candidate.type === "dnf") &&
          candidate.side === other,
      );

      if (!exit || exit.t > event.t) return line;

      return `${line} · ${name(other)} ${exit.type === "dsq" ? "실격" : "미완주"}`;
    }
    if (race.margin === 0) {
      return `결승! 1/1000초까지 같은 기록, 사진 판정으로 ${name(side)}가 이겼어요`;
    }

    const gap = formatSlalomGapBetween(
      time,
      them.time,
      getSlalomTimeDigits(time, them.time, photoReview),
    );

    return photoReview
      ? `결승! 사진 판정 끝에 ${name(side)}가 ${gap}초 차로 이겼어요`
      : `결승! ${name(side)}가 ${gap}초 차로 이겼어요`;
  }

  const best = them.time;

  if (best === null) {
    return `${name(side)} 결승 · ${formatSlalomTime(time)}초`;
  }

  const digits = getSlalomTimeDigits(best, time, photoReview);

  return `${name(side)} 결승 · ${formatSlalomTime(time, digits)}초 (+${formatSlalomGapBetween(best, time, digits)})`;
}

function describe(
  race: SlalomRace,
  event: SlalomRaceEvent,
  photoReview: boolean,
): { text: string; tone: SlalomTone } | null {
  const n = name(event.side);
  const gate = event.gate ?? 0;

  switch (event.type) {
    case "start": {
      const reaction = event.reaction ?? event.t;
      // Truncated like every time on the boards, so a fast start never
      // reads 0.10.
      const seconds = formatSlalomTime(reaction);

      if (reaction < SLALOM_FAST_START) {
        return { text: `${n} 빠른 스타트! 반응 ${seconds}초`, tone: "plain" };
      }

      return { text: `${n} 출발, 반응 ${seconds}초`, tone: "plain" };
    }
    case "split": {
      // The same numbers as the split plate over the course.
      const [first, second] = readSlalomSplit(race, event);

      return {
        text:
          second.gap === null
            ? `기문 ${gate} 중간 기록: 두 선수 동시 통과!`
            : `기문 ${gate} 중간 기록: ${name(first.side)}가 ${second.gap}초 앞서요`,
        tone: "plain",
      };
    }
    case "leadChange":
      // Never told: in a close race who is ahead is the viewer's to judge.
      return null;
    case "late":
      return {
        text: `${n}, 기문 ${gate}에서 라인이 늦어 ${(event.loss ?? 0).toFixed(2)}초를 잃었어요`,
        tone: "plain",
      };
    case "edge":
      return { text: `${n}, 기문 ${gate}에서 엣지가 걸렸어요!`, tone: "alert" };
    case "fall":
      return { text: `${n}, 기문 ${gate}에서 넘어졌어요!`, tone: "alert" };
    case "getUp": {
      // A rider who slid over the line after a fall gets up past it.
      const crossed = race.events.some(
        (other) =>
          other.type === "finish" &&
          other.side === event.side &&
          other.t <= event.t,
      );

      return {
        text: crossed
          ? `${n}, 결승선을 지나 다시 일어났어요`
          : `${n}, 다시 일어나 내려가요`,
        tone: "plain",
      };
    }
    case "miss":
      return {
        text: `${n}, 기문 ${withObject(gate)} 놓쳤어요!`,
        tone: "alert",
      };
    case "dsq":
      return { text: `${n} 실격! 기문 심판이 깃발을 들었어요`, tone: "alert" };
    case "dnf":
      return { text: `${n}, 일어나지 못해요. 미완주(DNF)`, tone: "alert" };
    case "finish":
      return {
        text: describeFinish(race, event, photoReview),
        tone: event.side === race.winner ? "fin" : "plain",
      };
    default:
      // photoFinish: a race that goes to the photo-finish review says so in
      // the winner's finish line; a close finish short of it has no line.
      return null;
  }
}

export type SlalomFeedOptions = {
  // The race goes to the photo-finish review (the plan's reviewWall set):
  // its finish lines read to 1/1000 s, as the photo did, and the winner's
  // says the photo decided it.
  photoReview?: boolean;
  // Leave both finish lines out: a photo-finish review holds them back
  // until its result is in.
  holdFinishes?: boolean;
};

// The 중계 list at race time t, newest first.
export function buildSlalomFeed(
  race: SlalomRace,
  t: number,
  options: SlalomFeedOptions = {},
): SlalomFeedItem[] {
  const items: SlalomFeedItem[] = [];

  for (let index = 0; index < race.events.length; index += 1) {
    const event = race.events[index];

    if (event.t > t) break;
    if (options.holdFinishes && event.type === "finish") continue;

    const line = describe(race, event, options.photoReview ?? false);

    if (line) {
      items.push({ key: String(index), t: event.t, side: event.side, ...line });
    }
  }

  // Both riders out: the race goes to the one with more gates.
  const winner = race.riders[race.winner];

  if (winner.time === null && race.decidedAt <= t) {
    const loser = race.riders[getOtherSlalomSide(race.winner)];

    items.push({
      key: "decision",
      t: race.decidedAt,
      side: race.winner,
      text:
        winner.gates > loser.gates
          ? `둘 다 완주하지 못했어요. 기문을 더 많이 지난 ${name(race.winner)} 승리`
          : `둘 다 완주하지 못했어요. 기문 ${withObject(winner.gates)} 먼저 지난 ${name(race.winner)} 승리`,
      tone: "fin",
    });
  }

  return items.reverse();
}

// ---- callouts over the riders

export type SlalomCallout = {
  key: string;
  // Race time it pops up.
  t: number;
  side: SlalomSide;
  label: string;
  flag: boolean;
};

// Every callout of the race, in time order: a fast start, an edge catch, a
// fall, a disqualification, a rider staying down. A lead change has none,
// like its line in the 중계 list. A race that goes to the photo-finish
// review has its own, over both riders (see the stage).
export function getSlalomCallouts(race: SlalomRace): SlalomCallout[] {
  const callouts: SlalomCallout[] = [];

  race.events.forEach((event, index) => {
    const label =
      event.type === "start"
        ? (event.reaction ?? event.t) < SLALOM_FAST_START
          ? "FAST START"
          : null
        : event.type === "edge"
          ? "EDGE!"
          : event.type === "fall"
            ? "DOWN!"
            : event.type === "dsq"
              ? "DSQ"
              : event.type === "dnf"
                ? "DNF"
                : null;

    if (label) {
      callouts.push({
        key: String(index),
        t: event.t,
        side: event.side,
        label,
        flag: event.type === "dsq",
      });
    }
  });

  return callouts;
}

// The gate each side missed, from its disqualification.
export function getSlalomMissedGates(
  race: SlalomRace,
): Record<SlalomSide, number | null> {
  const missed: Record<SlalomSide, number | null> = { RED: null, BLUE: null };

  for (const event of race.events) {
    if (event.type === "dsq" && event.gate !== undefined) {
      missed[event.side] = event.gate;
    }
  }

  return missed;
}
