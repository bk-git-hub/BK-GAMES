import { SLALOM_FINISH_Y } from "@bk-games/shared/src/slalom-local";

// BK Slalom sound, made on the device with Web Audio (no sound files): the
// start signal's beeps, the hiss of the boards on the snow (louder and
// brighter with speed and through each turn, swelling as they drive out of
// it, with a scrape through the scrub and on a skid), the wind past the
// camera at speed, a crowd that fills in toward the finish and cheers, and
// the finish horn.
//
// One shared instance, which outlives the page on a client-side navigation:
// attachSlalomAudio switches it off while the page is hidden and when the
// race leaves the screen, since off also suspends the audio. Browsers only
// start audio from a tap or click, so call unlock() from one (the sound
// toggle, the start button); until then, and while sound is off (the
// default), every call is silent. Safe to import on the server and where Web
// Audio is missing.

export type SlalomSound = {
  // Starts or resumes audio; call it from a tap or click.
  unlock(): void;
  // Off silences everything and suspends the audio until it is back on.
  setEnabled(on: boolean): void;
  isEnabled(): boolean;
  // One beep of the start signal: short and low for each amber light, long
  // and high (`high`) as the gates open.
  beep(high?: boolean): void;
  // The boards on the snow. Call it every frame while the riders move, with
  // the faster rider's speed (m/s), the harder carve (lean, 0..1), the
  // bigger slip (skid, 0..1; the scrub through a gate scrapes), and the
  // harder drive out of a turn (0..1); carve(0, 0) or idle() quiets it.
  carve(speed: number, edge: number, skid?: number, drive?: number): void;
  // The air rushing past the camera, louder and brighter with `speed` (m/s
  // along the riders' path). Call it every frame while the riders move;
  // wind(0) or idle() quiets it.
  wind(speed: number): void;
  // The crowd's steady level, 0..1; getSlalomCrowdLevel gives one for the
  // leader's distance down the course.
  setCrowd(level: number): void;
  // The crowd swells to `level` (0..1), then settles back to its steady
  // level by `seconds` (2.5) from now.
  cheer(level: number, seconds?: number): void;
  // The finish horn.
  horn(): void;
  // Between races: the boards fall silent and the crowd drops to a murmur.
  idle(): void;
};

type WindowWithWebkitAudio = Window & { webkitAudioContext?: typeof AudioContext };

// Gain at full level: the crowd, the carve's hiss, a skid's scrape, and the
// wind.
const CROWD_GAIN = 0.26;
const CARVE_GAIN = 0.36;
const SCRAPE_GAIN = 0.12;
const WIND_GAIN = 0.2;
// How much louder the hiss gets on the hardest drive out of a turn.
const DRIVE_SWELL = 0.45;
// A skid this big (the scrub through a gate) scrapes fully, a fall's too.
const SCRAPE_FROM = 0.03;
const SCRAPE_FULL = 0.25;
// The wind's low-pass corner (Hz) at a standstill and at SPEED_TOP: a low
// rumble that opens up into a rush.
const WIND_LOW = 260;
const WIND_HIGH = 1900;
// The crowd's murmur between races and up the hill, 0..1.
const CROWD_MURMUR = 0.1;
// Speed (m/s, the engine's) at which the boards sound loudest: about the
// fastest a rider goes, driving out of a turn on the bottom steep (about 70
// km/h on the readout's scale), so the sound still rises and falls with
// every turn's scrub and drive.
const SPEED_TOP = 26;

function clamp01(v: number) {
  if (!Number.isFinite(v)) return 0;
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smooth01(e0: number, e1: number, v: number) {
  const u = clamp01((v - e0) / (e1 - e0));
  return u * u * (3 - 2 * u);
}

// The crowd's steady level for the leading rider's distance down the course
// (m): a murmur up the hill, filling in over the last 80 m to the finish.
export function getSlalomCrowdLevel(leaderY: number): number {
  const u = clamp01((leaderY - (SLALOM_FINISH_Y - 80)) / 80);
  return CROWD_MURMUR + 0.5 * u * u * (3 - 2 * u);
}

// `seconds` of noise, looped by the caller: white, or soft brown for the
// crowd.
function makeNoise(ac: AudioContext, seconds: number, brown: boolean): AudioBuffer {
  const len = Math.floor(ac.sampleRate * seconds);
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const d = buf.getChannelData(0);
  let b = 0;
  for (let i = 0; i < len; i += 1) {
    const w = Math.random() * 2 - 1;
    if (brown) {
      b = 0.96 * b + 0.04 * w;
      d[i] = b * 4;
    } else {
      d[i] = w * 0.5;
    }
  }
  return buf;
}

function createSlalomAudio(): SlalomSound {
  let c: AudioContext | null = null;
  let master: GainNode | null = null;
  let crowdGain: GainNode | null = null;
  let carveGain: GainNode | null = null;
  let carveFilter: BiquadFilterNode | null = null;
  let scrapeGain: GainNode | null = null;
  let windGain: GainNode | null = null;
  let windFilter: BiquadFilterNode | null = null;
  let enabled = false;
  // The crowd's steady level (0..1), and the audio time a cheer ends.
  let crowdRest = CROWD_MURMUR;
  let cheerUntil = 0;
  // What the board noise and the crowd were last set to, so a frame that
  // changes next to nothing schedules nothing.
  const last = { at: -1, gain: 0, freq: 0, scrape: 0, crowdAt: -1, crowd: -1 };
  const lastWind = { at: -1, gain: 0, freq: 0 };

  function init() {
    if (typeof window === "undefined") return;
    try {
      if (!c) {
        const AC = window.AudioContext ?? (window as WindowWithWebkitAudio).webkitAudioContext;
        if (!AC) return;
        const ac = new AC();
        c = ac;
        const out = ac.createGain();
        out.gain.value = 0.55;
        out.connect(ac.destination);
        master = out;
        // the crowd: two seconds of soft brown noise, looped and band-passed
        const crowdSrc = ac.createBufferSource();
        crowdSrc.buffer = makeNoise(ac, 2, true);
        crowdSrc.loop = true;
        const bp = ac.createBiquadFilter();
        bp.type = "bandpass";
        bp.frequency.value = 850;
        bp.Q.value = 0.6;
        const cg = ac.createGain();
        cg.gain.value = 0;
        crowdSrc.connect(bp);
        bp.connect(cg);
        cg.connect(out);
        crowdSrc.start();
        crowdGain = cg;
        // the boards: white noise, band-passed into the carve's hiss and
        // high-passed into a skid's scrape
        const snowSrc = ac.createBufferSource();
        snowSrc.buffer = makeNoise(ac, 2, false);
        snowSrc.loop = true;
        const cf = ac.createBiquadFilter();
        cf.type = "bandpass";
        cf.frequency.value = 900;
        cf.Q.value = 0.9;
        const kg = ac.createGain();
        kg.gain.value = 0;
        snowSrc.connect(cf);
        cf.connect(kg);
        kg.connect(out);
        const hp = ac.createBiquadFilter();
        hp.type = "highpass";
        hp.frequency.value = 2400;
        hp.Q.value = 0.7;
        const sg = ac.createGain();
        sg.gain.value = 0;
        snowSrc.connect(hp);
        hp.connect(sg);
        sg.connect(out);
        snowSrc.start();
        carveFilter = cf;
        carveGain = kg;
        scrapeGain = sg;
        // the wind: its own white noise (a different length, so it never
        // loops in step with the boards), low-passed
        const windSrc = ac.createBufferSource();
        windSrc.buffer = makeNoise(ac, 3, false);
        windSrc.loop = true;
        const lp = ac.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.value = WIND_LOW;
        lp.Q.value = 0.9;
        const wg = ac.createGain();
        wg.gain.value = 0;
        windSrc.connect(lp);
        lp.connect(wg);
        wg.connect(out);
        windSrc.start();
        windFilter = lp;
        windGain = wg;
      }
      // Resume even while the state still reads "running": switching sound
      // off suspends the audio, and that suspend may not have landed yet.
      c.resume().catch(() => undefined);
    } catch {
      c = null;
      master = null;
      crowdGain = null;
      carveGain = null;
      carveFilter = null;
      scrapeGain = null;
      windGain = null;
      windFilter = null;
    }
  }

  function ready(): { ac: AudioContext; out: GainNode } | null {
    if (!enabled || !c || !master) return null;
    return { ac: c, out: master };
  }

  // Moves a level from where it is now to `value`, in a straight line over
  // `seconds`.
  function rampTo(p: AudioParam, value: number, t: number, seconds: number) {
    p.cancelScheduledValues(t);
    p.setValueAtTime(p.value, t);
    p.linearRampToValueAtTime(value, t + seconds);
  }

  function crowdTo(level: number, seconds: number) {
    const on = ready();
    if (!on || !crowdGain) return;
    const t = on.ac.currentTime;
    rampTo(crowdGain.gain, level * CROWD_GAIN, t, seconds);
    last.crowdAt = t;
    last.crowd = level;
  }

  function quietBoards(seconds: number) {
    if (!c || !carveGain || !scrapeGain) return;
    const t = c.currentTime;
    rampTo(carveGain.gain, 0, t, seconds);
    rampTo(scrapeGain.gain, 0, t, seconds);
    if (windGain) rampTo(windGain.gain, 0, t, seconds);
    last.at = -1;
    last.gain = 0;
    last.scrape = 0;
    lastWind.at = -1;
    lastWind.gain = 0;
  }

  function tone(freq: number, seconds: number, volume: number) {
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
  }

  return {
    unlock() {
      init();
    },
    setEnabled(on: boolean) {
      enabled = on;
      if (on) {
        init();
        cheerUntil = 0;
        crowdTo(crowdRest, 0.3);
        return;
      }
      if (!c) return;
      const t = c.currentTime;
      for (const g of [crowdGain, carveGain, scrapeGain, windGain]) {
        if (!g) continue;
        g.gain.cancelScheduledValues(t);
        g.gain.setValueAtTime(0, t);
      }
      cheerUntil = 0;
      last.at = -1;
      last.gain = 0;
      last.scrape = 0;
      last.crowdAt = -1;
      last.crowd = -1;
      lastWind.at = -1;
      lastWind.gain = 0;
      try {
        c.suspend().catch(() => undefined);
      } catch {
        // an old Web Audio without suspend: the levels are already at zero
      }
    },
    isEnabled() {
      return enabled;
    },
    beep(high = false) {
      if (high) tone(1180, 0.7, 0.12);
      else tone(880, 0.11, 0.12);
    },
    carve(speed: number, edge: number, skid = 0, drive = 0) {
      const on = ready();
      if (!on || !carveGain || !carveFilter || !scrapeGain) return;
      const s = clamp01(speed / SPEED_TOP);
      const e = clamp01(edge);
      const k = smooth01(SCRAPE_FROM, SCRAPE_FULL, skid);
      const d = clamp01(drive);
      // the hiss swells and brightens as the board drives out of a turn;
      // through the scrub it gives way to the scrape
      const gain = CARVE_GAIN * Math.pow(s, 1.4) * (0.3 + 0.7 * e) * (1 + DRIVE_SWELL * d) * (1 - 0.35 * k);
      const freq = 520 + 1500 * s + 800 * e + 500 * d;
      const scrape = SCRAPE_GAIN * k * Math.min(1, s * 1.6);
      const t = on.ac.currentTime;
      if (gain === last.gain && freq === last.freq && scrape === last.scrape) return;
      const small =
        Math.abs(gain - last.gain) < 0.004 && Math.abs(freq - last.freq) < 40 && Math.abs(scrape - last.scrape) < 0.004;
      if (small && t - last.at < 0.04) return;
      last.at = t;
      last.gain = gain;
      last.freq = freq;
      last.scrape = scrape;
      carveGain.gain.setTargetAtTime(gain, t, 0.05);
      carveFilter.frequency.setTargetAtTime(freq, t, 0.05);
      scrapeGain.gain.setTargetAtTime(scrape, t, 0.04);
    },
    wind(speed: number) {
      const on = ready();
      if (!on || !windGain || !windFilter) return;
      const s = clamp01(speed / SPEED_TOP);
      const gain = WIND_GAIN * Math.pow(s, 1.8);
      const freq = WIND_LOW + (WIND_HIGH - WIND_LOW) * s * s;
      const t = on.ac.currentTime;
      if (gain === lastWind.gain && freq === lastWind.freq) return;
      const small = Math.abs(gain - lastWind.gain) < 0.004 && Math.abs(freq - lastWind.freq) < 40;
      if (small && t - lastWind.at < 0.06) return;
      lastWind.at = t;
      lastWind.gain = gain;
      lastWind.freq = freq;
      // slower than the boards: the air does not stop dead in a turn, and
      // falls away over about 0.4 s once the replay stops
      windGain.gain.setTargetAtTime(gain, t, 0.12);
      windFilter.frequency.setTargetAtTime(freq, t, 0.12);
    },
    setCrowd(level: number) {
      crowdRest = clamp01(level);
      const on = ready();
      if (!on || !crowdGain) return;
      const t = on.ac.currentTime;
      // a cheer settles back by itself; the next call after it picks up
      if (t < cheerUntil) return;
      if (Math.abs(crowdRest - last.crowd) < 0.01 && t - last.crowdAt < 0.25) return;
      crowdGain.gain.setTargetAtTime(crowdRest * CROWD_GAIN, t, 0.4);
      last.crowdAt = t;
      last.crowd = crowdRest;
    },
    cheer(level: number, seconds = 2.5) {
      const on = ready();
      if (!on || !crowdGain) return;
      const t = on.ac.currentTime;
      const g = crowdGain.gain;
      const hold = Math.max(0.4, seconds);
      rampTo(g, Math.max(clamp01(level), crowdRest) * CROWD_GAIN, t, 0.15);
      g.linearRampToValueAtTime(crowdRest * CROWD_GAIN, t + hold);
      cheerUntil = t + hold;
      last.crowdAt = t + hold;
      last.crowd = crowdRest;
    },
    horn() {
      const on = ready();
      if (!on) return;
      const { ac, out } = on;
      const t = ac.currentTime;
      const seconds = 1.1;
      // two sawtooths a minor third apart, scooping up into pitch
      const lp = ac.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 2200;
      lp.Q.value = 0.8;
      const g = ac.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.08, t + 0.03);
      g.gain.setValueAtTime(0.08, t + seconds - 0.25);
      g.gain.linearRampToValueAtTime(0, t + seconds);
      lp.connect(g);
      g.connect(out);
      for (const f of [311, 370]) {
        const o = ac.createOscillator();
        o.type = "sawtooth";
        o.frequency.setValueAtTime(f * 0.94, t);
        o.frequency.exponentialRampToValueAtTime(f, t + 0.08);
        o.connect(lp);
        o.start(t);
        o.stop(t + seconds + 0.02);
      }
    },
    idle() {
      crowdRest = CROWD_MURMUR;
      cheerUntil = 0;
      quietBoards(0.4);
      crowdTo(CROWD_MURMUR, 0.8);
    },
  };
}

let shared: SlalomSound | null = null;

export function getSlalomAudio(): SlalomSound {
  shared ??= createSlalomAudio();
  return shared;
}

// Keeps the sound to while the race is on screen: it follows isWanted() (the
// player's sound toggle) while the page is visible, goes off while the page
// is hidden (another tab, the app in the background, the back-forward
// cache), and goes off for good when the returned cleanup runs (the race
// unmounting). The sound is one shared instance, so without this it would
// play on in a hidden tab or on the next page after a client-side
// navigation. It applies isWanted() at once; when the toggle flips, call
// getSlalomAudio().setEnabled() (and unlock(), from the tap) yourself.
export function attachSlalomAudio(isWanted: () => boolean): () => void {
  const audio = getSlalomAudio();
  if (typeof window === "undefined" || typeof document === "undefined") {
    return () => audio.setEnabled(false);
  }
  const sync = () => audio.setEnabled(isWanted() && document.visibilityState === "visible");
  const off = () => audio.setEnabled(false);
  document.addEventListener("visibilitychange", sync);
  window.addEventListener("pagehide", off);
  window.addEventListener("pageshow", sync);
  sync();
  return () => {
    document.removeEventListener("visibilitychange", sync);
    window.removeEventListener("pagehide", off);
    window.removeEventListener("pageshow", sync);
    audio.setEnabled(false);
  };
}
