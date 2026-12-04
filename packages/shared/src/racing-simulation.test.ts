import assert from "node:assert/strict";
import { test } from "node:test";

import {
  buildRacingSimulationFinal,
  buildRacingSimulationTick,
  buildRacingSimulationTimeline,
  sampleRacingSimulationTimeline,
} from "./racing-simulation.js";

const race = {
  seed: "4f9c2a7d1e6b8035c4a9f2e7d1b6c8a35e9f0d2c7b4a1e8f6d3c0b9a7e5f1d2c",
  distanceM: 1200,
  runDurationMs: 50_000,
  tickIntervalMs: 100,
  entries: [1, 2, 3, 4, 5, 6].map((number) => ({
    raceEntryId: `entry-${number}`,
    number,
  })),
};

test("timeline frames match the per-tick simulation", () => {
  const timeline = buildRacingSimulationTimeline(race);
  const lastIndex = timeline.frames.length - 1;

  for (const index of [0, 1, 37, 150, 299, lastIndex - 1, lastIndex]) {
    assert.deepEqual(
      timeline.frames[index],
      buildRacingSimulationTick({ ...race, elapsedMs: index * 100 }),
      `frame ${index}`,
    );
  }
});

test("timeline ends when the last horse finishes, on the server result", () => {
  const timeline = buildRacingSimulationTimeline(race);
  const final = buildRacingSimulationFinal(race);
  const lastFrame = timeline.frames[timeline.frames.length - 1];
  const previousFrame = timeline.frames[timeline.frames.length - 2];

  assert.deepEqual(timeline.final, final);
  assert.ok(
    lastFrame?.positions.every((position) => position.finishedAtMs !== null),
  );
  assert.ok(
    previousFrame?.positions.some((position) => position.finishedAtMs === null),
  );
  assert.equal(
    Math.ceil(Math.max(...final.map((entry) => entry.finishedAtMs)) / 100),
    timeline.frames.length - 1,
  );
});

test("sampling moves forward and finishes horses at their exact time", () => {
  const timeline = buildRacingSimulationTimeline(race);
  const finishedAtByEntryId = new Map(
    timeline.final.map((entry) => [entry.raceEntryId, entry.finishedAtMs]),
  );
  const lastFinishMs = Math.max(...finishedAtByEntryId.values());
  const previousProgress = new Map<string, number>();

  for (let elapsedMs = 0; elapsedMs <= lastFinishMs + 200; elapsedMs += 37) {
    const tick = sampleRacingSimulationTimeline(timeline, elapsedMs);

    assert.deepEqual(
      tick.positions.map((position) => position.rank),
      [1, 2, 3, 4, 5, 6],
    );

    for (const position of tick.positions) {
      const finishedAtMs = finishedAtByEntryId.get(position.raceEntryId) ?? 0;

      assert.ok(
        position.progress >= (previousProgress.get(position.raceEntryId) ?? 0),
        `${position.raceEntryId} never runs backwards`,
      );
      assert.equal(
        position.progress === 1,
        Math.min(elapsedMs, lastFinishMs) >= finishedAtMs,
        `${position.raceEntryId} at ${elapsedMs}ms`,
      );
      previousProgress.set(position.raceEntryId, position.progress);
    }
  }

  const end = sampleRacingSimulationTimeline(timeline, lastFinishMs);

  assert.deepEqual(
    end.positions.map((position) => position.raceEntryId),
    timeline.final.map((entry) => entry.raceEntryId),
  );
});

test("sampling on a frame boundary returns that frame's field", () => {
  const timeline = buildRacingSimulationTimeline(race);
  const frame = timeline.frames[200];
  const sampled = sampleRacingSimulationTimeline(timeline, 20_000);

  assert.ok(frame);
  assert.deepEqual(
    sampled.positions.map(({ raceEntryId, progress, rank }) => ({
      raceEntryId,
      progress,
      rank,
    })),
    frame.positions.map(({ raceEntryId, progress, rank }) => ({
      raceEntryId,
      progress,
      rank,
    })),
  );
});
