// BK BMX sound, made on the device with Web Audio (no sound files): a crowd
// bed that swells on crashes, holeshots and the finish, the start lights'
// beeps, and the thud of a crash. One shared instance, which outlives the
// page on a client-side navigation: switch it off when the race leaves the
// screen, since off also suspends the audio. Browsers only start audio from a
// tap or click, so call unlock() from one (the sound toggle, the start
// button); until then, and while sound is off, every call is silent. Safe to
// import on the server and where Web Audio is missing.

export type BmxSound = {
  // Starts or resumes audio; call it from a tap or click.
  unlock(): void;
  // Off silences the crowd and suspends the audio until it is back on.
  setEnabled(on: boolean): void;
  isEnabled(): boolean;
  // Swell the crowd to `level`, then after `hold` seconds settle back to
  // `rest` (0.02 by default; 0.05 suits a race in progress).
  crowd(level: number, hold?: number, rest?: number): void;
  tone(freq: number, seconds: number, volume: number): void;
  thud(volume: number): void;
};

type WindowWithWebkitAudio = Window & { webkitAudioContext?: typeof AudioContext };

function createBmxAudio(): BmxSound {
  let c: AudioContext | null = null;
  let master: GainNode | null = null;
  let crowdGain: GainNode | null = null;
  let enabled = false;

  function init() {
    if (typeof window === "undefined") return;
    try {
      if (!c) {
        const AC = window.AudioContext ?? (window as WindowWithWebkitAudio).webkitAudioContext;
        if (!AC) return;
        const ac = new AC();
        c = ac;
        master = ac.createGain();
        master.gain.value = 0.55;
        master.connect(ac.destination);
        // two seconds of soft brown noise, looped and band-passed into a crowd
        const len = ac.sampleRate * 2;
        const buf = ac.createBuffer(1, len, ac.sampleRate);
        const d = buf.getChannelData(0);
        let b = 0;
        for (let i = 0; i < len; i += 1) {
          b = 0.96 * b + 0.04 * (Math.random() * 2 - 1);
          d[i] = b * 4;
        }
        const src = ac.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        const bp = ac.createBiquadFilter();
        bp.type = "bandpass";
        bp.frequency.value = 850;
        bp.Q.value = 0.6;
        crowdGain = ac.createGain();
        crowdGain.gain.value = 0;
        src.connect(bp);
        bp.connect(crowdGain);
        crowdGain.connect(master);
        src.start();
      }
      // Resume even while the state still reads "running": switching sound
      // off suspends the audio, and that suspend may not have landed yet.
      c.resume().catch(() => undefined);
    } catch {
      c = null;
      master = null;
      crowdGain = null;
    }
  }

  function ready(): { ac: AudioContext; out: GainNode } | null {
    if (!enabled || !c || !master) return null;
    return { ac: c, out: master };
  }

  function crowd(level: number, hold?: number, rest = 0.02) {
    const on = ready();
    if (!on || !crowdGain) return;
    const t = on.ac.currentTime;
    const g = crowdGain.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(level, t + 0.15);
    if (hold) g.linearRampToValueAtTime(rest, t + hold);
  }

  return {
    unlock() {
      init();
    },
    setEnabled(on: boolean) {
      enabled = on;
      if (on) {
        init();
        crowd(0.02);
      } else if (c && crowdGain) {
        crowdGain.gain.cancelScheduledValues(c.currentTime);
        crowdGain.gain.setValueAtTime(0, c.currentTime);
        c.suspend().catch(() => undefined);
      }
    },
    isEnabled() {
      return enabled;
    },
    crowd,
    tone(freq: number, seconds: number, volume: number) {
      const on = ready();
      if (!on) return;
      const { ac, out } = on;
      const t = ac.currentTime;
      const o = ac.createOscillator();
      const g = ac.createGain();
      o.type = "square";
      o.frequency.value = freq;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(volume, t + 0.01);
      g.gain.setValueAtTime(volume, t + seconds - 0.03);
      g.gain.linearRampToValueAtTime(0, t + seconds);
      o.connect(g);
      g.connect(out);
      o.start(t);
      o.stop(t + seconds + 0.02);
    },
    thud(volume: number) {
      const on = ready();
      if (!on) return;
      const { ac, out } = on;
      const t = ac.currentTime;
      const o = ac.createOscillator();
      const g = ac.createGain();
      o.type = "triangle";
      o.frequency.setValueAtTime(140, t);
      o.frequency.exponentialRampToValueAtTime(45, t + 0.25);
      g.gain.setValueAtTime(volume, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
      o.connect(g);
      g.connect(out);
      o.start(t);
      o.stop(t + 0.32);
    },
  };
}

let shared: BmxSound | null = null;

export function getBmxAudio(): BmxSound {
  shared ??= createBmxAudio();
  return shared;
}
