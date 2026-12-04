export type RacingSimulationEntryInput = {
  raceEntryId: string;
  number: number;
};

export type BuildRacingSimulationInput = {
  seed: string;
  distanceM: number;
  runDurationMs: number;
  tickIntervalMs: number;
  elapsedMs: number;
  entries: RacingSimulationEntryInput[];
};

export type RacingSimulationPosition = {
  raceEntryId: string;
  progress: number;
  rank: number;
  distanceM: number;
  finishedAtMs: number | null;
};

export type RacingSimulationTick = {
  elapsedMs: number;
  positions: RacingSimulationPosition[];
};

export type RacingSimulationFinalEntry = {
  raceEntryId: string;
  finalRank: number;
  finishedAtMs: number;
};

export type RacingSimulationTimeline = {
  distanceM: number;
  tickIntervalMs: number;
  // frames[k] is the field k * tickIntervalMs after the start. The last frame
  // is the moment the final horse crosses the line.
  frames: RacingSimulationTick[];
  final: RacingSimulationFinalEntry[];
};

type RacingSimulationState = RacingSimulationEntryInput & {
  distanceM: number;
  finishedAtMs: number | null;
};

type PreparedRacingSimulation = {
  seed: string;
  distanceM: number;
  runDurationMs: number;
  tickIntervalMs: number;
  states: RacingSimulationState[];
};

const minimumRaceRunDurationMs = 1_000;
const minimumTickIntervalMs = 10;
// Keep natural pace faster than the race window so final results do not need a hard deadline push.
const naturalFinishPaceRatio = 0.82;

const unfinishedErrorPrefix = "Racing simulation did not finish entry ";

// True for the error buildRacingSimulationFinal throws when a horse is still
// short of the line at the end of the run window.
export function isRacingSimulationUnfinishedError(error: unknown) {
  return (
    error instanceof Error && error.message.startsWith(unfinishedErrorPrefix)
  );
}

export function buildRacingSimulationTick(
  input: BuildRacingSimulationInput,
): RacingSimulationTick {
  return simulateRacingPositions(input);
}

export function buildRacingSimulationFinal(
  input: Omit<BuildRacingSimulationInput, "elapsedMs">,
): RacingSimulationFinalEntry[] {
  const simulation = simulateRacingPositions({
    ...input,
    elapsedMs: input.runDurationMs,
  });

  return toFinalEntries(simulation);
}

// The whole race in one pass, for clients that animate it frame by frame.
// Frame k matches buildRacingSimulationTick at k * tickIntervalMs, and the
// final order matches buildRacingSimulationFinal.
export function buildRacingSimulationTimeline(
  input: Omit<BuildRacingSimulationInput, "elapsedMs">,
): RacingSimulationTimeline {
  const simulation = prepareRacingSimulation(input);
  const frames = [snapshotRacingSimulation(simulation, 0)];
  let previousStepMs = 0;

  for (
    let step = 1;
    previousStepMs < simulation.runDurationMs &&
    simulation.states.some((state) => state.finishedAtMs === null);
    step += 1
  ) {
    const stepEndMs = Math.min(
      step * simulation.tickIntervalMs,
      simulation.runDurationMs,
    );

    advanceSimulationStep({
      seed: simulation.seed,
      states: simulation.states,
      step,
      stepStartMs: previousStepMs,
      stepEndMs,
      deltaMs: stepEndMs - previousStepMs,
      distanceM: simulation.distanceM,
      runDurationMs: simulation.runDurationMs,
    });

    previousStepMs = stepEndMs;
    frames.push(snapshotRacingSimulation(simulation, stepEndMs));
  }

  const lastFrame = frames[frames.length - 1] as RacingSimulationTick;

  return {
    distanceM: simulation.distanceM,
    tickIntervalMs: simulation.tickIntervalMs,
    frames,
    final: toFinalEntries(lastFrame),
  };
}

// The field at any moment of a timeline. Distance moves linearly between
// frames; a horse counts as finished from its exact finish time, and the
// finishers keep their final order.
export function sampleRacingSimulationTimeline(
  timeline: RacingSimulationTimeline,
  elapsedMs: number,
): RacingSimulationTick {
  const lastFrame = timeline.frames[
    timeline.frames.length - 1
  ] as RacingSimulationTick;
  const safeElapsedMs = clamp(
    Number.isFinite(elapsedMs) ? elapsedMs : 0,
    0,
    lastFrame.elapsedMs,
  );
  const frameIndex = Math.min(
    timeline.frames.length - 1,
    Math.floor(safeElapsedMs / timeline.tickIntervalMs),
  );
  const frame = timeline.frames[frameIndex] as RacingSimulationTick;
  const nextFrame = timeline.frames[frameIndex + 1] ?? frame;
  const frameSpanMs = nextFrame.elapsedMs - frame.elapsedMs;
  const ratio =
    frameSpanMs > 0
      ? clamp((safeElapsedMs - frame.elapsedMs) / frameSpanMs, 0, 1)
      : 0;
  const nextByEntryId = new Map(
    nextFrame.positions.map((position) => [position.raceEntryId, position]),
  );
  const finalByEntryId = new Map(
    timeline.final.map((entry) => [entry.raceEntryId, entry]),
  );
  const sampled = frame.positions.map((position, order) => {
    const next = nextByEntryId.get(position.raceEntryId) ?? position;
    const finalEntry = finalByEntryId.get(position.raceEntryId);
    const finishedEntry =
      finalEntry && safeElapsedMs >= finalEntry.finishedAtMs
        ? finalEntry
        : null;

    return {
      order,
      finalRank: finishedEntry?.finalRank ?? null,
      position: {
        raceEntryId: position.raceEntryId,
        progress: finishedEntry
          ? 1
          : Math.min(lerp(position.progress, next.progress, ratio), 0.9999),
        rank: position.rank,
        distanceM: finishedEntry
          ? timeline.distanceM
          : Number(lerp(position.distanceM, next.distanceM, ratio).toFixed(3)),
        finishedAtMs: finishedEntry?.finishedAtMs ?? null,
      },
    };
  });

  sampled.sort((left, right) => {
    if (left.finalRank !== null || right.finalRank !== null) {
      if (left.finalRank === null) {
        return 1;
      }

      if (right.finalRank === null) {
        return -1;
      }

      return left.finalRank - right.finalRank;
    }

    return (
      right.position.distanceM - left.position.distanceM ||
      left.order - right.order
    );
  });

  return {
    elapsedMs: safeElapsedMs,
    positions: sampled.map((item, index) => ({
      ...item.position,
      rank: index + 1,
    })),
  };
}

function simulateRacingPositions(
  input: BuildRacingSimulationInput,
): RacingSimulationTick {
  const simulation = prepareRacingSimulation(input);
  const elapsedMs = clamp(
    Math.floor(normalizeNonNegativeNumber(input.elapsedMs, "elapsedMs")),
    0,
    simulation.runDurationMs,
  );
  let previousStepMs = 0;

  for (let step = 1; previousStepMs < elapsedMs; step += 1) {
    const stepEndMs = Math.min(step * simulation.tickIntervalMs, elapsedMs);
    const deltaMs = stepEndMs - previousStepMs;

    advanceSimulationStep({
      seed: simulation.seed,
      states: simulation.states,
      step,
      stepStartMs: previousStepMs,
      stepEndMs,
      deltaMs,
      distanceM: simulation.distanceM,
      runDurationMs: simulation.runDurationMs,
    });

    previousStepMs = stepEndMs;
  }

  return snapshotRacingSimulation(simulation, elapsedMs);
}

function prepareRacingSimulation(
  input: Omit<BuildRacingSimulationInput, "elapsedMs">,
): PreparedRacingSimulation {
  const seed = input.seed.trim();
  const distanceM = normalizePositiveNumber(input.distanceM, "distanceM");
  const runDurationMs = Math.max(
    minimumRaceRunDurationMs,
    normalizePositiveNumber(input.runDurationMs, "runDurationMs"),
  );
  const tickIntervalMs = Math.max(
    minimumTickIntervalMs,
    normalizePositiveNumber(input.tickIntervalMs, "tickIntervalMs"),
  );
  const states = input.entries.map((entry) => ({
    ...entry,
    distanceM: 0,
    finishedAtMs: null,
  }));

  if (!seed) {
    throw new Error("Racing simulation seed is required.");
  }

  if (states.length === 0) {
    throw new Error("Racing simulation requires at least one entry.");
  }

  return { seed, distanceM, runDurationMs, tickIntervalMs, states };
}

function snapshotRacingSimulation(
  simulation: PreparedRacingSimulation,
  elapsedMs: number,
): RacingSimulationTick {
  const rankedStates = rankSimulationStates(
    simulation.states,
    simulation.distanceM,
  );

  return {
    elapsedMs,
    positions: rankedStates.map((state, index) => ({
      raceEntryId: state.raceEntryId,
      progress: Number((state.distanceM / simulation.distanceM).toFixed(4)),
      rank: index + 1,
      distanceM: Number(state.distanceM.toFixed(3)),
      finishedAtMs:
        state.finishedAtMs === null ? null : Math.round(state.finishedAtMs),
    })),
  };
}

function toFinalEntries(
  simulation: RacingSimulationTick,
): RacingSimulationFinalEntry[] {
  return simulation.positions.map((position, index) => ({
    raceEntryId: position.raceEntryId,
    finalRank: index + 1,
    finishedAtMs: requireFinishedAtMs(position),
  }));
}

function advanceSimulationStep(input: {
  seed: string;
  states: RacingSimulationState[];
  step: number;
  stepStartMs: number;
  stepEndMs: number;
  deltaMs: number;
  distanceM: number;
  runDurationMs: number;
}) {
  const baseSpeedMPerMs =
    input.distanceM / (input.runDurationMs * naturalFinishPaceRatio);

  for (const state of input.states) {
    if (state.finishedAtMs !== null) {
      state.distanceM = input.distanceM;
      continue;
    }

    const previousDistanceM = state.distanceM;
    const speedMPerMs = calculateStepSpeed({
      seed: input.seed,
      state,
      step: input.step,
      stepEndMs: input.stepEndMs,
      distanceM: input.distanceM,
      runDurationMs: input.runDurationMs,
      baseSpeedMPerMs,
    });
    const rawNextDistanceM = previousDistanceM + speedMPerMs * input.deltaMs;
    const nextDistanceM = Math.min(input.distanceM, rawNextDistanceM);

    if (
      rawNextDistanceM >= input.distanceM &&
      previousDistanceM < input.distanceM
    ) {
      const travelledM = rawNextDistanceM - previousDistanceM;
      const crossingRatio =
        travelledM <= 0
          ? 1
          : (input.distanceM - previousDistanceM) / travelledM;

      state.finishedAtMs =
        input.stepStartMs + clamp(crossingRatio, 0, 1) * input.deltaMs;
    }

    state.distanceM = nextDistanceM;
  }
}

function calculateStepSpeed(input: {
  seed: string;
  state: RacingSimulationState;
  step: number;
  stepEndMs: number;
  distanceM: number;
  runDurationMs: number;
  baseSpeedMPerMs: number;
}) {
  const ratio = input.stepEndMs / input.runDurationMs;
  const entrySeed = `${input.seed}:${input.state.raceEntryId}:${input.state.number}`;
  const earlyPace = lerp(0.88, 1.14, unitRandom(`${entrySeed}:early`));
  const latePace = lerp(0.9, 1.18, unitRandom(`${entrySeed}:late`));
  const stamina = lerp(0.78, 0.94, unitRandom(`${entrySeed}:stamina`));
  const phasePace = lerp(earlyPace, latePace, smoothStep(ratio));
  const tickNoise = lerp(
    -0.18,
    0.18,
    unitRandom(`${entrySeed}:tick:${input.step}`),
  );
  const burstRoll = unitRandom(`${entrySeed}:burst:${input.step}`);
  const stumbleRoll = unitRandom(`${entrySeed}:stumble:${input.step}`);
  const burst = burstRoll > 0.91 ? lerp(0.05, 0.22, burstRoll) : 0;
  const stumble = stumbleRoll < 0.055 ? -lerp(0.05, 0.18, 1 - stumbleRoll) : 0;
  const fatigue =
    ratio <= stamina ? 1 : Math.max(0.88, 1 - (ratio - stamina) * 0.34);
  const speedMPerMs =
    input.baseSpeedMPerMs *
    Math.max(0.28, phasePace + tickNoise + burst + stumble) *
    fatigue;

  return speedMPerMs;
}

function requireFinishedAtMs(position: RacingSimulationPosition) {
  if (position.finishedAtMs === null) {
    throw new Error(`${unfinishedErrorPrefix}${position.raceEntryId}.`);
  }

  return position.finishedAtMs;
}

function rankSimulationStates(
  states: RacingSimulationState[],
  distanceM: number,
) {
  return [...states]
    .sort((left, right) => {
      if (left.finishedAtMs !== null || right.finishedAtMs !== null) {
        if (left.finishedAtMs === null) {
          return 1;
        }

        if (right.finishedAtMs === null) {
          return -1;
        }

        if (left.finishedAtMs !== right.finishedAtMs) {
          return left.finishedAtMs - right.finishedAtMs;
        }
      }

      if (left.distanceM !== right.distanceM) {
        return right.distanceM - left.distanceM;
      }

      if (left.number !== right.number) {
        return left.number - right.number;
      }

      return left.raceEntryId.localeCompare(right.raceEntryId);
    })
    .map((state) => ({
      ...state,
      distanceM: Math.min(distanceM, state.distanceM),
    }));
}

function deterministicScore(seed: string) {
  let hash = 2_166_136_261;

  for (const character of seed) {
    hash ^= character.charCodeAt(0);
    hash = Math.imul(hash, 16_777_619);
  }

  return hash >>> 0;
}

function unitRandom(seed: string) {
  return deterministicScore(seed) / 0xffffffff;
}

function lerp(start: number, end: number, ratio: number) {
  return start + (end - start) * ratio;
}

function smoothStep(ratio: number) {
  const value = clamp(ratio, 0, 1);

  return value * value * (3 - 2 * value);
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function normalizePositiveNumber(value: number, label: string) {
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`${label} must be a positive number.`);
  }

  return value;
}

function normalizeNonNegativeNumber(value: number, label: string) {
  if (!Number.isFinite(value) || value < 0) {
    throw new Error(`${label} must be a non-negative number.`);
  }

  return value;
}
