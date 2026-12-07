// The quick countdown's start beeps, like a motor race's start signal: a short
// low beep at three, two and one, then a long high beep as the gates open.
// Web Audio makes them, so there is nothing to download or cache.

type StartBeep = {
  // From the gates opening.
  atMs: number;
  durationMs: number;
  frequency: number;
  gain: number;
};

const startBeeps: StartBeep[] = [
  { atMs: -3_000, durationMs: 200, frequency: 523.25, gain: 0.08 },
  { atMs: -2_000, durationMs: 200, frequency: 523.25, gain: 0.08 },
  { atMs: -1_000, durationMs: 200, frequency: 523.25, gain: 0.08 },
  { atMs: 0, durationMs: 700, frequency: 1_046.5, gain: 0.1 },
];
// A beep this late still plays at once; an older one is skipped.
const lateBeepToleranceMs = 250;
const attackSeconds = 0.006;
const releaseSeconds = 0.04;

let audioContext: AudioContext | null = null;

// Browsers start audio only from a user gesture: call this from the start
// button's click, before the countdown begins.
export function primeStartBeeps() {
  audioContext ??= createAudioContext();

  if (audioContext?.state === "suspended") {
    void audioContext.resume().catch(() => undefined);
  }
}

// Schedules the beeps still ahead for gates opening at `startMs`, a
// Date.now() time. Returns a function that silences them.
export function scheduleStartBeeps(startMs: number) {
  const context = audioContext;

  if (!context) {
    return () => undefined;
  }

  const oscillators: OscillatorNode[] = [];
  let isCancelled = false;

  const schedule = () => {
    if (isCancelled) {
      return;
    }

    const nowMs = Date.now();
    const nowSeconds = context.currentTime;

    for (const beep of startBeeps) {
      const delayMs = startMs + beep.atMs - nowMs;

      if (delayMs < -lateBeepToleranceMs) {
        continue;
      }

      const beginSeconds = nowSeconds + Math.max(0, delayMs) / 1_000;
      const endSeconds = beginSeconds + beep.durationMs / 1_000;
      const oscillator = context.createOscillator();
      const envelope = context.createGain();

      oscillator.type = "square";
      oscillator.frequency.value = beep.frequency;
      envelope.gain.setValueAtTime(0, beginSeconds);
      envelope.gain.linearRampToValueAtTime(
        beep.gain,
        beginSeconds + attackSeconds,
      );
      envelope.gain.setValueAtTime(beep.gain, endSeconds - releaseSeconds);
      envelope.gain.linearRampToValueAtTime(0, endSeconds);
      oscillator.connect(envelope);
      envelope.connect(context.destination);
      oscillator.onended = () => {
        oscillator.disconnect();
        envelope.disconnect();
      };
      oscillator.start(beginSeconds);
      oscillator.stop(endSeconds);
      oscillators.push(oscillator);
    }
  };

  if (context.state === "running") {
    schedule();
  } else {
    void context.resume().then(schedule, () => undefined);
  }

  return () => {
    isCancelled = true;

    for (const oscillator of oscillators) {
      try {
        oscillator.stop();
      } catch {
        // Older Safari refuses a second stop; the beep is over anyway.
      }
    }
  };
}

function createAudioContext() {
  const AudioContextClass =
    window.AudioContext ??
    (window as Window & { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;

  if (!AudioContextClass) {
    return null;
  }

  try {
    return new AudioContextClass();
  } catch {
    return null;
  }
}
