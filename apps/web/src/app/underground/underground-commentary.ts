import type {
  UndergroundBout,
  UndergroundBoutEvent,
  UndergroundCorner,
} from "@bk-games/shared/src/underground-local";

import {
  formatClock,
  undergroundFoulNames,
  undergroundStrikeNames,
  withParticle,
} from "./underground-format";

// The ringside commentary: one line for each moment worth calling, picked
// from the public timeline. The same bout always reads the same way.

export type UndergroundCommentaryLine = {
  key: string;
  round: number;
  clock: string;
  text: string;
  tone: "normal" | "big" | "finish";
};

type Names = Record<UndergroundCorner, string>;

function pick(options: readonly string[], index: number) {
  return options[index % options.length] ?? options[0] ?? "";
}

function other(corner: UndergroundCorner): UndergroundCorner {
  return corner === "RED" ? "BLUE" : "RED";
}

function describe(
  event: UndergroundBoutEvent,
  index: number,
  names: Names,
  bout: UndergroundBout,
): Omit<UndergroundCommentaryLine, "key" | "round" | "clock"> | null {
  switch (event.type) {
    case "ROUND_START":
      return event.round === 1
        ? {
            text: `공이 울렸다! ${withParticle(names.RED, "과와")} ${names.BLUE}, 지하 격투장 개막!`,
            tone: "big",
          }
        : {
            text: pick(
              [
                `${event.round}라운드 시작! 숨 고르기는 끝났다.`,
                `${event.round}라운드! 둘 다 다시 링 중앙으로.`,
                `${event.round}라운드 돌입. 관중석이 다시 들썩인다.`,
              ],
              index,
            ),
            tone: "normal",
          };
    case "ROUND_END":
      return {
        text: `${event.round}라운드 종료! 양 코너로 돌아갑니다.`,
        tone: "normal",
      };
    case "WINDUP":
      return {
        text: pick(
          [
            `${withParticle(names[event.corner], "이가")} 크게 휘두를 준비를 한다!`,
            `${names[event.corner]}, 팔을 한껏 뒤로 젖힌다… 큰 거 온다!`,
          ],
          index,
        ),
        tone: "normal",
      };
    case "STRIKE": {
      const attacker = names[event.corner];
      const defender = names[other(event.corner)];
      const strike = undergroundStrikeNames[event.strike];

      if (event.foul) {
        return {
          text: `${attacker}의 ${undergroundFoulNames[event.foul]}! 여긴 지하라지만 너무하잖아!`,
          tone: "big",
        };
      }

      if (event.outcome === "LANDED" || event.outcome === "CRIT") {
        if (event.lucky) {
          return {
            text: `럭키 펀치!! ${attacker}의 ${strike}, 이게 들어가네?!`,
            tone: "big",
          };
        }

        if (event.counter) {
          return {
            text: pick(
              [
                `피하자마자 카운터! ${attacker}의 ${strike}!`,
                `${attacker}, 받아치기 ${strike}! 노리고 있었다!`,
              ],
              index,
            ),
            tone: "big",
          };
        }

        if (event.outcome === "CRIT") {
          return {
            text: pick(
              [
                `크리티컬! ${attacker}의 ${withParticle(strike, "이가")} 정확히 꽂혔다!`,
                `${attacker}의 ${strike}, 급소에 제대로 들어갔다!`,
              ],
              index,
            ),
            tone: "big",
          };
        }

        if (event.impact === "HEAVY") {
          return {
            text: pick(
              [
                `${attacker}의 ${strike}! ${defender}, 고개가 돌아간다!`,
                `묵직하다! ${attacker}의 ${strike}!`,
                `${withParticle(defender, "이가")} 제대로 맞았다! ${attacker}의 ${strike}!`,
              ],
              index,
            ),
            tone: "big",
          };
        }

        if (event.impact === "SOLID" && index % 2 === 0) {
          return {
            text: pick(
              [
                `${attacker}의 ${strike}, 깔끔하게 들어간다.`,
                `${attacker}, ${strike} 적중. 점수를 쌓는다.`,
                `${defender}, ${attacker}의 ${withParticle(strike, "을를")} 허용.`,
              ],
              index,
            ),
            tone: "normal",
          };
        }

        if (event.strike === "FLURRY" && index % 3 === 0) {
          return {
            text: `${attacker}의 연타! 쉴 새 없이 몰아친다!`,
            tone: "normal",
          };
        }

        return null;
      }

      if (event.outcome === "DODGED" && index % 5 === 0) {
        return {
          text: pick(
            [
              `${defender}, 슬쩍 피했다! ${attacker}의 ${withParticle(strike, "이가")} 허공을 가른다.`,
              `${withParticle(attacker, "이가")} 헛방! ${defender}의 몸놀림.`,
            ],
            index,
          ),
          tone: "normal",
        };
      }

      if (event.outcome === "BLOCKED" && index % 6 === 0) {
        return {
          text: `${defender}, 가드를 단단히 올려 막아낸다.`,
          tone: "normal",
        };
      }

      return null;
    }
    case "INTERRUPTED":
      return {
        text: `${names[event.corner]}의 큰 주먹이 끊겼다! 먼저 맞았다!`,
        tone: "normal",
      };
    case "STAGGER":
      return {
        text: pick(
          [
            `${names[event.corner]}, 휘청거립니다!`,
            `${withParticle(names[event.corner], "이가")} 흔들린다! 다리가 꼬였다!`,
          ],
          index,
        ),
        tone: "big",
      };
    case "WOBBLE":
      return {
        text: `${names[event.corner]}의 다리가 풀렸다! 위험하다!`,
        tone: "big",
      };
    case "TIRED":
      return {
        text: pick(
          [
            `${names[event.corner]}, 숨이 턱까지 찼다.`,
            `${names[event.corner]}의 팔이 무거워 보인다.`,
          ],
          index,
        ),
        tone: "normal",
      };
    case "KNOCKDOWN":
      return {
        text:
          event.count >= 2
            ? `또 다운! ${withParticle(names[event.corner], "이가")} ${event.count}번째로 쓰러졌다!`
            : `다운!! ${withParticle(names[event.corner], "이가")} 쓰러졌다!`,
        tone: "big",
      };
    case "GET_UP":
      return {
        text: pick(
          [
            `${names[event.corner]}, 일어납니다! 아직 안 끝났다!`,
            `${withParticle(names[event.corner], "이가")} 버텨냈다! 다시 가드를 올린다!`,
          ],
          index,
        ),
        tone: "normal",
      };
    case "TAUNT":
      return {
        text: pick(
          [
            `${names[event.corner]}의 도발! 관중이 들끓는다.`,
            `${names[event.corner]}, 손짓으로 덤비라고 한다!`,
            `${withParticle(names[event.corner], "이가")} 관중석에 손을 흔든다. 여유인가, 허세인가?`,
          ],
          index,
        ),
        tone: "normal",
      };
    case "WARNING":
      return {
        text: event.deducted
          ? `${names[event.corner]}, 감점! 심판도 더는 못 참는다.`
          : `${names[event.corner]}에게 경고! 다음엔 감점이다.`,
        tone: "normal",
      };
    case "STUMBLE":
      return {
        text: pick(
          [
            `${names[event.corner]}, 비틀… 취권인가, 그냥 취한 건가?`,
            `${withParticle(names[event.corner], "이가")} 휘청이다 묘하게 피한다!`,
          ],
          index,
        ),
        tone: "normal",
      };
    case "RAGE":
      return {
        text: `${withParticle(names[event.corner], "이가")} 폭주한다! 눈빛이 달라졌다!`,
        tone: "big",
      };
    case "SECOND_WIND":
      return {
        text: `${names[event.corner]}, 기적의 세컨드 윈드! 다시 살아났다!`,
        tone: "big",
      };
    case "FINISH": {
      const winner = names[event.winner];

      if (event.method === "KO") {
        return { text: `K.O.!! ${winner}의 승리!`, tone: "finish" };
      }

      if (event.method === "TKO") {
        return {
          text: `경기 중단! ${winner}의 TKO 승리!`,
          tone: "finish",
        };
      }

      return {
        text: `판정 결과… ${winner}의 ${bout.result.decision === "SPLIT" ? "스플릿" : "만장일치"} 판정승!`,
        tone: "finish",
      };
    }
  }
}

// Every line called up to the given event, oldest first.
export function getUndergroundCommentary(
  bout: UndergroundBout,
  names: Names,
  lastEventIndex: number,
) {
  const lines: UndergroundCommentaryLine[] = [];

  for (let index = 0; index <= lastEventIndex; index += 1) {
    const event = bout.events[index];

    if (!event) {
      break;
    }

    const line = describe(event, index, names, bout);

    if (line) {
      lines.push({
        key: String(index),
        round: event.round,
        clock: formatClock(event.clockMs),
        ...line,
      });
    }
  }

  return lines;
}
