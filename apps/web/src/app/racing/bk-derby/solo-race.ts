import {
  buildRacingSimulationTimeline,
  sampleRacingSimulationTimeline,
  type RacingSimulationTick,
  type RacingSimulationTimeline,
} from "@bk-games/shared/src/racing-simulation";
import {
  getRacingSoloRacePhase,
  getRacingSoloRaceTimeline,
  type RacingSoloRacePhase,
  type RacingSoloRaceSnapshot,
  type RacingSoloRaceTimeline,
  type RacingSoloSimulationConfig,
  type RacingSoloTicketRequest,
  type RacingSoloTicketSnapshot,
} from "@bk-games/shared/src/racing-solo";
import type {
  RacingBetType,
  RacingHorseSnapshot,
  RacingRaceEntrySnapshot,
  RacingSettledRaceSnapshot,
} from "@bk-games/shared/src/socket-events";

// Single-player BK Derby on the browser side: a settled race (or a practice
// seed) becomes what the track shows at any moment on this browser's clock.

export type SoloRaceKind = "points" | "practice";

export type SoloRaceEntry = RacingRaceEntrySnapshot & {
  finalRank: number;
  finishedAtMs: number;
};

export type SoloRaceRun = {
  kind: SoloRaceKind;
  raceId: string;
  raceNo: number;
  distanceM: number;
  // In number order, with the settled rank and finish time of every horse.
  entries: SoloRaceEntry[];
  // On this browser's clock.
  timeline: RacingSoloRaceTimeline;
  // Null when this browser's replay disagreed with the settled result; the
  // race then shows its result without the animation.
  frames: RacingSimulationTimeline | null;
  tickets: RacingSoloTicketSnapshot[];
  payoutTotal: number;
};

export type SoloRaceTick = RacingSimulationTick & { raceId: string };

export type SoloRaceFinishMark = {
  finishedAtMs: number;
  observedAtMs: number;
  raceEntryId: string;
  raceId: string;
  rank: number;
};

export type SoloSlipTicket = {
  id: string;
  betType: RacingBetType;
  // Horse numbers in selection order.
  entryNumbers: number[];
  amount: number;
};

const maxPracticeSeedDraws = 8;

export function createLineupEntries(
  horses: RacingHorseSnapshot[],
): RacingRaceEntrySnapshot[] {
  return [...horses]
    .sort((left, right) => left.number - right.number)
    .map((horse) => ({
      ...horse,
      raceEntryId: `lineup-${horse.number}`,
      gateNo: horse.number,
      lane: horse.number,
      finalRank: null,
      finishedAtMs: null,
    }));
}

// A race the server settled. The browser replays its seed; the server's ranks
// and finish times stay the result either way.
export function createPointsRun(
  race: RacingSoloRaceSnapshot,
  input: {
    clockOffsetMs: number;
    nowMs: number;
    // True for a race this browser just started: its countdown then runs in
    // full from now instead of from when the server locked the tickets.
    startsNow: boolean;
  },
): SoloRaceRun | null {
  if (race.status !== "SETTLED" || !race.seed) {
    return null;
  }

  const serverTimeline = getRacingSoloRaceTimeline(race, input.clockOffsetMs);

  if (!serverTimeline) {
    return null;
  }

  const raceEntries = [...race.entries].sort(
    (left, right) => left.number - right.number,
  );
  const frames = tryBuildFrames({
    seed: race.seed,
    distanceM: race.distanceM,
    simulation: race.simulation,
    entries: raceEntries,
  });
  const replayByEntryId = new Map(
    frames?.final.map((entry) => [entry.raceEntryId, entry]) ?? [],
  );
  const entries: SoloRaceEntry[] = [];
  let replayMatches = frames !== null;

  for (const entry of raceEntries) {
    const replay = replayByEntryId.get(entry.raceEntryId);
    const finalRank = entry.finalRank ?? replay?.finalRank ?? null;
    const finishedAtMs = entry.finishedAtMs ?? replay?.finishedAtMs ?? null;

    if (finalRank === null || finishedAtMs === null) {
      return null;
    }

    if (
      replay?.finalRank !== finalRank ||
      replay.finishedAtMs !== finishedAtMs
    ) {
      replayMatches = false;
    }

    entries.push({ ...entry, finalRank, finishedAtMs });
  }

  let timeline = serverTimeline;

  if (!replayMatches) {
    if (input.nowMs < serverTimeline.finishMs) {
      timeline = shiftTimeline(
        serverTimeline,
        input.nowMs - serverTimeline.finishMs,
      );
    }
  } else if (input.startsNow && input.nowMs > serverTimeline.countdownStartMs) {
    timeline = shiftTimeline(
      serverTimeline,
      input.nowMs - serverTimeline.countdownStartMs,
    );
  }

  return {
    kind: "points",
    raceId: race.raceId,
    raceNo: race.raceNo,
    distanceM: race.distanceM,
    entries,
    timeline,
    frames: replayMatches ? frames : null,
    tickets: race.tickets,
    payoutTotal: race.tickets.reduce(
      (total, ticket) =>
        ticket.status === "WON" ? total + Number(ticket.payoutAmount) : total,
      0,
    ),
  };
}

// A race only this browser runs: no tickets, no points, no record.
export function createPracticeRun(input: {
  lineup: RacingRaceEntrySnapshot[];
  distanceM: number;
  simulation: RacingSoloSimulationConfig;
  raceNo: number;
  nowMs: number;
  createSeed: () => string;
}): SoloRaceRun | null {
  // Like the server, draw again in the rare case a horse misses the line;
  // every horse is equal, so this keeps every horse's chances equal.
  for (let draw = 0; draw < maxPracticeSeedDraws; draw += 1) {
    const seed = input.createSeed();
    const raceId = `practice-${seed.slice(0, 16)}`;
    const raceEntries = input.lineup.map((entry) => ({
      ...entry,
      raceEntryId: `${raceId}-${entry.number}`,
    }));
    const frames = tryBuildFrames({
      seed,
      distanceM: input.distanceM,
      simulation: input.simulation,
      entries: raceEntries,
    });

    if (!frames) {
      continue;
    }

    const finalByEntryId = new Map(
      frames.final.map((entry) => [entry.raceEntryId, entry]),
    );
    const entries = raceEntries.flatMap((entry) => {
      const final = finalByEntryId.get(entry.raceEntryId);

      return final
        ? [
            {
              ...entry,
              finalRank: final.finalRank,
              finishedAtMs: final.finishedAtMs,
            },
          ]
        : [];
    });
    const lastFinishMs = Math.max(
      ...entries.map((entry) => entry.finishedAtMs),
    );
    const startMs = input.nowMs + input.simulation.prestartMs;
    const finishMs = startMs + Math.ceil(lastFinishMs);

    return {
      kind: "practice",
      raceId,
      raceNo: input.raceNo,
      distanceM: input.distanceM,
      entries,
      timeline: {
        countdownStartMs: input.nowMs,
        startMs,
        finishMs,
        roundEndMs: finishMs + input.simulation.roundEndDelayMs,
      },
      frames,
      tickets: [],
      payoutTotal: 0,
    };
  }

  return null;
}

export function getSoloRunPhase(
  run: SoloRaceRun,
  nowMs: number,
): RacingSoloRacePhase {
  return getRacingSoloRacePhase(run.timeline, nowMs);
}

export function isSoloRunActive(run: SoloRaceRun | null, nowMs: number) {
  if (!run) {
    return false;
  }

  const phase = getSoloRunPhase(run, nowMs);

  return phase === "COUNTDOWN" || phase === "RUNNING";
}

export function getSoloRunFinishedCount(run: SoloRaceRun, nowMs: number) {
  const elapsedMs = nowMs - run.timeline.startMs;

  return run.entries.filter((entry) => elapsedMs >= entry.finishedAtMs)
    .length;
}

// The horses that crossed the line, first finisher first.
export function getSoloRunFinishMarks(
  run: SoloRaceRun,
  finishedCount: number,
): SoloRaceFinishMark[] {
  return getEntriesInFinishOrder(run)
    .slice(0, finishedCount)
    .map((entry) => ({
      finishedAtMs: entry.finishedAtMs,
      observedAtMs: run.timeline.startMs + entry.finishedAtMs,
      raceEntryId: entry.raceEntryId,
      raceId: run.raceId,
      rank: entry.finalRank,
    }));
}

// Entries with a result only for the horses already past the line.
export function getSoloRunVisibleEntries(
  run: SoloRaceRun,
  finishedCount: number,
): RacingRaceEntrySnapshot[] {
  const finishedEntryIds = new Set(
    getEntriesInFinishOrder(run)
      .slice(0, finishedCount)
      .map((entry) => entry.raceEntryId),
  );

  return run.entries.map((entry) =>
    finishedEntryIds.has(entry.raceEntryId)
      ? entry
      : { ...entry, finalRank: null, finishedAtMs: null },
  );
}

export function sampleSoloRunTick(
  run: SoloRaceRun,
  nowMs: number,
): SoloRaceTick | null {
  const elapsedMs = nowMs - run.timeline.startMs;
  const lastFinishMs = getLastFinishMs(run);

  if (elapsedMs < 0) {
    return null;
  }

  if (elapsedMs < lastFinishMs) {
    return run.frames
      ? {
          ...sampleRacingSimulationTimeline(run.frames, elapsedMs),
          raceId: run.raceId,
        }
      : null;
  }

  return {
    raceId: run.raceId,
    elapsedMs: lastFinishMs,
    positions: getEntriesInFinishOrder(run).map((entry) => ({
      raceEntryId: entry.raceEntryId,
      progress: 1,
      rank: entry.finalRank,
      distanceM: run.distanceM,
      finishedAtMs: entry.finishedAtMs,
    })),
  };
}

export function toSettledRaceSnapshot(
  run: SoloRaceRun,
): RacingSettledRaceSnapshot {
  const startedAt = new Date(run.timeline.startMs).toISOString();
  const finishedAt = new Date(run.timeline.finishMs).toISOString();
  const lockedAt = new Date(run.timeline.countdownStartMs).toISOString();

  return {
    raceId: run.raceId,
    raceNo: run.raceNo,
    status: "SETTLED",
    phase: "SETTLED",
    scheduledStartAt: startedAt,
    bettingOpensAt: lockedAt,
    bettingClosesAt: lockedAt,
    startedAt,
    finishedAt,
    settledAt: finishedAt,
    resultOrder: getEntriesInFinishOrder(run).map((entry) => entry.raceEntryId),
    entries: run.entries,
  };
}

export function getSlipTotal(slip: SoloSlipTicket[]) {
  return slip.reduce((total, ticket) => total + ticket.amount, 0);
}

export function toStartTicketRequests(
  slip: SoloSlipTicket[],
): RacingSoloTicketRequest[] {
  return slip.map((ticket) => ({
    betType: ticket.betType,
    entryNumbers: [...ticket.entryNumbers],
    amount: ticket.amount.toString(),
  }));
}

// Two slips with the same fingerprint make the same start request, so a retry
// can reuse its command id.
export function getSlipFingerprint(slip: SoloSlipTicket[]) {
  return JSON.stringify(toStartTicketRequests(slip));
}

// Settled ranks follow finish times, so rank order is finish order.
function getEntriesInFinishOrder(run: SoloRaceRun) {
  return [...run.entries].sort(
    (left, right) =>
      left.finalRank - right.finalRank ||
      left.finishedAtMs - right.finishedAtMs,
  );
}

function getLastFinishMs(run: SoloRaceRun) {
  return Math.max(...run.entries.map((entry) => entry.finishedAtMs));
}

function shiftTimeline(
  timeline: RacingSoloRaceTimeline,
  shiftMs: number,
): RacingSoloRaceTimeline {
  return {
    countdownStartMs: timeline.countdownStartMs + shiftMs,
    startMs: timeline.startMs + shiftMs,
    finishMs: timeline.finishMs + shiftMs,
    roundEndMs: timeline.roundEndMs + shiftMs,
  };
}

function tryBuildFrames(input: {
  seed: string;
  distanceM: number;
  simulation: RacingSoloSimulationConfig;
  entries: Array<Pick<RacingRaceEntrySnapshot, "raceEntryId" | "number">>;
}) {
  try {
    return buildRacingSimulationTimeline({
      seed: input.seed,
      distanceM: input.distanceM,
      runDurationMs: input.simulation.runDurationMs,
      tickIntervalMs: input.simulation.tickIntervalMs,
      entries: input.entries.map((entry) => ({
        raceEntryId: entry.raceEntryId,
        number: entry.number,
      })),
    });
  } catch {
    return null;
  }
}
