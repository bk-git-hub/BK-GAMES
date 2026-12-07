"use client";

import { useEffect, useRef } from "react";
import {
  bmxPlaybackRules,
  getBmxCadenceLength,
  getBmxPlaybackRate,
  getBmxPlaybackTime,
  isBmxPhotoFinish,
  type BmxPlaybackPlan,
  type BmxRace,
} from "@bk-games/shared/src/bmx-local";

import { getBmxAudio } from "./bmx-audio";
import { bmxDisplayFontStack, bmxUiFontStack } from "./bmx-fonts";
import { createBmxRenderer, type BmxRenderer, type BmxScene } from "./bmx-renderer";
import styles from "./bmx-stage.module.css";

// The race feed: the track canvas and the profile strip under it. It turns
// the clock into a scene every animation frame (the gate call, then the race
// on its playback plan) and hands it to the canvas renderer.

export type BmxRun = {
  // Run with its frames.
  race: BmxRace;
  plan: BmxPlaybackPlan;
  raceNo: number;
  // The rider backed (highlighted during the run), or null.
  pick: number | null;
  bet: BmxScene["bet"];
  // Date.now() epoch ms when the gate call began.
  cadenceStartMs: number;
  // The short gate call (a replay).
  fast: boolean;
  // Straight to the end: the last frame, the result board up, events quiet.
  skipped: boolean;
  // Changes on every new run (a new race or a replay).
  runId: number;
};

export type BmxStageProps = {
  // null shows the riders waiting at the gate.
  run: BmxRun | null;
  // Gates shown with no run (from 1, roster order).
  idleLanes: readonly number[];
  // The rider picked on the race card now: highlighted with no run, and once
  // a run's result is in.
  idlePick: number | null;
  sound: boolean;
  // About every 160 ms while a run is on screen, and at once when its phase
  // changes: the race time on screen and the phase.
  onTick?: (t: number, phase: BmxScene["phase"]) => void;
  className?: string;
};

const TICK_MS = 160;

// The scene at `nowMs` (Date.now() epoch ms).
export function getBmxScene(
  run: BmxRun | null,
  idleLanes: readonly number[],
  idlePick: number | null,
  nowMs: number,
): BmxScene {
  if (!run) {
    return {
      phase: "idle",
      race: null,
      lanes: idleLanes,
      raceNo: 0,
      pick: idlePick,
      bet: null,
      cadenceElapsed: 0,
      fast: false,
      t: 0,
      rate: 1,
      photo: false,
      showResult: false,
      runId: -1,
    };
  }

  const { race, plan } = run;
  const base = {
    race,
    lanes: race.lanes,
    raceNo: run.raceNo,
    bet: run.bet,
    fast: run.fast,
    runId: run.runId,
  };

  if (run.skipped) {
    return {
      ...base,
      phase: "result",
      pick: idlePick,
      cadenceElapsed: 0,
      t: plan.end,
      rate: 1,
      photo: false,
      showResult: true,
    };
  }

  const goMs = run.cadenceStartMs + getBmxCadenceLength(race.gateDelay, run.fast) * 1000;

  if (nowMs < goMs) {
    return {
      ...base,
      phase: "cadence",
      pick: run.pick,
      cadenceElapsed: Math.max(0, (nowMs - run.cadenceStartMs) / 1000),
      t: 0,
      rate: 1,
      photo: false,
      showResult: false,
    };
  }

  const wall = (nowMs - goMs) / 1000;
  const t = getBmxPlaybackTime(plan, wall);
  const phase = t >= race.endT ? "result" : "race";

  return {
    ...base,
    phase,
    pick: phase === "race" ? run.pick : idlePick,
    cadenceElapsed: 0,
    t,
    rate: getBmxPlaybackRate(plan, wall),
    photo: isBmxPhotoFinish(plan, wall),
    showResult: t >= race.endT + bmxPlaybackRules.resultBoard,
  };
}

export function BmxStage(props: BmxStageProps) {
  const viewRef = useRef<HTMLCanvasElement>(null);
  const profileRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<BmxRenderer | null>(null);
  const latest = useRef(props);

  useEffect(() => {
    latest.current = props;
  });

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;

    const renderer = createBmxRenderer(view, profileRef.current, {
      displayFont: bmxDisplayFontStack,
      uiFont: bmxUiFontStack,
      sound: latest.current.sound ? getBmxAudio() : null,
    });
    rendererRef.current = renderer;
    let frame = 0;
    let lastTick = -Infinity;
    let lastPhase: BmxScene["phase"] | null = null;
    let lastRunId: number | null = null;

    const loop = () => {
      frame = requestAnimationFrame(loop);
      const { run, idleLanes, idlePick, onTick } = latest.current;
      const now = performance.now();
      const scene = getBmxScene(run, idleLanes, idlePick, Date.now());
      renderer.render(scene, now);
      if (!run || !onTick) return;
      if (now - lastTick >= TICK_MS || scene.phase !== lastPhase || run.runId !== lastRunId) {
        lastTick = now;
        lastPhase = scene.phase;
        lastRunId = run.runId;
        onTick(scene.t, scene.phase);
      }
    };

    frame = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(frame);
      renderer.destroy();
      rendererRef.current = null;
    };
  }, []);

  const { sound, className } = props;

  useEffect(() => {
    const audio = getBmxAudio();
    audio.setEnabled(sound);
    rendererRef.current?.setSound(sound ? audio : null);
  }, [sound]);

  // The crowd plays only while the race is on screen. The sound is one shared
  // instance, so without this it would play on in a hidden tab or on the next
  // page after a client-side navigation.
  useEffect(() => {
    const audio = getBmxAudio();
    const onVisibilityChange = () => {
      audio.setEnabled(
        latest.current.sound && document.visibilityState === "visible",
      );
    };

    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      audio.setEnabled(false);
    };
  }, []);

  return (
    <section
      aria-label="레이스 중계 화면"
      className={className ? `${styles.stage} ${className}` : styles.stage}
    >
      <div className={styles.view}>
        <canvas aria-label="BMX 트랙과 라이더" ref={viewRef} role="img" />
      </div>
      <canvas
        aria-label="트랙 높낮이와 라이더 위치"
        className={styles.profile}
        ref={profileRef}
        role="img"
      />
    </section>
  );
}
