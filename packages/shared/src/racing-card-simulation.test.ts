import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";

import { buildRacingCard, type RacingCard } from "./racing-card.js";
import {
  buildRacingCardRaceTimeline,
  drawRacingCardRaceResult,
} from "./racing-card-simulation.js";
import {
  sampleRacingSimulationTimeline,
  type RacingSimulationTimeline,
} from "./racing-simulation.js";

const tickIntervalMs = 100;
// The on-device engine's run window; every horse finishes well inside it.
const runDurationMs = 50_000;

function seedFor(label: string) {
  return createHash("sha256").update(label).digest("hex");
}

function runCardRace(card: RacingCard, seed: string) {
  const final = drawRacingCardRaceResult({
    seed,
    distanceM: card.distanceM,
    entries: card.entries.map((entry) => ({
      raceEntryId: `entry-${entry.number}`,
      number: entry.number,
      strength: entry.winProbability,
    })),
  });
  const finishById = new Map(final.map((entry) => [entry.raceEntryId, entry]));
  const timeline = buildRacingCardRaceTimeline({
    seed,
    distanceM: card.distanceM,
    tickIntervalMs,
    entries: card.entries.map((entry) => ({
      raceEntryId: `entry-${entry.number}`,
      number: entry.number,
      style: entry.style,
      finishedAtMs: finishById.get(`entry-${entry.number}`)?.finishedAtMs ?? 0,
    })),
  });

  return { final, timeline };
}

test("a seed always draws the same result, in finishing order", () => {
  const card = buildRacingCard(3);
  const seed = seedFor("same-result");
  const { final } = runCardRace(card, seed);

  assert.deepEqual(runCardRace(card, seed).final, final);
  assert.deepEqual(
    final.map((entry) => entry.finalRank),
    [1, 2, 3, 4, 5, 6],
  );

  for (let index = 1; index < final.length; index += 1) {
    const gap =
      (final[index]?.finishedAtMs ?? 0) - (final[index - 1]?.finishedAtMs ?? 0);

    assert.ok(Number.isInteger(final[index]?.finishedAtMs));
    assert.ok(gap >= 30, `gap ${gap}`);
  }

  assert.notDeepEqual(runCardRace(card, seedFor("another-seed")).final, final);
});

test("horses win as often as their chances say", () => {
  const card = buildRacingCard(11);
  const wins = new Map(card.entries.map((entry) => [entry.number, 0]));
  const races = 6_000;

  for (let index = 0; index < races; index += 1) {
    const [winner] = drawRacingCardRaceResult({
      seed: seedFor(`frequency-${index}`),
      distanceM: card.distanceM,
      entries: card.entries.map((entry) => ({
        raceEntryId: `entry-${entry.number}`,
        number: entry.number,
        strength: entry.winProbability,
      })),
    });
    const number = Number(winner?.raceEntryId.slice("entry-".length));

    wins.set(number, (wins.get(number) ?? 0) + 1);
  }

  for (const entry of card.entries) {
    const expected = entry.winProbability;
    const actual = (wins.get(entry.number) ?? 0) / races;
    const standardError = Math.sqrt((expected * (1 - expected)) / races);

    assert.ok(
      Math.abs(actual - expected) < 4 * standardError,
      `#${entry.number}: ${actual} vs ${expected}`,
    );
  }
});

test("the race runs to its result: same finish, no horse running backwards", () => {
  for (let raceNo = 1; raceNo <= 120; raceNo += 1) {
    const card = buildRacingCard(raceNo);
    const { final, timeline } = runCardRace(card, seedFor(`run-${raceNo}`));
    const lastFinishMs = Math.max(...final.map((entry) => entry.finishedAtMs));
    const averageSpeed = new Map(
      final.map((entry) => [
        entry.raceEntryId,
        card.distanceM / entry.finishedAtMs,
      ]),
    );
    const previous = new Map<string, number>();

    assert.deepEqual(timeline.final, final);
    assert.ok(lastFinishMs < runDurationMs);
    assert.equal(
      timeline.frames.length - 1,
      Math.ceil(lastFinishMs / tickIntervalMs),
    );
    assert.ok(
      timeline.frames[timeline.frames.length - 2]?.positions.some(
        (position) => position.finishedAtMs === null,
      ),
    );
    assert.ok(
      timeline.frames[timeline.frames.length - 1]?.positions.every(
        (position) => position.finishedAtMs !== null,
      ),
    );

    for (const [index, frame] of timeline.frames.entries()) {
      assert.equal(frame.elapsedMs, index * tickIntervalMs);
      assert.deepEqual(
        frame.positions.map((position) => position.rank),
        [1, 2, 3, 4, 5, 6],
      );

      for (const position of frame.positions) {
        const before = previous.get(position.raceEntryId) ?? 0;
        const stepM = position.distanceM - before;

        assert.ok(stepM >= 0, `${position.raceEntryId} ran backwards`);

        // Past the start, no horse sprints or stalls beyond reason.
        if (
          frame.elapsedMs > 3_000 &&
          position.finishedAtMs === null &&
          position.progress < 0.999
        ) {
          const ratio =
            stepM /
            tickIntervalMs /
            (averageSpeed.get(position.raceEntryId) ?? 1);

          assert.ok(ratio > 0.75 && ratio < 1.5, `speed ratio ${ratio}`);
        }

        previous.set(position.raceEntryId, position.distanceM);
      }
    }

    const end = sampleRacingSimulationTimeline(timeline, lastFinishMs);

    assert.deepEqual(
      end.positions.map((position) => position.raceEntryId),
      final.map((entry) => entry.raceEntryId),
    );
  }
});

test("the lead changes hands and the back of the field can still win", () => {
  const races = 800;
  let halfwayLeaderWins = 0;
  let stretchLeaderWins = 0;
  let lateLeadChanges = 0;
  let wonFromTheBack = 0;
  let placedFromTheBack = 0;

  for (let index = 0; index < races; index += 1) {
    const card = buildRacingCard(1 + (index % 400));
    const { final, timeline } = runCardRace(card, seedFor(`drama-${index}`));
    const story = readStory(timeline, card.distanceM);
    const rankById = new Map(
      final.map((entry) => [entry.raceEntryId, entry.finalRank]),
    );

    halfwayLeaderWins += rankById.get(story.leaderAtHalf) === 1 ? 1 : 0;
    stretchLeaderWins += rankById.get(story.leaderAt90) === 1 ? 1 : 0;
    lateLeadChanges += story.lateLeadChange ? 1 : 0;
    wonFromTheBack += story.backAt75.some((id) => rankById.get(id) === 1)
      ? 1
      : 0;
    placedFromTheBack += story.backAt75.some(
      (id) => (rankById.get(id) ?? 99) <= 3,
    )
      ? 1
      : 0;
  }

  // The leader at halfway wins about a third of the time, the leader with a
  // tenth to go about two thirds: most races change leaders late.
  assert.ok(halfwayLeaderWins / races < 0.45, `halfway ${halfwayLeaderWins}`);
  assert.ok(stretchLeaderWins / races < 0.78, `stretch ${stretchLeaderWins}`);
  assert.ok(lateLeadChanges / races > 0.5, `late changes ${lateLeadChanges}`);
  // A horse fifth or sixth and clearly behind with a quarter to go wins now
  // and then, and makes the first three far more often.
  assert.ok(wonFromTheBack / races > 0.06, `won from back ${wonFromTheBack}`);
  assert.ok(wonFromTheBack / races < 0.16, `won from back ${wonFromTheBack}`);
  assert.ok(placedFromTheBack / races > 0.3, `placed ${placedFromTheBack}`);
});

test("finish times must be distinct and positive", () => {
  const entries = [
    {
      raceEntryId: "a",
      number: 1,
      style: "FRONT" as const,
      finishedAtMs: 37_000,
    },
    {
      raceEntryId: "b",
      number: 2,
      style: "CLOSER" as const,
      finishedAtMs: 37_000,
    },
  ];

  assert.throws(() =>
    buildRacingCardRaceTimeline({
      seed: "x",
      distanceM: 1_200,
      tickIntervalMs,
      entries,
    }),
  );
  assert.throws(() =>
    drawRacingCardRaceResult({ seed: " ", distanceM: 1_200, entries: [] }),
  );
});

// Who leads at halfway and with a tenth to go, whether the lead changes
// after 60%, and which horses are fifth or sixth and at least 2% of the
// distance behind when the leader reaches 75%.
function readStory(timeline: RacingSimulationTimeline, distanceM: number) {
  let leaderAtHalf = "";
  let leaderAt90 = "";
  let backAt75: string[] | null = null;
  let lateLeadChange = false;
  let previousLeader = "";

  for (const frame of timeline.frames) {
    const leader = frame.positions[0];

    if (!leader || leader.finishedAtMs !== null) {
      break;
    }

    if (
      previousLeader &&
      leader.raceEntryId !== previousLeader &&
      leader.progress >= 0.6
    ) {
      lateLeadChange = true;
    }

    previousLeader = leader.raceEntryId;

    if (!leaderAtHalf && leader.progress >= 0.5) {
      leaderAtHalf = leader.raceEntryId;
    }

    if (!leaderAt90 && leader.progress >= 0.9) {
      leaderAt90 = leader.raceEntryId;
    }

    if (!backAt75 && leader.progress >= 0.75) {
      backAt75 = frame.positions
        .slice(4)
        .filter(
          (position) =>
            leader.distanceM - position.distanceM >= distanceM * 0.02,
        )
        .map((position) => position.raceEntryId);
    }
  }

  return { leaderAtHalf, leaderAt90, backAt75: backAt75 ?? [], lateLeadChange };
}
