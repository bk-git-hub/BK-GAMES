import {
  undergroundBoutRules,
  type UndergroundBout,
  type UndergroundBoutEvent,
  type UndergroundBoutResult,
  type UndergroundCorner,
  type UndergroundStrike,
} from "@bk-games/shared/src/underground-local";

import type { UndergroundPose } from "./underground-art";

// What a bout's replay looks like at one moment: poses, the round clock, the
// tallies a spectator could count, and the effects in the air. It reads the
// public timeline only, so nothing hidden (HP, stamina) can leak onto the
// screen. Times are replay milliseconds from the opening bell; a negative
// time is the walk-out before it.

export type UndergroundFighterFrame = {
  pose: UndergroundPose;
  // How far the fighter has stepped toward the other one; negative is back.
  offset: number;
  shake: boolean;
};

export type UndergroundBoutEffect = {
  key: string;
  // The fighter the effect is drawn on.
  corner: UndergroundCorner;
  kind:
    | "impact"
    | "combo"
    | "block"
    | "miss"
    | "foul"
    | "warning"
    | "dizzy"
    | "sweat"
    | "rage"
    | "wind"
    | "taunt";
  label: string;
  strength: 1 | 2 | 3;
};

export type UndergroundBoutBanner = {
  text: string;
  tone: "round" | "break" | "knockdown" | "finish";
};

export type UndergroundBoutStage =
  | "WALKOUT"
  | "FIGHT"
  | "BREAK"
  | "COUNT"
  | "FINISHED";

export type UndergroundBoutFrame = {
  stage: UndergroundBoutStage;
  round: number;
  // Left on the round clock.
  remainingMs: number;
  // Left of the break between rounds.
  breakRemainingMs: number;
  red: UndergroundFighterFrame;
  blue: UndergroundFighterFrame;
  landed: Record<UndergroundCorner, number>;
  thrown: Record<UndergroundCorner, number>;
  // Knockdowns each corner has scored.
  knockdowns: Record<UndergroundCorner, number>;
  effects: UndergroundBoutEffect[];
  // The referee's count over a downed fighter.
  count: { corner: UndergroundCorner; value: number } | null;
  banner: UndergroundBoutBanner | null;
  result: UndergroundBoutResult | null;
  // The last event that has happened, -1 before the opening bell.
  lastEventIndex: number;
};

type Hold = {
  pose: UndergroundPose;
  until: number;
  offset: number;
  shake: boolean;
};

type TimedEffect = UndergroundBoutEffect & { until: number };

const strikePoses: Record<UndergroundStrike, UndergroundPose> = {
  JAB: "jab",
  STRAIGHT: "straight",
  HOOK: "hook",
  UPPERCUT: "uppercut",
  HAYMAKER: "haymaker",
  FLURRY: "flurry",
  DIRTY: "dirty",
};

const strikeHoldMs: Record<UndergroundStrike, number> = {
  JAB: 240,
  STRAIGHT: 280,
  HOOK: 300,
  UPPERCUT: 320,
  HAYMAKER: 460,
  FLURRY: 480,
  DIRTY: 380,
};

// How far a strike carries its thrower in; an uppercut is thrown up close.
const strikeStep: Record<UndergroundStrike, number> = {
  JAB: 34,
  STRAIGHT: 34,
  HOOK: 34,
  UPPERCUT: 54,
  HAYMAKER: 34,
  FLURRY: 34,
  DIRTY: 34,
};

const impactLabels = { 1: "퍽", 2: "빡!", 3: "콰직!!" } as const;
const hitHoldMs = { 1: 240, 2: 360, 3: 520 } as const;
const hitKnockback = { 1: 16, 2: 30, 3: 48 } as const;
// A combo walks its thrower in and drives the other fighter back, a little
// further with every strike that lands in a row.
const comboPress = 10;
const comboDriveBack = 14;
const comboMaxSteps = 3;
const comboEffectMs = 720;
const roundBannerMs = 1_300;
const countStepMs = undergroundBoutRules.tenCountMs / 10;

export function getOtherCorner(corner: UndergroundCorner): UndergroundCorner {
  return corner === "RED" ? "BLUE" : "RED";
}

export function getUndergroundBoutFrame(
  bout: UndergroundBout,
  t: number,
): UndergroundBoutFrame {
  const { events } = bout;
  const holds: Record<UndergroundCorner, Hold> = {
    RED: { pose: "guard", until: -Infinity, offset: 0, shake: false },
    BLUE: { pose: "guard", until: -Infinity, offset: 0, shake: false },
  };
  const windups: Record<UndergroundCorner, boolean> = {
    RED: false,
    BLUE: false,
  };
  const landed = { RED: 0, BLUE: 0 };
  const thrown = { RED: 0, BLUE: 0 };
  // Strikes each corner's current combo has landed in a row.
  const comboHits = { RED: 0, BLUE: 0 };
  const knockdowns = { RED: 0, BLUE: 0 };
  const effects: TimedEffect[] = [];
  let lastEventIndex = -1;
  let round = 1;
  let roundStartedAt = 0;
  let breakSince: number | null = null;
  let down: { corner: UndergroundCorner; at: number; clockMs: number } | null =
    null;
  let finish: Extract<UndergroundBoutEvent, { type: "FINISH" }> | null = null;
  const hold = (
    corner: UndergroundCorner,
    pose: UndergroundPose,
    at: number,
    forMs: number,
    offset: number,
    shake = false,
  ) => {
    holds[corner] = { pose, until: at + forMs, offset, shake };
  };
  const effect = (
    event: UndergroundBoutEvent,
    index: number,
    corner: UndergroundCorner,
    kind: UndergroundBoutEffect["kind"],
    forMs: number,
    label = "",
    strength: 1 | 2 | 3 = 1,
  ) => {
    effects.push({
      key: `${index}-${kind}`,
      corner,
      kind,
      label,
      strength,
      until: event.atMs + forMs,
    });
  };

  for (let index = 0; index < events.length; index += 1) {
    const event = events[index] as UndergroundBoutEvent;

    if (event.atMs > t) {
      break;
    }

    lastEventIndex = index;
    round = event.round;

    switch (event.type) {
      case "ROUND_START":
        breakSince = null;
        roundStartedAt = event.atMs;
        holds.RED.until = -Infinity;
        holds.BLUE.until = -Infinity;
        break;
      case "ROUND_END":
        breakSince = event.atMs;
        windups.RED = false;
        windups.BLUE = false;
        break;
      case "WINDUP":
        windups[event.corner] = true;
        break;
      case "STRIKE": {
        const other = getOtherCorner(event.corner);
        const isHit = event.outcome === "LANDED" || event.outcome === "CRIT";
        const hits = isHit
          ? (event.combo > 1 ? comboHits[event.corner] : 0) + 1
          : 0;
        const press = Math.min(comboMaxSteps, Math.max(0, hits - 1));

        comboHits[event.corner] = hits;
        windups[event.corner] = false;
        thrown[event.corner] += 1;
        hold(
          event.corner,
          strikePoses[event.strike],
          event.atMs,
          strikeHoldMs[event.strike],
          strikeStep[event.strike] +
            Math.min(comboMaxSteps, event.combo - 1) * comboPress,
        );

        if (isHit && hits >= 2) {
          // One counter per fighter: the new count replaces the last one.
          for (const entry of effects) {
            if (entry.kind === "combo" && entry.corner === other) {
              entry.until = Math.min(entry.until, event.atMs);
            }
          }

          effect(
            event,
            index,
            other,
            "combo",
            comboEffectMs,
            `${hits} HIT${"!".repeat(Math.min(3, hits - 1))}`,
            hits >= 4 ? 3 : hits === 3 ? 2 : 1,
          );
        }

        if (isHit) {
          const strength: 1 | 2 | 3 =
            event.outcome === "CRIT" || event.lucky || event.impact === "HEAVY"
              ? 3
              : event.impact === "SOLID"
                ? 2
                : 1;
          const label = event.lucky
            ? "럭키 펀치!!"
            : event.outcome === "CRIT"
              ? "크리티컬!"
              : impactLabels[strength];

          landed[event.corner] += 1;
          hold(
            other,
            strength >= 2 ? "hurt" : "hit",
            event.atMs,
            hitHoldMs[strength],
            -hitKnockback[strength] - press * comboDriveBack,
          );
          effect(
            event,
            index,
            other,
            "impact",
            520,
            event.counter ? `카운터! ${label}` : label,
            strength,
          );
        } else if (event.outcome === "BLOCKED") {
          hold(other, "block", event.atMs, 300, -8);
          effect(event, index, other, "block", 380, "막았다");
        } else {
          hold(other, "dodge", event.atMs, 340, -6);
          effect(event, index, other, "miss", 380, "슉");
        }

        if (event.foul) {
          effect(event, index, event.corner, "foul", 1_100, "반칙!");
        }

        break;
      }
      case "INTERRUPTED":
        windups[event.corner] = false;
        thrown[event.corner] += 1;
        hold(event.corner, "hit", event.atMs, 320, -22);
        break;
      case "STAGGER":
        hold(event.corner, "hurt", event.atMs, 700, -40, true);
        effect(event, index, event.corner, "dizzy", 1_200);
        break;
      case "WOBBLE":
        hold(event.corner, "wobble", event.atMs, 1_000, -20, true);
        effect(event, index, event.corner, "dizzy", 1_600);
        break;
      case "TIRED":
        hold(event.corner, "tired", event.atMs, 1_000, -12);
        effect(event, index, event.corner, "sweat", 1_700);
        break;
      case "KNOCKDOWN":
        down = { corner: event.corner, at: event.atMs, clockMs: event.clockMs };
        knockdowns[getOtherCorner(event.corner)] += 1;
        windups.RED = false;
        windups.BLUE = false;

        // The count takes over from a combo counter soon after the fall.
        for (const entry of effects) {
          if (entry.kind === "combo") {
            entry.until = Math.min(entry.until, event.atMs + 250);
          }
        }

        break;
      case "GET_UP":
        down = null;
        hold(event.corner, "wobble", event.atMs, 800, -30, true);
        break;
      case "TAUNT":
        hold(event.corner, "taunt", event.atMs, 1_000, 0);
        effect(event, index, event.corner, "taunt", 1_100);
        break;
      case "WARNING":
        effect(
          event,
          index,
          event.corner,
          "warning",
          1_700,
          event.deducted ? "감점!" : "경고!",
        );
        break;
      case "STUMBLE":
        hold(event.corner, "stumble", event.atMs, 850, 10);
        break;
      case "RAGE":
        hold(event.corner, "rage", event.atMs, 900, 0);
        effect(event, index, event.corner, "rage", 1_900, "폭주!");
        break;
      case "SECOND_WIND":
        hold(event.corner, "rage", event.atMs, 900, 0);
        effect(event, index, event.corner, "wind", 1_900, "세컨드 윈드!");
        break;
      case "FINISH":
        finish = event;
        break;
    }
  }

  const poseOf = (corner: UndergroundCorner): UndergroundFighterFrame => {
    if (t < 0) {
      return t < -1_600
        ? { pose: "rest", offset: -170, shake: false }
        : { pose: "guard", offset: -70, shake: false };
    }

    if (finish) {
      if (finish.winner === corner) {
        return { pose: "win", offset: -20, shake: false };
      }

      const result = bout.result;
      const floored =
        result.method === "KO" || result.stoppage === "THREE_KNOCKDOWNS";

      return floored
        ? { pose: "down", offset: -40, shake: false }
        : result.method === "TKO"
          ? { pose: "wobble", offset: -60, shake: true }
          : { pose: "rest", offset: -60, shake: false };
    }

    if (breakSince !== null) {
      return { pose: "rest", offset: -160, shake: false };
    }

    if (down) {
      return down.corner === corner
        ? { pose: "down", offset: -40, shake: false }
        : { pose: "guard", offset: -120, shake: false };
    }

    if (windups[corner]) {
      return { pose: "windup", offset: -6, shake: false };
    }

    const current = holds[corner];

    return t < current.until
      ? { pose: current.pose, offset: current.offset, shake: current.shake }
      : { pose: "guard", offset: 0, shake: false };
  };

  const stage: UndergroundBoutStage =
    t < 0
      ? "WALKOUT"
      : finish
        ? "FINISHED"
        : breakSince !== null
          ? "BREAK"
          : down
            ? "COUNT"
            : "FIGHT";
  const roundMs = undergroundBoutRules.roundMs;
  let remainingMs: number = roundMs;
  let breakRemainingMs = 0;

  if (finish) {
    remainingMs = roundMs - finish.clockMs;
  } else if (breakSince !== null) {
    const next = events[lastEventIndex + 1];

    remainingMs = 0;
    breakRemainingMs = next ? Math.max(0, next.atMs - t) : 0;
  } else if (down) {
    remainingMs = roundMs - down.clockMs;
  } else if (lastEventIndex >= 0) {
    const last = events[lastEventIndex] as UndergroundBoutEvent;
    const next = events[lastEventIndex + 1];
    let clock = last.clockMs + (t - last.atMs);

    if (next && next.round === last.round) {
      clock = Math.min(clock, next.clockMs);
    }

    remainingMs = roundMs - Math.min(roundMs, clock);
  }

  let banner: UndergroundBoutBanner | null = null;

  if (finish) {
    banner = {
      text:
        finish.method === "KO"
          ? "K.O.!!"
          : finish.method === "TKO"
            ? "T.K.O.!"
            : "판정!",
      tone: "finish",
    };
  } else if (breakSince !== null) {
    banner = { text: `${round}라운드 종료`, tone: "break" };
  } else if (down) {
    banner = { text: "DOWN!", tone: "knockdown" };
  } else if (t >= 0 && t - roundStartedAt < roundBannerMs) {
    banner = { text: `ROUND ${round}`, tone: "round" };
  }

  return {
    stage,
    round,
    remainingMs,
    breakRemainingMs,
    red: poseOf("RED"),
    blue: poseOf("BLUE"),
    landed,
    thrown,
    knockdowns,
    effects: effects
      .filter((entry) => entry.until > t)
      .map((entry) => ({
        key: entry.key,
        corner: entry.corner,
        kind: entry.kind,
        label: entry.label,
        strength: entry.strength,
      })),
    count:
      down && !finish
        ? {
            corner: down.corner,
            value: Math.min(10, Math.floor((t - down.at) / countStepMs) + 1),
          }
        : null,
    banner,
    result: finish ? bout.result : null,
    lastEventIndex,
  };
}
