import assert from "node:assert/strict";

import { buildRacingSimulationFinal } from "@bk-games/shared";
import { and, eq, inArray } from "drizzle-orm";

import {
  applyWalletMutation,
  authUsers,
  db,
  ensureUserGameAccount,
  getSoloRacingState,
  listSoloRacingBets,
  listSoloRacingRaces,
  pointLedgers,
  pool,
  racingActions,
  racingBets,
  racingBetSelections,
  racingRaceEntries,
  racingRaces,
  racingTables,
  startSoloRacingRace,
  userProfiles,
  wallets,
  type StartSoloRacingRaceResult,
} from "../src/index";

const runId = Date.now();
const userIds = [`racing-solo-smoke-a-${runId}`, `racing-solo-smoke-b-${runId}`];
const [userId, otherUserId] = userIds as [string, string];
const startingBalance = BigInt(20_000);

async function cleanup() {
  const tables = await db
    .select({ id: racingTables.id })
    .from(racingTables)
    .where(inArray(racingTables.ownerUserId, userIds));
  const tableIds = tables.map((table) => table.id);

  if (tableIds.length > 0) {
    const races = await db
      .select({ id: racingRaces.id })
      .from(racingRaces)
      .where(inArray(racingRaces.tableId, tableIds));
    const raceIds = races.map((race) => race.id);

    if (raceIds.length > 0) {
      await db.delete(racingActions).where(inArray(racingActions.raceId, raceIds));
      await db
        .delete(racingBetSelections)
        .where(inArray(racingBetSelections.raceId, raceIds));
      await db.delete(racingBets).where(inArray(racingBets.raceId, raceIds));
      await db
        .delete(racingRaceEntries)
        .where(inArray(racingRaceEntries.raceId, raceIds));
      await db.delete(racingRaces).where(inArray(racingRaces.id, raceIds));
    }

    await db.delete(racingTables).where(inArray(racingTables.id, tableIds));
  }

  await db.delete(pointLedgers).where(inArray(pointLedgers.userId, userIds));
  await db.delete(wallets).where(inArray(wallets.userId, userIds));
  await db.delete(userProfiles).where(inArray(userProfiles.userId, userIds));
  await db.delete(authUsers).where(inArray(authUsers.id, userIds));
}

async function createFundedUser(id: string) {
  await db.insert(authUsers).values({
    id,
    name: "Racing Solo Smoke",
    email: `${id}@example.com`,
    emailVerified: false,
  });
  await ensureUserGameAccount({ userId: id, displayName: "Racing Solo Smoke" });
  await applyWalletMutation({
    userId: id,
    category: "ADMIN",
    type: "ADMIN_ADJUST",
    delta: startingBalance,
    referenceType: "RACING_SOLO_SMOKE",
    referenceId: `grant:${id}`,
    idempotencyKey: `racing-solo-smoke:grant:${id}`,
  });
}

async function walletBalance(id: string) {
  const [wallet] = await db
    .select({ balance: wallets.balance })
    .from(wallets)
    .where(eq(wallets.userId, id));

  assert.ok(wallet, `wallet for ${id}`);
  return wallet.balance;
}

async function ledgerCount(id: string) {
  const rows = await db
    .select({ id: pointLedgers.id })
    .from(pointLedgers)
    .where(eq(pointLedgers.userId, id));

  return rows.length;
}

async function expectRejects(
  promise: Promise<unknown>,
  code: string,
  label: string,
) {
  await assert.rejects(
    promise,
    (error: unknown) => {
      assert.equal(
        (error as { code?: string }).code,
        code,
        `${label}: ${String(error)}`,
      );
      return true;
    },
    label,
  );
}

function assertSettledRace(result: StartSoloRacingRaceResult) {
  const { race, entries, bets } = result.race;

  assert.equal(race.status, "SETTLED");
  assert.equal(race.phase, "SETTLED");
  assert.match(race.seed ?? "", /^[0-9a-f]{64}$/);
  assert.ok(race.bettingClosesAt && race.startedAt && race.finishedAt);
  assert.equal(
    race.startedAt.getTime() - race.bettingClosesAt.getTime(),
    race.simulation.prestartMs,
  );
  assert.deepEqual(
    entries.map((entry) => entry.number),
    [1, 2, 3, 4, 5, 6],
  );
  assert.deepEqual(
    entries.map((entry) => entry.finalRank).sort(),
    [1, 2, 3, 4, 5, 6],
  );

  const lastFinishMs = Math.max(
    ...entries.map((entry) => entry.finishedAtMs ?? 0),
  );
  assert.equal(
    race.finishedAt.getTime(),
    race.startedAt.getTime() + Math.ceil(lastFinishMs),
  );

  // The client replays the race from the seed; it must land on the same order.
  const replay = buildRacingSimulationFinal({
    seed: race.seed ?? "",
    distanceM: race.distanceM,
    runDurationMs: race.simulation.runDurationMs,
    tickIntervalMs: race.simulation.tickIntervalMs,
    entries: entries.map((entry) => ({
      raceEntryId: entry.raceEntryId,
      number: entry.number,
    })),
  });
  assert.deepEqual(
    replay.map((entry) => entry.raceEntryId),
    race.resultOrder,
  );

  for (const bet of bets) {
    assert.ok(["WON", "LOST"].includes(bet.status), `bet ${bet.id} settled`);
    assert.equal(bet.payoutAmount > BigInt(0), bet.status === "WON");
  }
}

async function main() {
  await cleanup();
  await createFundedUser(userId);
  await createFundedUser(otherUserId);

  const initialState = await getSoloRacingState({ userId });
  assert.deepEqual(initialState, { nextRaceNo: 1, currentRace: null });

  const tickets = [
    { betType: "WIN", entryNumbers: [1], amount: BigInt(500) },
    { betType: "QUINELLA", entryNumbers: [4, 2], amount: BigInt(300) },
    { betType: "TRIFECTA", entryNumbers: [3, 1, 5], amount: BigInt(200) },
  ];
  const stake = BigInt(1_000);
  const ledgersBefore = await ledgerCount(userId);
  const first = await startSoloRacingRace({
    userId,
    commandId: `smoke-${runId}-1`,
    tickets,
  });

  assertSettledRace(first);
  assert.equal(first.replayed, false);
  assert.equal(first.race.race.raceNo, 1);
  assert.equal(first.race.bets.length, 3);
  assert.deepEqual(
    first.race.bets[1]?.selections.map((selection) => selection.entryNo),
    [2, 4],
    "unordered tickets are stored sorted",
  );

  const payout = first.race.bets.reduce(
    (total, bet) => total + bet.payoutAmount,
    BigInt(0),
  );
  assert.equal(first.walletBalance, startingBalance - stake + payout);
  assert.equal(await walletBalance(userId), first.walletBalance);

  const wonBets = first.race.bets.filter((bet) => bet.status === "WON").length;
  assert.equal(await ledgerCount(userId), ledgersBefore + 3 + wonBets);

  const replay = await startSoloRacingRace({
    userId,
    commandId: `smoke-${runId}-1`,
    tickets,
  });
  assert.equal(replay.replayed, true);
  assert.equal(replay.race.race.id, first.race.race.id);
  assert.equal(replay.walletBalance, first.walletBalance);
  assert.equal(await ledgerCount(userId), ledgersBefore + 3 + wonBets);

  await expectRejects(
    startSoloRacingRace({
      userId,
      commandId: `smoke-${runId}-1`,
      tickets: tickets.slice(0, 1),
    }),
    "IDEMPOTENCY_CONFLICT",
    "same command, different tickets",
  );
  await expectRejects(
    startSoloRacingRace({
      userId,
      commandId: `smoke-${runId}-bad-count`,
      tickets: [{ betType: "EXACTA", entryNumbers: [1], amount: BigInt(100) }],
    }),
    "INVALID_REQUEST",
    "wrong selection count",
  );
  await expectRejects(
    startSoloRacingRace({
      userId,
      commandId: `smoke-${runId}-low`,
      tickets: [{ betType: "WIN", entryNumbers: [2], amount: BigInt(50) }],
    }),
    "BET_TOO_LOW",
    "below the minimum bet",
  );

  // A slip that costs more than the wallet holds is refused as a whole.
  const balanceBeforeOverdraw = await walletBalance(userId);
  await db
    .update(wallets)
    .set({ balance: BigInt(700) })
    .where(eq(wallets.userId, userId));
  await expectRejects(
    startSoloRacingRace({
      userId,
      commandId: `smoke-${runId}-overdraw`,
      tickets: [
        { betType: "WIN", entryNumbers: [2], amount: BigInt(500) },
        { betType: "WIN", entryNumbers: [3], amount: BigInt(500) },
      ],
    }),
    "INSUFFICIENT_BALANCE",
    "the slip costs more than the balance",
  );
  assert.equal(await walletBalance(userId), BigInt(700));
  assert.equal((await getSoloRacingState({ userId })).nextRaceNo, 2);
  await db
    .update(wallets)
    .set({ balance: balanceBeforeOverdraw })
    .where(eq(wallets.userId, userId));

  // Atomic: the second ticket is over the limit, so the first is not kept.
  const ledgersBeforeAtomic = await ledgerCount(userId);
  await expectRejects(
    startSoloRacingRace({
      userId,
      commandId: `smoke-${runId}-atomic`,
      tickets: [
        { betType: "WIN", entryNumbers: [2], amount: BigInt(500) },
        { betType: "WIN", entryNumbers: [3], amount: BigInt(6_001) },
      ],
    }),
    "BET_TOO_HIGH",
    "second ticket exceeds the maximum bet",
  );
  assert.equal(await walletBalance(userId), balanceBeforeOverdraw);
  assert.equal(await ledgerCount(userId), ledgersBeforeAtomic);
  assert.equal((await getSoloRacingState({ userId })).nextRaceNo, 2);

  const finishedAt = first.race.race.finishedAt;
  assert.ok(finishedAt);
  const duringRace = await getSoloRacingState({
    userId,
    now: new Date(finishedAt.getTime() - 1_000),
  });
  assert.equal(duringRace.currentRace?.race.id, first.race.race.id);
  assert.equal(duringRace.currentRace?.race.seed, first.race.race.seed);
  const afterResult = await getSoloRacingState({
    userId,
    now: new Date(
      finishedAt.getTime() + first.race.race.simulation.roundEndDelayMs,
    ),
  });
  assert.equal(afterResult.currentRace, null);

  assert.equal(
    (
      await listSoloRacingRaces({
        userId,
        now: new Date(finishedAt.getTime() - 1),
      })
    ).length,
    0,
    "race history waits for the finish",
  );
  const history = await listSoloRacingRaces({ userId, now: finishedAt });
  assert.equal(history[0]?.race.id, first.race.race.id);
  assert.equal(history[0]?.entries.length, 6);
  assert.equal((await listSoloRacingBets({ userId })).length, 3);

  // Per-player tables: the other player starts from race 1.
  const other = await startSoloRacingRace({
    userId: otherUserId,
    commandId: `smoke-${runId}-other`,
    tickets: [{ betType: "PLACE", entryNumbers: [6], amount: BigInt(100) }],
  });
  assertSettledRace(other);
  assert.equal(other.race.race.raceNo, 1);
  assert.notEqual(other.race.race.seed, first.race.race.seed);
  assert.equal((await listSoloRacingBets({ userId: otherUserId })).length, 1);

  // Concurrent starts by one player are serialized on the private table.
  const [second, third] = await Promise.all([
    startSoloRacingRace({
      userId,
      commandId: `smoke-${runId}-2`,
      tickets: [{ betType: "WIN", entryNumbers: [2], amount: BigInt(100) }],
    }),
    startSoloRacingRace({
      userId,
      commandId: `smoke-${runId}-3`,
      tickets: [{ betType: "WIN", entryNumbers: [3], amount: BigInt(100) }],
    }),
  ]);
  assert.deepEqual(
    [second.race.race.raceNo, third.race.race.raceNo].sort(),
    [2, 3],
  );

  // A retried command racing its original charges once.
  const ledgersBeforeRetry = await ledgerCount(userId);
  const retryTickets = [
    { betType: "EXACTA", entryNumbers: [5, 6], amount: BigInt(100) },
  ];
  const [original, retry] = await Promise.all([
    startSoloRacingRace({
      userId,
      commandId: `smoke-${runId}-4`,
      tickets: retryTickets,
    }),
    startSoloRacingRace({
      userId,
      commandId: `smoke-${runId}-4`,
      tickets: retryTickets,
    }),
  ]);
  assert.equal(original.race.race.id, retry.race.race.id);
  assert.deepEqual(
    [original.replayed, retry.replayed].sort(),
    [false, true],
  );
  const retryWins = original.race.bets.filter(
    (bet) => bet.status === "WON",
  ).length;
  assert.equal(await ledgerCount(userId), ledgersBeforeRetry + 1 + retryWins);

  const [racingActionRow] = await db
    .select({ id: racingActions.id })
    .from(racingActions)
    .where(
      and(
        eq(racingActions.raceId, first.race.race.id),
        eq(racingActions.actionType, "RACE_START"),
      ),
    );
  assert.ok(racingActionRow, "race start is recorded");

  console.log(
    JSON.stringify(
      {
        ok: true,
        firstRace: {
          raceNo: first.race.race.raceNo,
          resultOrder: first.race.entries
            .slice()
            .sort((left, right) => (left.finalRank ?? 0) - (right.finalRank ?? 0))
            .map((entry) => entry.number),
          lastFinishMs: Math.max(
            ...first.race.entries.map((entry) => entry.finishedAtMs ?? 0),
          ),
          bets: first.race.bets.map((bet) => ({
            betType: bet.betType,
            status: bet.status,
            payout: bet.payoutAmount.toString(),
          })),
          walletBalance: first.walletBalance.toString(),
        },
      },
      null,
      2,
    ),
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await cleanup().catch((error) => {
      console.error("Cleanup failed", error);
      process.exitCode = 1;
    });
    await pool.end();
  });
