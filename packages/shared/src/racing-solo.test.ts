import assert from "node:assert/strict";
import { test } from "node:test";

import {
  getRacingSoloRacePhase,
  getRacingSoloRaceTimeline,
} from "./racing-solo.js";

const simulation = {
  prestartMs: 5_000,
  runDurationMs: 50_000,
  tickIntervalMs: 100,
  roundEndDelayMs: 10_000,
};

test("race timeline walks countdown, running, result, then done", () => {
  const timeline = getRacingSoloRaceTimeline({
    bettingClosesAt: "2026-12-04T10:00:00.000Z",
    startedAt: "2026-12-04T10:00:05.000Z",
    finishedAt: "2026-12-04T10:00:47.250Z",
    simulation,
  });
  const pressedAt = Date.parse("2026-12-04T10:00:00.000Z");

  assert.deepEqual(timeline, {
    countdownStartMs: pressedAt,
    startMs: pressedAt + 5_000,
    finishMs: pressedAt + 47_250,
    roundEndMs: pressedAt + 57_250,
  });
  assert.ok(timeline);
  assert.equal(getRacingSoloRacePhase(timeline, pressedAt), "COUNTDOWN");
  assert.equal(getRacingSoloRacePhase(timeline, pressedAt + 5_000), "RUNNING");
  assert.equal(getRacingSoloRacePhase(timeline, pressedAt + 47_250), "RESULT");
  assert.equal(getRacingSoloRacePhase(timeline, pressedAt + 57_250), "DONE");
});

test("race timeline moves onto another clock", () => {
  const timeline = getRacingSoloRaceTimeline(
    {
      bettingClosesAt: null,
      startedAt: "2026-12-04T10:00:05.000Z",
      finishedAt: "2026-12-04T10:00:45.000Z",
      simulation,
    },
    2_000,
  );

  assert.equal(
    timeline?.countdownStartMs,
    Date.parse("2026-12-04T10:00:00.000Z") - 2_000,
  );
  assert.equal(
    timeline?.roundEndMs,
    Date.parse("2026-12-04T10:00:55.000Z") - 2_000,
  );
});

test("a race without a finish has no timeline", () => {
  assert.equal(
    getRacingSoloRaceTimeline({
      bettingClosesAt: "2026-12-04T10:00:00.000Z",
      startedAt: null,
      finishedAt: null,
      simulation,
    }),
    null,
  );
});
