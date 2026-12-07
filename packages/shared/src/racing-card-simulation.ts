import { createRacingRandom } from "./racing-random.js";
import type {
  RacingSimulationFinalEntry,
  RacingSimulationPosition,
  RacingSimulationTick,
  RacingSimulationTimeline,
} from "./racing-simulation.js";
import type { RacingRunningStyle } from "./racing-stable.js";

// A race from a BK Derby race card, in two steps.
//
// The result comes first: a Plackett-Luce draw from the horses' strengths
// (racing-card.ts), so each horse wins exactly as often as its odds say, and
// finish times a few tenths of a second apart.
//
// The race is then run toward that result. Each horse's distance follows its
// running style: front runners break fast and tire late, closers sit back and
// kick home, with small surges along the way. Now and then a horse that ends
// in the first three runs at the back until the final stretch and charges
// through the field. None of this changes the result; it decides how the
// lead changes hands on the way there.
//
// Both steps use only the seed and basic arithmetic, so the screen replays a
// race exactly as it was settled.

// Stored with each race run from a card, so later versions replay it with
// the model it ran with.
export const RACING_CARD_RACE_MODEL = "card-v1";

export type RacingCardRaceResultEntryInput = {
  raceEntryId: string;
  number: number;
  // Relative chance to win; the card's win probability.
  strength: number;
};

export type RacingCardRaceTimelineEntryInput = {
  raceEntryId: string;
  number: number;
  style: RacingRunningStyle;
  // From the result: when the horse crosses the line, after the start.
  finishedAtMs: number;
};

type Rise = "fast" | "mid" | "smooth";
type Fall = "even" | "kick";

type StyleProfile = {
  // How far ahead (+) or behind (-) of its own even pace the horse runs at
  // its peak, as a share of the distance.
  amplitude: readonly [number, number];
  // Where in its race the horse is furthest from even pace.
  peak: readonly [number, number];
  rise: Rise;
  fall: Fall;
};

type Curve = {
  delayMs: number;
  finishedAtMs: number;
  amplitude: number;
  peak: number;
  rise: Rise;
  fall: Fall;
  surges: Array<{ center: number; width: number; amplitude: number }>;
};

const styleProfiles: Record<RacingRunningStyle, StyleProfile> = {
  FRONT: {
    amplitude: [0.02, 0.034],
    peak: [0.45, 0.6],
    rise: "fast",
    fall: "even",
  },
  STALKER: {
    amplitude: [0.006, 0.016],
    peak: [0.52, 0.68],
    rise: "mid",
    fall: "even",
  },
  MIDPACK: {
    amplitude: [-0.012, 0],
    peak: [0.6, 0.74],
    rise: "smooth",
    fall: "even",
  },
  CLOSER: {
    amplitude: [-0.03, -0.016],
    peak: [0.66, 0.78],
    rise: "smooth",
    fall: "kick",
  },
};

// The late charge: in about one race in five, a horse finishing in the first
// three that does not run on the lead sits at the back until the stretch.
const lateChargeRate = 0.2;
const lateChargeAmplitude = [0.038, 0.052] as const;
const lateChargePeak = [0.72, 0.8] as const;
const lateChargeStyleWeight: Record<RacingRunningStyle, number> = {
  FRONT: 0,
  STALKER: 1,
  MIDPACK: 2,
  CLOSER: 4,
};
const lateChargeRankWeight = [5, 3, 2] as const;

// The first part of a horse's race is spent reaching full speed.
const accelerationShare = 0.055;
const evenPaceScale = 1 / (1 - accelerationShare / 2);
// No horse runs faster than this many times its own average speed.
const maxSpeedRatio = 1.36;
const surgeCount = 3;
const surgeAmplitude = 0.004;
const slowStartRate = 0.05;

const winnerBaseMs = 34_000;
const winnerMsPerMeter = 2.5;
const winnerSpreadMs = 1_200;
const minFinishGapMs = 30;
const finishGapSpreadMs = 1_100;

export function drawRacingCardRaceResult(input: {
  seed: string;
  distanceM: number;
  entries: RacingCardRaceResultEntryInput[];
}): RacingSimulationFinalEntry[] {
  const seed = requireSeed(input.seed);
  const distanceM = requirePositive(input.distanceM, "distanceM");

  if (input.entries.length === 0) {
    throw new Error("A card race needs at least one entry.");
  }

  for (const entry of input.entries) {
    requirePositive(entry.strength, `strength of ${entry.raceEntryId}`);
  }

  const random = createRacingRandom(`${seed}:result`);
  const remaining = [...input.entries].sort(
    (left, right) => left.number - right.number,
  );
  const order: RacingCardRaceResultEntryInput[] = [];

  while (remaining.length > 0) {
    const total = remaining.reduce((sum, entry) => sum + entry.strength, 0);
    let pick = random() * total;
    let index = remaining.length - 1;

    for (let candidate = 0; candidate < remaining.length; candidate += 1) {
      pick -= (remaining[candidate] as RacingCardRaceResultEntryInput).strength;

      if (pick < 0) {
        index = candidate;
        break;
      }
    }

    order.push(remaining[index] as RacingCardRaceResultEntryInput);
    remaining.splice(index, 1);
  }

  let finishedAtMs = Math.round(
    winnerBaseMs +
      distanceM * winnerMsPerMeter +
      (random() * 2 - 1) * winnerSpreadMs,
  );

  return order.map((entry, index) => {
    if (index > 0) {
      const gap = random();

      finishedAtMs +=
        minFinishGapMs + Math.round(finishGapSpreadMs * gap * gap);
    }

    return {
      raceEntryId: entry.raceEntryId,
      finalRank: index + 1,
      finishedAtMs,
    };
  });
}

// The race frame by frame toward its result. Frame k is the field
// k * tickIntervalMs after the start; the last frame is the moment the final
// horse crosses the line. Works with sampleRacingSimulationTimeline.
export function buildRacingCardRaceTimeline(input: {
  seed: string;
  distanceM: number;
  tickIntervalMs: number;
  entries: RacingCardRaceTimelineEntryInput[];
}): RacingSimulationTimeline {
  const seed = requireSeed(input.seed);
  const distanceM = requirePositive(input.distanceM, "distanceM");
  const tickIntervalMs = Math.max(
    10,
    requirePositive(input.tickIntervalMs, "tickIntervalMs"),
  );
  const entries = [...input.entries].sort(
    (left, right) => left.number - right.number,
  );

  if (entries.length === 0) {
    throw new Error("A card race needs at least one entry.");
  }

  const finishTimes = new Set<number>();

  for (const entry of entries) {
    requirePositive(entry.finishedAtMs, `finish of ${entry.raceEntryId}`);

    if (finishTimes.has(entry.finishedAtMs)) {
      throw new Error("Card race finish times must all differ.");
    }

    finishTimes.add(entry.finishedAtMs);
  }

  const curves = buildCurves(seed, entries);
  const lastFinishMs = Math.max(...entries.map((entry) => entry.finishedAtMs));
  const frameCount = Math.ceil(lastFinishMs / tickIntervalMs);
  const frames: RacingSimulationTick[] = [];

  for (let frame = 0; frame <= frameCount; frame += 1) {
    frames.push(
      snapshotField(entries, curves, distanceM, frame * tickIntervalMs),
    );
  }

  return {
    distanceM,
    tickIntervalMs,
    frames,
    final: [...entries]
      .sort((left, right) => left.finishedAtMs - right.finishedAtMs)
      .map((entry, index) => ({
        raceEntryId: entry.raceEntryId,
        finalRank: index + 1,
        finishedAtMs: entry.finishedAtMs,
      })),
  };
}

// The share of the distance a horse has run at a moment of its race.
function getProgress(curve: Curve, elapsedMs: number) {
  if (elapsedMs <= curve.delayMs) {
    return 0;
  }

  const share =
    (elapsedMs - curve.delayMs) / (curve.finishedAtMs - curve.delayMs);

  if (share >= 1) {
    return 1;
  }

  return evenPace(share) + deviation(curve, share);
}

function buildCurves(
  seed: string,
  entries: RacingCardRaceTimelineEntryInput[],
): Curve[] {
  const random = createRacingRandom(`${seed}:race`);
  const byFinish = [...entries].sort(
    (left, right) => left.finishedAtMs - right.finishedAtMs,
  );
  const lateChargeRoll = random();
  const lateChargePick = random();
  let lateChargeEntryId: string | null = null;

  if (lateChargeRoll < lateChargeRate) {
    const candidates = byFinish
      .slice(0, lateChargeRankWeight.length)
      .map((entry, rank) => ({
        raceEntryId: entry.raceEntryId,
        weight:
          lateChargeStyleWeight[entry.style] *
          (lateChargeRankWeight[rank] as number),
      }));
    const total = candidates.reduce(
      (sum, candidate) => sum + candidate.weight,
      0,
    );
    let pick = lateChargePick * total;

    for (const candidate of candidates) {
      if (candidate.weight <= 0) {
        continue;
      }

      lateChargeEntryId = candidate.raceEntryId;
      pick -= candidate.weight;

      if (pick < 0) {
        break;
      }
    }
  }

  return entries.map((entry) => {
    const slowStart = random() < slowStartRate;
    const delayRoll = random();
    const delayMs = slowStart
      ? lerp(350, 800, delayRoll)
      : lerp(0, 160, delayRoll);
    const surges: Curve["surges"] = [];

    for (let index = 0; index < surgeCount; index += 1) {
      const center = lerp(0.2, 0.86, random());
      const width = Math.min(
        lerp(0.12, 0.22, random()),
        center - 0.02,
        0.98 - center,
      );

      surges.push({
        center,
        width,
        amplitude: lerp(-surgeAmplitude, surgeAmplitude, random()),
      });
    }

    const amplitudeRoll = random();
    const peakRoll = random();

    if (entry.raceEntryId === lateChargeEntryId) {
      const peak = lerp(lateChargePeak[0], lateChargePeak[1], peakRoll);

      return {
        delayMs: Math.min(delayMs, 160),
        finishedAtMs: entry.finishedAtMs,
        amplitude: capAmplitude(
          -lerp(lateChargeAmplitude[0], lateChargeAmplitude[1], amplitudeRoll),
          peak,
          "kick",
        ),
        peak,
        rise: "smooth",
        fall: "kick",
        // Nothing gets in the way of the charge itself.
        surges: surges.filter((surge) => surge.center + surge.width < peak),
      };
    }

    const profile = styleProfiles[entry.style];
    const peak = lerp(profile.peak[0], profile.peak[1], peakRoll);

    return {
      delayMs,
      finishedAtMs: entry.finishedAtMs,
      amplitude: capAmplitude(
        lerp(profile.amplitude[0], profile.amplitude[1], amplitudeRoll),
        peak,
        profile.fall,
      ),
      peak,
      rise: profile.rise,
      fall: profile.fall,
      surges,
    };
  });
}

function snapshotField(
  entries: RacingCardRaceTimelineEntryInput[],
  curves: Curve[],
  distanceM: number,
  elapsedMs: number,
): RacingSimulationTick {
  const field = entries.map((entry, index) => {
    const finished = elapsedMs >= entry.finishedAtMs;
    const progress = finished
      ? 1
      : Math.min(
          0.9999,
          Math.max(0, getProgress(curves[index] as Curve, elapsedMs)),
        );

    return { entry, finished, distance: progress * distanceM };
  });

  field.sort((left, right) => {
    if (left.finished || right.finished) {
      if (!left.finished) {
        return 1;
      }

      if (!right.finished) {
        return -1;
      }

      return left.entry.finishedAtMs - right.entry.finishedAtMs;
    }

    return (
      right.distance - left.distance || left.entry.number - right.entry.number
    );
  });

  return {
    elapsedMs,
    positions: field.map(
      ({ entry, finished, distance }, index): RacingSimulationPosition => ({
        raceEntryId: entry.raceEntryId,
        progress: Number((distance / distanceM).toFixed(4)),
        rank: index + 1,
        distanceM: Number(distance.toFixed(3)),
        finishedAtMs: finished ? entry.finishedAtMs : null,
      }),
    ),
  };
}

// Even pace after a short acceleration from the gate; 0 at the start, 1 at
// the line.
function evenPace(share: number) {
  if (share <= 0) {
    return 0;
  }

  if (share < accelerationShare) {
    return (evenPaceScale * share * share) / (2 * accelerationShare);
  }

  return evenPaceScale * (share - accelerationShare / 2);
}

function deviation(curve: Curve, share: number) {
  const shape =
    share <= curve.peak
      ? riseShape(curve.rise, share / curve.peak)
      : fallShape(curve.fall, (share - curve.peak) / (1 - curve.peak));
  let value = curve.amplitude * shape;

  for (const surge of curve.surges) {
    const offset = (share - surge.center) / surge.width;

    if (offset > -1 && offset < 1) {
      const bump = 1 - offset * offset;

      value += surge.amplitude * bump * bump;
    }
  }

  return value;
}

// From the start to the peak: front runners go early, closers settle in.
function riseShape(rise: Rise, ratio: number) {
  const value = Math.min(1, Math.max(0, ratio));

  if (rise === "fast") {
    const rest = 1 - value;

    return 1 - rest * rest * rest;
  }

  if (rise === "mid") {
    const rest = 1 - value;

    return 1 - rest * rest;
  }

  return value * value * (3 - 2 * value);
}

// From the peak to the line: an even fall gives back the gap steadily, a
// kick fastest at the end.
function fallShape(fall: Fall, ratio: number) {
  return fall === "kick" ? 1 - ratio * ratio : 1 - (ratio + ratio * ratio) / 2;
}

// Keeps a closing horse's top speed under maxSpeedRatio times its average.
function capAmplitude(amplitude: number, peak: number, fall: Fall) {
  if (amplitude >= 0) {
    return amplitude;
  }

  const steepest = (fall === "kick" ? 2 : 1.5) / (1 - peak);
  const limit = (maxSpeedRatio - evenPaceScale) / steepest;

  return Math.max(amplitude, -limit);
}

function lerp(start: number, end: number, ratio: number) {
  return start + (end - start) * ratio;
}

function requireSeed(seed: string) {
  const trimmed = seed.trim();

  if (!trimmed) {
    throw new Error("A card race needs a seed.");
  }

  return trimmed;
}

function requirePositive(value: number, label: string) {
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`${label} must be a positive number.`);
  }

  return value;
}
