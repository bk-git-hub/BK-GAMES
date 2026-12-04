import { randomBytes, randomUUID } from "node:crypto";

import {
  buildRacingSimulationFinal,
  type RacingSimulationFinalEntry,
} from "@bk-games/shared";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";

import { db } from "./client.js";
import {
  cancelRacingRaceInTransaction,
  insertRacingAction,
  placeRacingBetInTransaction,
  settleRacingRaceInTransaction,
  type RacingBetType,
} from "./racing-betting.js";
import { listUserRacingBets } from "./racing-bet-history.js";
import { listRacingRaceResults } from "./racing-history.js";
import { ensureRacingHorsesInTransaction } from "./racing-seed.js";
import {
  racingBets,
  racingBetSelections,
  racingHorses,
  racingRaceEntries,
  racingRaces,
  racingTables,
  wallets,
  type JsonObject,
} from "./schema.js";
import {
  WalletMutationError,
  getActiveWalletForUpdate,
  type WalletMutationTransaction,
} from "./wallet-transactions.js";

// Single-player BK Derby. Every player gets a private racing table, so race
// numbers count per player and one player's start never waits on another's.
// A start places the tickets, draws a random seed only after they are locked,
// runs the deterministic simulation, and settles, all in one transaction. The
// client replays the same simulation from the returned seed for the animation.

export type SoloRacingSimulationSettings = {
  prestartMs: number;
  runDurationMs: number;
  tickIntervalMs: number;
  roundEndDelayMs: number;
};

export type SoloRacingConfig = {
  fieldSize: number;
  minBet: bigint;
  maxBet: bigint;
  payoutRateBps: number;
  raceDistanceM: number;
  maxTicketsPerRace: number;
  betTypes: RacingBetType[];
  simulation: SoloRacingSimulationSettings;
};

export type SoloRacingTicketInput = {
  betType: string;
  // Horse numbers in selection order (1 = gate 1).
  entryNumbers: number[];
  amount: bigint;
};

export type StartSoloRacingRaceInput = {
  userId: string;
  commandId: string;
  tickets: SoloRacingTicketInput[];
};

export type SoloRacingRaceDetail = {
  race: {
    id: string;
    raceNo: number;
    status: string;
    phase: string;
    seed: string | null;
    distanceM: number;
    fieldSize: number;
    bettingOpensAt: Date | null;
    bettingClosesAt: Date | null;
    scheduledStartAt: Date | null;
    startedAt: Date | null;
    finishedAt: Date | null;
    settledAt: Date | null;
    cancelledAt: Date | null;
    cancelReason: string | null;
    resultOrder: string[];
    simulation: SoloRacingSimulationSettings;
  };
  entries: SoloRacingRaceEntryDetail[];
  bets: SoloRacingBetDetail[];
};

export type SoloRacingRaceEntryDetail = {
  raceEntryId: string;
  horseId: string;
  name: string;
  silkColor: string;
  number: number;
  gateNo: number;
  lane: number;
  finalRank: number | null;
  finishedAtMs: number | null;
};

export type SoloRacingBetDetail = {
  id: string;
  commandId: string;
  betType: string;
  status: string;
  amount: bigint;
  payoutAmount: bigint;
  oddsNumerator: number;
  oddsDenominator: number;
  createdAt: Date;
  settledAt: Date | null;
  selections: Array<{
    raceEntryId: string;
    entryNo: number;
    displayName: string;
    selectionOrder: number;
  }>;
};

export type StartSoloRacingRaceResult = {
  race: SoloRacingRaceDetail;
  walletBalance: bigint;
  // True when the command had already started this race and nothing changed.
  replayed: boolean;
};

export type SoloRacingState = {
  nextRaceNo: number;
  // The latest race until its result screen is over, so a reload can resume it.
  currentRace: SoloRacingRaceDetail | null;
};

export type SoloRacingErrorCode =
  | "INVALID_REQUEST"
  | "TABLE_NOT_OPEN"
  | "IDEMPOTENCY_CONFLICT"
  | "RACING_UNAVAILABLE";

export class SoloRacingError extends Error {
  readonly code: SoloRacingErrorCode;

  constructor(code: SoloRacingErrorCode, message: string) {
    super(message);
    this.code = code;
    this.name = "SoloRacingError";
  }
}

const soloRacingTableCodePrefix = "solo-";
const maxSeedDraws = 8;
const maxCommandIdLength = 128;

const soloRacingBetTypes: RacingBetType[] = [
  "WIN",
  "PLACE",
  "QUINELLA",
  "EXACTA",
  "QUINELLA_PLACE",
  "TRIO",
  "TRIFECTA",
];
const unorderedBetTypes = new Set<RacingBetType>([
  "QUINELLA",
  "QUINELLA_PLACE",
  "TRIO",
]);

const soloRacingSimulation: SoloRacingSimulationSettings = {
  prestartMs: 5_000,
  runDurationMs: 50_000,
  tickIntervalMs: 100,
  roundEndDelayMs: 10_000,
};

const soloRacingConfig: SoloRacingConfig = {
  fieldSize: 6,
  minBet: BigInt(100),
  maxBet: BigInt(6000),
  payoutRateBps: 9_000,
  raceDistanceM: 1_200,
  maxTicketsPerRace: 10,
  betTypes: soloRacingBetTypes,
  simulation: soloRacingSimulation,
};

const soloRacingTableValues = {
  name: "BK Derby Private Table",
  fieldSize: soloRacingConfig.fieldSize,
  minBet: soloRacingConfig.minBet,
  maxBet: soloRacingConfig.maxBet,
  payoutRateBps: soloRacingConfig.payoutRateBps,
  // A private table has no betting window: the player starts each race. The
  // window columns only need to pass the shared racing table checks; the gap
  // between betting close and the start is the start countdown.
  bettingTimeoutSeconds: 1,
  raceIntervalSeconds:
    (soloRacingSimulation.prestartMs +
      soloRacingSimulation.runDurationMs +
      soloRacingSimulation.roundEndDelayMs) /
    1000,
  bettingCloseBeforeStartSeconds: soloRacingSimulation.prestartMs / 1000,
  tickIntervalMs: soloRacingSimulation.tickIntervalMs,
  raceDistanceM: soloRacingConfig.raceDistanceM,
  roundEndDelaySeconds: soloRacingSimulation.roundEndDelayMs / 1000,
  rules: {
    mode: "SOLO",
    betTypes: soloRacingBetTypes,
    fixedOdds: true,
    oddsDenominator: 10_000,
    maxTicketsPerRace: soloRacingConfig.maxTicketsPerRace,
    prestartMs: soloRacingSimulation.prestartMs,
    runDurationMs: soloRacingSimulation.runDurationMs,
    roundEndDelayMs: soloRacingSimulation.roundEndDelayMs,
    seed: "RANDOM_AFTER_TICKETS_LOCK",
  } satisfies JsonObject,
};

type RacingTableRow = typeof racingTables.$inferSelect;
type RacingRaceRow = typeof racingRaces.$inferSelect;

type NormalizedSoloRacingTicket = {
  betType: RacingBetType;
  entryNumbers: number[];
  amount: bigint;
};

type NormalizedStartSoloRacingRaceInput = {
  userId: string;
  commandId: string;
  tickets: NormalizedSoloRacingTicket[];
  fingerprint: string;
};

export function getSoloRacingConfig(): SoloRacingConfig {
  return {
    ...soloRacingConfig,
    betTypes: [...soloRacingConfig.betTypes],
    simulation: { ...soloRacingConfig.simulation },
  };
}

export async function getSoloRacingState(input: {
  userId: string;
  now?: Date;
}): Promise<SoloRacingState> {
  const userId = requireUserId(input.userId);
  const now = input.now ?? new Date();
  const table = await findSoloRacingTable(db, userId);

  if (!table) {
    return { nextRaceNo: 1, currentRace: null };
  }

  const [latestRace] = await db
    .select()
    .from(racingRaces)
    .where(eq(racingRaces.tableId, table.id))
    .orderBy(desc(racingRaces.raceNo))
    .limit(1);

  if (!latestRace) {
    return { nextRaceNo: 1, currentRace: null };
  }

  return {
    nextRaceNo: latestRace.raceNo + 1,
    currentRace: isSoloRaceOnScreen(latestRace, now)
      ? await readSoloRacingRaceDetail(db, latestRace, userId)
      : null,
  };
}

export async function startSoloRacingRace(
  input: StartSoloRacingRaceInput,
): Promise<StartSoloRacingRaceResult> {
  const normalizedInput = normalizeStartSoloRacingRaceInput(input);

  return db.transaction(async (tx) => {
    const table = await lockSoloRacingTable(tx, normalizedInput.userId);
    const existingRace = await findRaceByStartCommand(
      tx,
      table.id,
      normalizedInput.commandId,
    );

    if (existingRace) {
      if (
        readRuntimeString(existingRace, "requestFingerprint") !==
        normalizedInput.fingerprint
      ) {
        throw new SoloRacingError(
          "IDEMPOTENCY_CONFLICT",
          `Command ${normalizedInput.commandId} was reused with different tickets.`,
        );
      }

      return {
        race: await readSoloRacingRaceDetail(
          tx,
          existingRace,
          normalizedInput.userId,
        ),
        walletBalance: await readWalletBalance(tx, normalizedInput.userId),
        replayed: true,
      };
    }

    if (table.status !== "OPEN") {
      throw new SoloRacingError(
        "TABLE_NOT_OPEN",
        `Racing table ${table.code} is ${table.status}.`,
      );
    }

    // Each ticket is checked against what the tickets before it leave, so
    // check the whole slip first to report an overspent slip as one.
    const wallet = await getActiveWalletForUpdate(tx, normalizedInput.userId);
    const totalStake = normalizedInput.tickets.reduce(
      (total, ticket) => total + ticket.amount,
      BigInt(0),
    );

    if (totalStake > wallet.balance - wallet.lockedBalance) {
      throw new WalletMutationError(
        "INSUFFICIENT_BALANCE",
        `The tickets total ${totalStake.toString()} points, more than the wallet holds.`,
      );
    }

    const horses = await findLineupHorses(tx, table.fieldSize);
    const createdAt = new Date();
    const [createdRace] = await tx
      .insert(racingRaces)
      .values({
        tableId: table.id,
        raceNo: await nextRaceNo(tx, table.id),
        status: "BETTING",
        phase: "BETTING",
        distanceM: table.raceDistanceM,
        fieldSize: table.fieldSize,
        bettingOpensAt: createdAt,
        startCommandId: normalizedInput.commandId,
        createdAt,
        updatedAt: createdAt,
      })
      .returning();

    if (!createdRace) {
      throw new SoloRacingError(
        "RACING_UNAVAILABLE",
        "Failed to create the race.",
      );
    }

    const entries = await tx
      .insert(racingRaceEntries)
      .values(
        horses.map((horse, index) => ({
          raceId: createdRace.id,
          horseId: horse.id,
          number: index + 1,
          gateNo: index + 1,
          lane: index + 1,
          createdAt,
          updatedAt: createdAt,
        })),
      )
      .returning();
    const entryIdByNumber = new Map(
      entries.map((entry) => [entry.number, entry.id]),
    );

    for (const [index, ticket] of normalizedInput.tickets.entries()) {
      await placeRacingBetInTransaction(tx, {
        raceId: createdRace.id,
        userId: normalizedInput.userId,
        amount: ticket.amount,
        commandId: `${normalizedInput.commandId}:${index + 1}`,
        betType: ticket.betType,
        selections: ticket.entryNumbers.map((entryNumber) => {
          const raceEntryId = entryIdByNumber.get(entryNumber);

          if (!raceEntryId) {
            throw new SoloRacingError(
              "INVALID_REQUEST",
              `Horse number ${entryNumber} is not in this race.`,
            );
          }

          return raceEntryId;
        }),
      });
    }

    const simulationEntries = entries
      .slice()
      .sort((left, right) => left.number - right.number)
      .map((entry) => ({ raceEntryId: entry.id, number: entry.number }));
    const draw = drawRaceResult(createdRace.distanceM, simulationEntries);
    const lockedAt = new Date();

    if (!draw) {
      await cancelRacingRaceInTransaction(tx, {
        raceId: createdRace.id,
        reason: "RACING_SIMULATION_UNFINISHED",
      });
      await tx
        .update(racingRaces)
        .set({
          bettingClosesAt: lockedAt,
          runtimeSnapshot: buildRuntimeSnapshot(normalizedInput, maxSeedDraws),
          updatedAt: lockedAt,
        })
        .where(eq(racingRaces.id, createdRace.id));
    } else {
      const startedAt = new Date(
        lockedAt.getTime() + soloRacingSimulation.prestartMs,
      );
      const lastFinishMs = Math.max(
        ...draw.entries.map((entry) => entry.finishedAtMs),
      );

      await tx
        .update(racingRaces)
        .set({
          status: "RUNNING",
          phase: "RUNNING",
          seed: draw.seed,
          seedLockedAt: lockedAt,
          bettingClosesAt: lockedAt,
          scheduledStartAt: startedAt,
          startedAt,
          runtimeSnapshot: buildRuntimeSnapshot(normalizedInput, draw.draws),
          updatedAt: lockedAt,
        })
        .where(eq(racingRaces.id, createdRace.id));

      await insertRacingAction(tx, {
        raceId: createdRace.id,
        actorType: "SYSTEM",
        actionType: "RACE_START",
        commandId: `race-start:${createdRace.id}`,
        amount: BigInt(0),
        payload: {
          mode: "SOLO",
          startedAt: startedAt.toISOString(),
          seedLockedAt: lockedAt.toISOString(),
          seedDraws: draw.draws,
        },
      });

      await settleRacingRaceInTransaction(tx, {
        raceId: createdRace.id,
        entries: draw.entries,
      });

      // Settlement records when the money moved. The race itself finishes on
      // screen when the last horse crosses the line.
      await tx
        .update(racingRaces)
        .set({
          finishedAt: new Date(startedAt.getTime() + Math.ceil(lastFinishMs)),
        })
        .where(eq(racingRaces.id, createdRace.id));
    }

    const [finalRace] = await tx
      .select()
      .from(racingRaces)
      .where(eq(racingRaces.id, createdRace.id))
      .limit(1);

    if (!finalRace) {
      throw new SoloRacingError(
        "RACING_UNAVAILABLE",
        `Race ${createdRace.id} disappeared after start.`,
      );
    }

    return {
      race: await readSoloRacingRaceDetail(
        tx,
        finalRace,
        normalizedInput.userId,
      ),
      walletBalance: await readWalletBalance(tx, normalizedInput.userId),
      replayed: false,
    };
  });
}

export async function listSoloRacingRaces(input: {
  userId: string;
  limit?: number;
  now?: Date;
}) {
  const table = await findSoloRacingTable(db, requireUserId(input.userId));

  if (!table) {
    return [];
  }

  return listRacingRaceResults({
    tableCode: table.code,
    limit: input.limit,
    finishedBefore: input.now ?? new Date(),
  });
}

export async function listSoloRacingBets(input: {
  userId: string;
  limit?: number;
}) {
  const userId = requireUserId(input.userId);
  const table = await findSoloRacingTable(db, userId);

  if (!table) {
    return [];
  }

  return listUserRacingBets({
    tableCode: table.code,
    userId,
    limit: input.limit,
  });
}

function isSoloRaceOnScreen(race: RacingRaceRow, now: Date) {
  if (race.status !== "SETTLED" || !race.finishedAt) {
    return false;
  }

  const simulation = readSimulationSettings(race);

  return now.getTime() < race.finishedAt.getTime() + simulation.roundEndDelayMs;
}

function drawRaceResult(
  distanceM: number,
  entries: Array<{ raceEntryId: string; number: number }>,
): { seed: string; entries: RacingSimulationFinalEntry[]; draws: number } | null {
  // Every horse shares the same base stats and its pace comes only from the
  // seed, so redrawing a seed that left a horse short of the line keeps every
  // horse's chances equal.
  for (let draw = 1; draw <= maxSeedDraws; draw += 1) {
    const seed = randomBytes(32).toString("hex");

    try {
      return {
        seed,
        draws: draw,
        entries: buildRacingSimulationFinal({
          seed,
          distanceM,
          runDurationMs: soloRacingSimulation.runDurationMs,
          tickIntervalMs: soloRacingSimulation.tickIntervalMs,
          entries,
        }),
      };
    } catch (error) {
      if (!isSimulationUnfinishedError(error)) {
        throw error;
      }
    }
  }

  return null;
}

function buildRuntimeSnapshot(
  input: NormalizedStartSoloRacingRaceInput,
  seedDraws: number,
): JsonObject {
  return {
    mode: "SOLO",
    requestFingerprint: input.fingerprint,
    seedDraws,
    prestartMs: soloRacingSimulation.prestartMs,
    runDurationMs: soloRacingSimulation.runDurationMs,
    tickIntervalMs: soloRacingSimulation.tickIntervalMs,
    roundEndDelayMs: soloRacingSimulation.roundEndDelayMs,
  };
}

function readSimulationSettings(
  race: RacingRaceRow,
): SoloRacingSimulationSettings {
  return {
    prestartMs: readRuntimeNumber(
      race,
      "prestartMs",
      soloRacingSimulation.prestartMs,
    ),
    runDurationMs: readRuntimeNumber(
      race,
      "runDurationMs",
      soloRacingSimulation.runDurationMs,
    ),
    tickIntervalMs: readRuntimeNumber(
      race,
      "tickIntervalMs",
      soloRacingSimulation.tickIntervalMs,
    ),
    roundEndDelayMs: readRuntimeNumber(
      race,
      "roundEndDelayMs",
      soloRacingSimulation.roundEndDelayMs,
    ),
  };
}

function readRuntimeNumber(
  race: RacingRaceRow,
  key: string,
  fallback: number,
) {
  const value = race.runtimeSnapshot?.[key];

  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? value
    : fallback;
}

function readRuntimeString(race: RacingRaceRow, key: string) {
  const value = race.runtimeSnapshot?.[key];

  return typeof value === "string" ? value : null;
}

async function readSoloRacingRaceDetail(
  executor: typeof db | WalletMutationTransaction,
  race: RacingRaceRow,
  userId: string,
): Promise<SoloRacingRaceDetail> {
  const entryRows = await executor
    .select({
      raceEntryId: racingRaceEntries.id,
      horseId: racingRaceEntries.horseId,
      name: racingHorses.name,
      silkColor: racingHorses.silkColor,
      number: racingRaceEntries.number,
      gateNo: racingRaceEntries.gateNo,
      lane: racingRaceEntries.lane,
      finalRank: racingRaceEntries.finalRank,
      finishedAtMs: racingRaceEntries.finishedAtMs,
    })
    .from(racingRaceEntries)
    .innerJoin(racingHorses, eq(racingRaceEntries.horseId, racingHorses.id))
    .where(eq(racingRaceEntries.raceId, race.id))
    .orderBy(asc(racingRaceEntries.number));
  const betRows = await executor
    .select()
    .from(racingBets)
    .where(and(eq(racingBets.raceId, race.id), eq(racingBets.userId, userId)))
    .orderBy(asc(racingBets.createdAt), asc(racingBets.commandId));
  const selectionRows =
    betRows.length === 0
      ? []
      : await executor
          .select({
            betId: racingBetSelections.betId,
            raceEntryId: racingBetSelections.raceEntryId,
            entryNo: racingRaceEntries.number,
            displayName: racingHorses.name,
            selectionOrder: racingBetSelections.selectionOrder,
          })
          .from(racingBetSelections)
          .innerJoin(
            racingRaceEntries,
            eq(racingBetSelections.raceEntryId, racingRaceEntries.id),
          )
          .innerJoin(
            racingHorses,
            eq(racingBetSelections.horseId, racingHorses.id),
          )
          .where(
            inArray(
              racingBetSelections.betId,
              betRows.map((bet) => bet.id),
            ),
          )
          .orderBy(
            asc(racingBetSelections.betId),
            asc(racingBetSelections.selectionOrder),
          );
  const selectionsByBetId = new Map<
    string,
    SoloRacingBetDetail["selections"]
  >();

  for (const row of selectionRows) {
    const selections = selectionsByBetId.get(row.betId) ?? [];
    selections.push({
      raceEntryId: row.raceEntryId,
      entryNo: row.entryNo,
      displayName: row.displayName,
      selectionOrder: row.selectionOrder,
    });
    selectionsByBetId.set(row.betId, selections);
  }

  return {
    race: {
      id: race.id,
      raceNo: race.raceNo,
      status: race.status,
      phase: race.phase,
      seed: race.seed,
      distanceM: race.distanceM,
      fieldSize: race.fieldSize,
      bettingOpensAt: race.bettingOpensAt,
      bettingClosesAt: race.bettingClosesAt,
      scheduledStartAt: race.scheduledStartAt,
      startedAt: race.startedAt,
      finishedAt: race.finishedAt,
      settledAt: race.settledAt,
      cancelledAt: race.cancelledAt,
      cancelReason: race.cancelReason,
      resultOrder: Array.isArray(race.resultOrder) ? race.resultOrder : [],
      simulation: readSimulationSettings(race),
    },
    entries: entryRows,
    bets: betRows.map((bet) => ({
      id: bet.id,
      commandId: bet.commandId,
      betType: bet.betType,
      status: bet.status,
      amount: bet.amount,
      payoutAmount: bet.payoutAmount,
      oddsNumerator: bet.oddsNumerator,
      oddsDenominator: bet.oddsDenominator,
      createdAt: bet.createdAt,
      settledAt: bet.settledAt,
      selections: selectionsByBetId.get(bet.id) ?? [],
    })),
  };
}

async function findSoloRacingTable(
  executor: typeof db | WalletMutationTransaction,
  userId: string,
) {
  const [table] = await executor
    .select()
    .from(racingTables)
    .where(eq(racingTables.ownerUserId, userId))
    .limit(1);

  return table ?? null;
}

async function lockSoloRacingTable(
  tx: WalletMutationTransaction,
  userId: string,
): Promise<RacingTableRow> {
  let table = await selectSoloRacingTableForUpdate(tx, userId);

  if (!table) {
    await tx
      .insert(racingTables)
      .values({
        code: `${soloRacingTableCodePrefix}${randomUUID()}`,
        ownerUserId: userId,
        status: "OPEN",
        ...soloRacingTableValues,
      })
      .onConflictDoNothing();
    table = await selectSoloRacingTableForUpdate(tx, userId);
  }

  if (!table) {
    throw new SoloRacingError(
      "RACING_UNAVAILABLE",
      "Failed to open the private racing table.",
    );
  }

  if (soloRacingTableNeedsSync(table)) {
    const [updated] = await tx
      .update(racingTables)
      .set({ ...soloRacingTableValues, updatedAt: new Date() })
      .where(eq(racingTables.id, table.id))
      .returning();

    return updated ?? table;
  }

  return table;
}

async function selectSoloRacingTableForUpdate(
  tx: WalletMutationTransaction,
  userId: string,
) {
  const [table] = await tx
    .select()
    .from(racingTables)
    .where(eq(racingTables.ownerUserId, userId))
    .limit(1)
    .for("update");

  return table ?? null;
}

// Private tables follow the code configuration; the status stays untouched so
// an operator can still close one table.
function soloRacingTableNeedsSync(table: RacingTableRow) {
  return (
    table.name !== soloRacingTableValues.name ||
    table.fieldSize !== soloRacingTableValues.fieldSize ||
    table.minBet !== soloRacingTableValues.minBet ||
    table.maxBet !== soloRacingTableValues.maxBet ||
    table.payoutRateBps !== soloRacingTableValues.payoutRateBps ||
    table.bettingTimeoutSeconds !==
      soloRacingTableValues.bettingTimeoutSeconds ||
    table.raceIntervalSeconds !== soloRacingTableValues.raceIntervalSeconds ||
    table.bettingCloseBeforeStartSeconds !==
      soloRacingTableValues.bettingCloseBeforeStartSeconds ||
    table.tickIntervalMs !== soloRacingTableValues.tickIntervalMs ||
    table.raceDistanceM !== soloRacingTableValues.raceDistanceM ||
    table.roundEndDelaySeconds !== soloRacingTableValues.roundEndDelaySeconds ||
    stableJsonStringify(table.rules) !==
      stableJsonStringify(soloRacingTableValues.rules)
  );
}

async function findRaceByStartCommand(
  tx: WalletMutationTransaction,
  tableId: string,
  commandId: string,
) {
  const [race] = await tx
    .select()
    .from(racingRaces)
    .where(
      and(
        eq(racingRaces.tableId, tableId),
        eq(racingRaces.startCommandId, commandId),
      ),
    )
    .limit(1);

  return race ?? null;
}

async function findLineupHorses(
  tx: WalletMutationTransaction,
  fieldSize: number,
) {
  let horses = await selectActiveHorses(tx, fieldSize);

  if (horses.length < fieldSize) {
    // First start on an empty database: seed the stable once.
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext('bk-games:racing-horses'))`,
    );
    horses = await selectActiveHorses(tx, fieldSize);

    if (horses.length < fieldSize) {
      await ensureRacingHorsesInTransaction(tx);
      horses = await selectActiveHorses(tx, fieldSize);
    }
  }

  if (horses.length < fieldSize) {
    throw new SoloRacingError(
      "RACING_UNAVAILABLE",
      `At least ${fieldSize} active horses are required.`,
    );
  }

  return horses;
}

async function selectActiveHorses(
  tx: WalletMutationTransaction,
  fieldSize: number,
) {
  return tx
    .select()
    .from(racingHorses)
    .where(eq(racingHorses.isActive, true))
    .orderBy(asc(racingHorses.createdAt), asc(racingHorses.name))
    .limit(fieldSize);
}

async function nextRaceNo(tx: WalletMutationTransaction, tableId: string) {
  const [row] = await tx
    .select({
      raceNo: sql<number>`coalesce(max(${racingRaces.raceNo}), 0) + 1`,
    })
    .from(racingRaces)
    .where(eq(racingRaces.tableId, tableId));

  return Number(row?.raceNo ?? 1);
}

async function readWalletBalance(
  tx: WalletMutationTransaction,
  userId: string,
) {
  const [wallet] = await tx
    .select({ balance: wallets.balance })
    .from(wallets)
    .where(eq(wallets.userId, userId))
    .limit(1);

  if (!wallet) {
    throw new SoloRacingError(
      "RACING_UNAVAILABLE",
      `Wallet for user ${userId} was not found.`,
    );
  }

  return wallet.balance;
}

function normalizeStartSoloRacingRaceInput(
  input: StartSoloRacingRaceInput,
): NormalizedStartSoloRacingRaceInput {
  const userId = requireUserId(input.userId);
  const commandId =
    typeof input.commandId === "string" ? input.commandId.trim() : "";

  if (!commandId || commandId.length > maxCommandIdLength) {
    throw new SoloRacingError(
      "INVALID_REQUEST",
      `commandId must be 1 to ${maxCommandIdLength} characters.`,
    );
  }

  if (
    !Array.isArray(input.tickets) ||
    input.tickets.length === 0 ||
    input.tickets.length > soloRacingConfig.maxTicketsPerRace
  ) {
    throw new SoloRacingError(
      "INVALID_REQUEST",
      `A race needs 1 to ${soloRacingConfig.maxTicketsPerRace} tickets.`,
    );
  }

  const tickets = input.tickets.map(normalizeSoloRacingTicket);

  return {
    userId,
    commandId,
    tickets,
    fingerprint: stableJsonStringify(
      tickets.map((ticket) => ({
        betType: ticket.betType,
        entryNumbers: ticket.entryNumbers,
        amount: ticket.amount.toString(),
      })),
    ),
  };
}

function normalizeSoloRacingTicket(
  ticket: SoloRacingTicketInput,
): NormalizedSoloRacingTicket {
  const betType = parseSoloRacingBetType(ticket.betType);
  const requiredCount = getSoloRacingSelectionCount(betType);
  const entryNumbers = Array.isArray(ticket.entryNumbers)
    ? ticket.entryNumbers
    : [];

  if (
    entryNumbers.length !== requiredCount ||
    entryNumbers.some(
      (entryNumber) =>
        !Number.isInteger(entryNumber) ||
        entryNumber < 1 ||
        entryNumber > soloRacingConfig.fieldSize,
    ) ||
    new Set(entryNumbers).size !== entryNumbers.length
  ) {
    throw new SoloRacingError(
      "INVALID_REQUEST",
      `${betType} needs ${requiredCount} different horse numbers between 1 and ${soloRacingConfig.fieldSize}.`,
    );
  }

  if (typeof ticket.amount !== "bigint" || ticket.amount <= BigInt(0)) {
    throw new SoloRacingError(
      "INVALID_REQUEST",
      "Ticket amount must be a positive integer.",
    );
  }

  return {
    betType,
    // Unordered tickets settle the same in any order, so store them sorted.
    entryNumbers: unorderedBetTypes.has(betType)
      ? entryNumbers.slice().sort((left, right) => left - right)
      : entryNumbers.slice(),
    amount: ticket.amount,
  };
}

function parseSoloRacingBetType(value: string): RacingBetType {
  const betType = soloRacingBetTypes.find((candidate) => candidate === value);

  if (!betType) {
    throw new SoloRacingError(
      "INVALID_REQUEST",
      `Unsupported racing bet type ${String(value)}.`,
    );
  }

  return betType;
}

export function getSoloRacingSelectionCount(betType: RacingBetType) {
  if (betType === "WIN" || betType === "PLACE") {
    return 1;
  }

  if (betType === "TRIO" || betType === "TRIFECTA") {
    return 3;
  }

  return 2;
}

function requireUserId(value: string) {
  const userId = typeof value === "string" ? value.trim() : "";

  if (!userId) {
    throw new SoloRacingError("INVALID_REQUEST", "userId is required.");
  }

  return userId;
}

function isSimulationUnfinishedError(error: unknown) {
  return (
    error instanceof Error &&
    error.message.startsWith("Racing simulation did not finish entry ")
  );
}

function stableJsonStringify(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableJsonStringify(item)).join(",")}]`;
  }

  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>).sort(
      ([leftKey], [rightKey]) => leftKey.localeCompare(rightKey),
    );

    return `{${entries
      .map(
        ([key, entryValue]) =>
          `${JSON.stringify(key)}:${stableJsonStringify(entryValue)}`,
      )
      .join(",")}}`;
  }

  return JSON.stringify(value) ?? "undefined";
}
