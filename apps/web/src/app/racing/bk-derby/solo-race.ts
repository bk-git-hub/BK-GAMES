import {
  getRacingCardOddsNumerator,
  type RacingCardOddsBoard,
  type RacingCardPace,
} from "@bk-games/shared/src/racing-card";
import {
  buildRacingCardRaceTimeline,
  drawRacingCardRaceResult,
} from "@bk-games/shared/src/racing-card-simulation";
import type {
  RacingLocalCardView,
  RacingLocalEntryForm,
  RacingLocalRaceSnapshot,
  RacingLocalRaceTip,
  RacingLocalTicketSnapshot,
} from "@bk-games/shared/src/racing-local";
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
  type RacingSoloRaceTimeline,
  type RacingSoloSimulationConfig,
  type RacingSoloTicketRequest,
} from "@bk-games/shared/src/racing-solo";
import type { RacingRunningStyle } from "@bk-games/shared/src/racing-stable";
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

// A race card as the race screen shows it: the horses with their records,
// how each runs its race, and the win odds. Never their stats, day or form.
export type SoloRaceCardEntry = {
  number: number;
  horseId: string;
  name: string;
  style: RacingRunningStyle;
  // Over RACING_ODDS_DENOMINATOR.
  winOddsNumerator: number;
  // The horse's record before the race; null on races from before records.
  form: RacingLocalEntryForm | null;
};

export type SoloRaceCard = {
  raceNo: number;
  distanceM: number;
  pace: RacingCardPace;
  // In number order.
  entries: SoloRaceCardEntry[];
};

export type SoloRaceRun = {
  kind: SoloRaceKind;
  raceId: string;
  raceNo: number;
  distanceM: number;
  // The card the race ran from; null for a race from before race cards.
  card: SoloRaceCard | null;
  // In number order, with the settled rank and finish time of every horse.
  entries: SoloRaceEntry[];
  // On this browser's clock.
  timeline: RacingSoloRaceTimeline;
  // Null when this browser's replay disagreed with the settled result; the
  // race then shows its result without the animation.
  frames: RacingSimulationTimeline | null;
  tickets: RacingLocalTicketSnapshot[];
  payoutTotal: number;
  // The tipsters' picks the player bought for the race.
  boughtTips: RacingLocalRaceTip[];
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
  // The race whose card the ticket was picked from.
  raceNo: number;
  betType: RacingBetType;
  // Horse numbers in selection order.
  entryNumbers: number[];
  amount: number;
};

export function createRaceCardView(
  card: RacingLocalCardView,
  oddsBoard: RacingCardOddsBoard,
): SoloRaceCard {
  return {
    raceNo: card.raceNo,
    distanceM: card.distanceM,
    pace: card.pace,
    entries: card.entries.map((entry) => ({
      number: entry.number,
      horseId: entry.horseId,
      name: entry.name,
      style: entry.style,
      winOddsNumerator:
        getRacingCardOddsNumerator(oddsBoard, "WIN", [entry.number]) ?? 0,
      form: entry.form,
    })),
  };
}

// The card a settled race ran from, as the race stored it: the records the
// player saw before the race, never the result.
export function getStoredRaceCardView(
  race: RacingLocalRaceSnapshot,
): SoloRaceCard | null {
  if (!race.card) {
    return null;
  }

  const cardEntryByNumber = new Map(
    race.card.entries.map((entry) => [entry.number, entry]),
  );
  const entries: SoloRaceCardEntry[] = [];

  for (const entry of [...race.entries].sort(
    (left, right) => left.number - right.number,
  )) {
    const cardEntry = cardEntryByNumber.get(entry.number);

    if (!cardEntry) {
      return null;
    }

    entries.push({
      number: entry.number,
      horseId: entry.horseId,
      name: entry.name,
      style: cardEntry.style,
      winOddsNumerator: cardEntry.winOddsNumerator,
      form: cardEntry.form ?? null,
    });
  }

  return {
    raceNo: race.raceNo,
    distanceM: race.distanceM,
    pace: race.card.pace,
    entries,
  };
}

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

// A race the device settled. The browser replays it; the settled ranks and
// finish times stay the result either way.
export function createPointsRun(
  race: RacingLocalRaceSnapshot,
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
  const frames = race.card
    ? tryBuildCardFrames({
        seed: race.seed,
        distanceM: race.distanceM,
        simulation: race.simulation,
        entries: raceEntries,
        styleByNumber: new Map(
          race.card.entries.map((entry) => [entry.number, entry.style]),
        ),
      })
    : tryBuildFrames({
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
    card: getStoredRaceCardView(race),
    entries,
    timeline,
    frames: replayMatches ? frames : null,
    tickets: race.tickets,
    payoutTotal: race.tickets.reduce(
      (total, ticket) =>
        ticket.status === "WON" ? total + Number(ticket.payoutAmount) : total,
      0,
    ),
    boughtTips: (race.tips ?? []).filter((tip) => tip.purchase),
  };
}

// A race only this browser runs, from the next race's card: no tickets, no
// points, no record. It draws its own result from the crowd's chances, so it
// shows how the card can run, not how the next race will, and tells nothing
// the card does not.
export function createPracticeRun(input: {
  card: RacingLocalCardView;
  cardView: SoloRaceCard;
  simulation: RacingSoloSimulationConfig;
  raceNo: number;
  nowMs: number;
  createSeed: () => string;
}): SoloRaceRun | null {
  const { card } = input;
  const seed = input.createSeed();
  const raceId = `practice-${seed.slice(0, 16)}`;
  const raceEntries = createLineupEntries(
    card.entries.map(({ horseId, name, silkColor, number }) => ({
      horseId,
      name,
      silkColor,
      number,
    })),
  ).map((entry) => ({
    ...entry,
    raceEntryId: `${raceId}-${entry.number}`,
  }));
  const cardEntryByNumber = new Map(
    card.entries.map((entry) => [entry.number, entry]),
  );
  let frames: RacingSimulationTimeline;

  try {
    const final = drawRacingCardRaceResult({
      seed,
      distanceM: card.distanceM,
      entries: raceEntries.map((entry) => ({
        raceEntryId: entry.raceEntryId,
        number: entry.number,
        strength: cardEntryByNumber.get(entry.number)?.marketChance ?? 0,
      })),
    });
    const finishById = new Map(
      final.map((entry) => [entry.raceEntryId, entry.finishedAtMs]),
    );

    frames = buildRacingCardRaceTimeline({
      seed,
      distanceM: card.distanceM,
      tickIntervalMs: input.simulation.tickIntervalMs,
      entries: raceEntries.map((entry) => ({
        raceEntryId: entry.raceEntryId,
        number: entry.number,
        style: cardEntryByNumber.get(entry.number)?.style ?? "STALKER",
        finishedAtMs: finishById.get(entry.raceEntryId) ?? 0,
      })),
    });
  } catch {
    return null;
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

  if (entries.length !== raceEntries.length) {
    return null;
  }

  const lastFinishMs = Math.max(...entries.map((entry) => entry.finishedAtMs));
  const startMs = input.nowMs + input.simulation.prestartMs;
  const finishMs = startMs + Math.ceil(lastFinishMs);

  return {
    kind: "practice",
    raceId,
    raceNo: input.raceNo,
    distanceM: card.distanceM,
    card: input.cardView,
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
    boughtTips: [],
  };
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
export function getSlipFingerprint(slip: SoloSlipTicket[], raceNo: number) {
  return JSON.stringify({ raceNo, tickets: toStartTicketRequests(slip) });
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

// A race from a card replays from its seed toward the stored finish times.
function tryBuildCardFrames(input: {
  seed: string;
  distanceM: number;
  simulation: RacingSoloSimulationConfig;
  entries: Array<
    Pick<RacingRaceEntrySnapshot, "raceEntryId" | "number" | "finishedAtMs">
  >;
  styleByNumber: Map<number, RacingRunningStyle>;
}) {
  try {
    return buildRacingCardRaceTimeline({
      seed: input.seed,
      distanceM: input.distanceM,
      tickIntervalMs: input.simulation.tickIntervalMs,
      entries: input.entries.map((entry) => {
        const style = input.styleByNumber.get(entry.number);

        if (!style || entry.finishedAtMs === null) {
          throw new Error(`Entry ${entry.number} cannot be replayed.`);
        }

        return {
          raceEntryId: entry.raceEntryId,
          number: entry.number,
          style,
          finishedAtMs: entry.finishedAtMs,
        };
      }),
    });
  } catch {
    return null;
  }
}

// A race from before race cards replays with the original simulation.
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
