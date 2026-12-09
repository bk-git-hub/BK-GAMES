import {
  SLALOM_DT,
  SLALOM_FINISH_Y,
  SLALOM_FRAME_FIELDS,
  getOtherSlalomSide,
  sampleSlalomFrame,
  slalomPlaybackRules,
  slalomSides,
  type SlalomRace,
  type SlalomRiderFrame,
  type SlalomSide,
} from "@bk-games/shared/src/slalom-local";

import {
  drawSlalomCarveTrail,
  drawSlalomRider,
  drawSlalomSlope,
  getSlalomBoardLead,
  getSlalomSideColors,
  makeSlalomView,
  slalomColors,
  updateSlalomView,
  type SlalomRiderOptions,
} from "./slalom-art";
import { formatSlalomTime } from "./slalom-commentary";
import { SLALOM_REAL_SCALE } from "./slalom-motion";
import {
  getSlalomRiderLook,
  type SlalomCanvasSize,
} from "./slalom-renderer";

// BK Slalom's photo-finish review: a race decided at the line by a whisker
// (see hasSlalomPhotoReview) is read frame by frame once the replay stops.
// Two crops side by side, RED left and BLUE right, each a fixed camera on
// that rider's lane at the finish line, show the recorded frames at the same
// race time: about a dozen steps from just before the first board reaches
// the line to just after the second, then the decisive frame, the winner's
// board at the line and the other short of it. The official time is taken
// as the frame's y (the board's centre) reaches the finish line; each crop
// draws the line where the board's leading tip touches it at that instant,
// so the photo and the clock agree.

const FINISH = SLALOM_FINISH_Y;
// The steps run from the first board this far (m) short of the line to the
// second this far past it.
const PRE = 0.45;
const POST = 0.25;
// Evenly spaced steps over that stretch, before the crossings go in; a step
// within CLEAR of the spacing from a crossing gives way to it.
const GRID = 12;
const CLEAR = 0.4;
// Seconds on screen: the first frame's extra time while the panel comes up,
// a step, a step where a board reaches the line, and the decisive frame at
// the end at least. Steps shorten to leave the decisive frame its time.
const INTRO = 0.3;
const STEP_HOLD = 0.2;
const CROSS_HOLD = 0.45;
const DECISIVE_MIN = 0.6;
// What each crop shows, in metres on screen: above the line and below it.
// A rider far short of the line in the decisive frame widens the view.
const ABOVE = 2.5;
const BELOW = 0.9;
const RIDER_ABOVE = 2.25;
// The board's groove behind the rider: this far back (m).
const TRAIL_BACK = 3.6;
// The course view's slope seed, so the snow reads the same.
const SLOPE_SEED = 4;

export type SlalomPhotoFrame = {
  // Race time (s).
  t: number;
  // The time stamped on it: the race time to 1/1000 s, or the official time
  // in a frame where a board reaches the line.
  stamp: number;
  // RED, then BLUE, as sampleSlalomFrame gives them.
  riders: SlalomRiderFrame[];
  // Whose board has reached the line by this frame.
  reached: Record<SlalomSide, boolean>;
  // Whose board touches the line in this frame (both, in a dead heat).
  crossing: SlalomSide[];
  // When it comes up and how long it stays (s into the review).
  at: number;
  hold: number;
};

export type SlalomPhoto = {
  winner: SlalomSide;
  loser: SlalomSide;
  // The same time to 1/1000 s: the photo decides.
  deadHeat: boolean;
  // Official times and the gap, to 1/1000 s.
  times: Record<SlalomSide, number>;
  margin: number;
  // Each rider at the instant their frame's y reaches the line: where each
  // crop is centred, and how the line is placed.
  atLine: Record<SlalomSide, SlalomRiderFrame>;
  // The steps, in race time order.
  frames: SlalomPhotoFrame[];
  // The winner's board at the line, the last thing the review shows, from
  // decisiveAt (s into the review) to its end.
  decisive: SlalomPhotoFrame;
  decisiveAt: number;
  // Metres on screen above and below the line in each crop.
  above: number;
  below: number;
};

export type SlalomPhotoShot = {
  frame: SlalomPhotoFrame;
  // The step's index in photo.frames; -1 for the decisive frame at the end.
  index: number;
  stage: "frames" | "decisive";
};

function clamp(value: number, min: number, max: number) {
  return value < min ? min : value > max ? max : value;
}

function round3(value: number) {
  return Math.round(value * 1000) / 1000;
}

function riderIndex(side: SlalomSide) {
  return side === "RED" ? 0 : 1;
}

// Race time when `side`'s frame first reaches the line, by bisection on the
// recorded frames: near the official time if the line is crossed there,
// else anywhere in the recording, else the official time itself.
function findCrossing(race: SlalomRace, side: SlalomSide, time: number) {
  const index = riderIndex(side);
  const yAt = (t: number) => sampleSlalomFrame(race, t)[index].y;
  const end = race.steps * SLALOM_DT;
  const brackets: [number, number][] = [
    [Math.max(0, time - 0.05), Math.min(end, time + 0.05)],
    [0, end],
  ];

  for (const [from, to] of brackets) {
    if (!(yAt(from) < FINISH && yAt(to) >= FINISH)) continue;

    let lo = from;
    let hi = to;

    for (let step = 0; step < 48; step += 1) {
      const mid = (lo + hi) / 2;

      if (yAt(mid) >= FINISH) hi = mid;
      else lo = mid;
    }

    return hi;
  }

  return time;
}

// The race's photo-finish review, or null for a race not decided at the
// line between two times (or one run without its frames).
export function getSlalomPhoto(race: SlalomRace): SlalomPhoto | null {
  const winner = race.winner;
  const loser = getOtherSlalomSide(winner);
  const wonTime = race.riders[winner].time;
  const lostTime = race.riders[loser].time;

  if (
    !race.frames ||
    race.decidedBy !== "finish" ||
    wonTime === null ||
    lostTime === null
  ) {
    return null;
  }

  const margin = race.margin ?? round3(Math.abs(lostTime - wonTime));
  const deadHeat = margin === 0;
  const lineAt: Record<SlalomSide, number> = { RED: 0, BLUE: 0 };

  lineAt[winner] = findCrossing(race, winner, wonTime);
  lineAt[loser] = findCrossing(race, loser, lostTime);

  // The steps follow the result: the winner's board reaches the line first,
  // or with the other's in a dead heat.
  const first = lineAt[winner];
  const second = deadHeat ? first : Math.max(lineAt[loser], first + 1e-6);
  const cross: Record<SlalomSide, number> = { RED: 0, BLUE: 0 };

  cross[winner] = first;
  cross[loser] = second;

  const atLine: Record<SlalomSide, SlalomRiderFrame> = {
    RED: sampleSlalomFrame(race, lineAt.RED)[0],
    BLUE: sampleSlalomFrame(race, lineAt.BLUE)[1],
  };
  const speed = (side: SlalomSide) => {
    const value = atLine[side].speed;

    return value > 1 ? value : 20;
  };
  const from = first - PRE / speed(winner);
  const to = second + POST / speed(loser);
  const spacing = (to - from) / (GRID - 1);
  const times: number[] = [];

  for (let step = 0; step < GRID; step += 1) {
    const t = from + step * spacing;

    if (
      Math.abs(t - first) < CLEAR * spacing ||
      Math.abs(t - second) < CLEAR * spacing
    ) {
      continue;
    }

    times.push(t);
  }

  times.push(first);
  if (second !== first) times.push(second);
  times.sort((a, b) => a - b);

  const officialTimes: Record<SlalomSide, number> = { RED: 0, BLUE: 0 };

  officialTimes[winner] = wonTime;
  officialTimes[loser] = lostTime;

  const frames: SlalomPhotoFrame[] = times.map((t) => {
    const crossing = slalomSides.filter((side) => cross[side] === t);

    return {
      t,
      stamp: crossing.length > 0 ? officialTimes[crossing[0]] : round3(t),
      riders: sampleSlalomFrame(race, t),
      reached: { RED: t >= cross.RED, BLUE: t >= cross.BLUE },
      crossing,
      at: 0,
      hold: 0,
    };
  });

  // On screen: each step in turn, then the decisive frame to the end.
  const holds = frames.map((frame) =>
    frame.crossing.length > 0 ? CROSS_HOLD : STEP_HOLD,
  );
  const total = holds.reduce((sum, hold) => sum + hold, 0);
  const room = slalomPlaybackRules.review - INTRO - DECISIVE_MIN;
  const fit = total > room ? room / total : 1;
  let at = 0;

  frames.forEach((frame, index) => {
    frame.at = at;
    frame.hold = holds[index] * fit + (index === 0 ? INTRO : 0);
    at += frame.hold;
  });

  const decisive = frames.find((frame) => frame.t === first) ?? frames[0];
  const short = Math.max(
    0,
    FINISH - decisive.riders[riderIndex(loser)].y,
  );

  return {
    winner,
    loser,
    deadHeat,
    times: officialTimes,
    margin,
    atLine,
    frames,
    decisive,
    decisiveAt: at,
    above: Math.max(ABOVE, short + RIDER_ABOVE),
    below: BELOW,
  };
}

// What the review shows `elapsed` seconds in; `still` (reduced motion) goes
// straight to the decisive frame.
export function getSlalomPhotoShot(
  photo: SlalomPhoto,
  elapsed: number,
  still: boolean,
): SlalomPhotoShot {
  if (still || elapsed >= photo.decisiveAt) {
    return { frame: photo.decisive, index: -1, stage: "decisive" };
  }

  for (let index = photo.frames.length - 1; index > 0; index -= 1) {
    if (elapsed >= photo.frames[index].at) {
      return { frame: photo.frames[index], index, stage: "frames" };
    }
  }

  return { frame: photo.frames[0], index: 0, stage: "frames" };
}

// ---- drawing

type Box = { x: number; w: number; h: number };

type CropResult = {
  // The board's lowest painted point and the nose's x, px.
  tip: number;
  noseX: number;
};

const ink = slalomColors.ink;
const gold = slalomColors.gold;
const view = makeSlalomView({ w: 1, h: 1 });
const trailXY = new Float64Array(2 * 256);

function font(weight: number, px: number, family: string, italic = true) {
  return `${italic ? "italic " : ""}${weight} ${Math.max(1, px).toFixed(1)}px ${family}`;
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const k = Math.max(0, Math.min(r, w / 2, h / 2));

  ctx.beginPath();
  ctx.moveTo(x + k, y);
  ctx.arcTo(x + w, y, x + w, y + h, k);
  ctx.arcTo(x + w, y + h, x, y + h, k);
  ctx.arcTo(x, y + h, x, y, k);
  ctx.arcTo(x, y, x + w, y, k);
  ctx.closePath();
}

// A plate with text: `x` is its left edge, its right edge, or its centre.
function plate(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  options: {
    align: "left" | "right" | "center";
    px: number;
    fill: string;
    color: string;
    family: string;
    border?: string;
  },
) {
  ctx.font = font(800, options.px, options.family);

  const padX = options.px * 0.42;
  const w = ctx.measureText(text).width + padX * 2;
  const h = options.px * 1.32;
  const left =
    options.align === "left" ? x : options.align === "right" ? x - w : x - w / 2;

  roundRect(ctx, left, y, w, h, options.px * 0.3);
  ctx.fillStyle = options.fill;
  ctx.fill();

  if (options.border) {
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = options.border;
    ctx.stroke();
  }

  ctx.fillStyle = options.color;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, left + w / 2, y + h / 2 + options.px * 0.04);

  return { left, w, h };
}

// The rider's groove behind them at race time t, from the recorded frames,
// into trailXY; returns the number of points.
function fillTrail(
  race: SlalomRace,
  side: SlalomSide,
  t: number,
  map: (x: number, y: number) => [number, number],
) {
  const frames = race.frames;
  const last = Math.min(race.steps, Math.floor(t / SLALOM_DT));

  if (!frames || last < 1) return 0;

  const index = riderIndex(side);
  const fields = SLALOM_FRAME_FIELDS;
  const now = sampleSlalomFrame(race, t)[index];

  let first = last;

  while (
    first > 0 &&
    last - first < 120 &&
    frames[((first - 1) * 2 + index) * fields + 1] > now.y - TRAIL_BACK
  ) {
    first -= 1;
  }

  let n = 0;

  for (let step = first; step <= last && n < 254; step += 1) {
    const at = (step * 2 + index) * fields;
    const [px, py] = map(frames[at], frames[at + 1]);

    trailXY[n * 2] = px;
    trailXY[n * 2 + 1] = py;
    n += 1;
  }

  const [px, py] = map(now.x, now.y);

  trailXY[n * 2] = px;
  trailXY[n * 2 + 1] = py;

  return n + 1;
}

function drawCrop(
  ctx: CanvasRenderingContext2D,
  race: SlalomRace,
  photo: SlalomPhoto,
  frame: SlalomPhotoFrame,
  side: SlalomSide,
  box: Box,
  S: number,
  L: number,
  family: string,
): CropResult {
  const colors = getSlalomSideColors(side);
  const atLine = photo.atLine[side];
  // The board's tip below its centre as it reaches the line: the line goes
  // there, so the tip touches it at the official time.
  const leadAt = (rider: SlalomRiderFrame, look?: SlalomRiderOptions) =>
    getSlalomBoardLead({
      ...(look ?? getSlalomRiderLook(rider, { winner: null })),
      scale: S,
      persp: 0,
    });
  const lead = leadAt(atLine);
  const xc = atLine.x;
  const sx = (x: number) => box.x + box.w / 2 + (x - xc) * S;
  const sy = (y: number) => L - lead + (y - FINISH) * S;
  const reached = frame.reached[side];

  ctx.save();
  roundRect(ctx, box.x, 0, box.w, box.h, Math.min(10, box.w * 0.06));
  ctx.clip();

  // the snow, as on the course
  updateSlalomView(
    view,
    { x: box.x, y: 0, w: box.w, h: box.h },
    {
      scale: S,
      top: FINISH - (L - lead) / S,
      left: xc - box.w / 2 / S,
      camX: xc,
      persp: 0,
    },
  );
  drawSlalomSlope(ctx, view, {
    seed: SLOPE_SEED,
    crowd: 0,
    trees: false,
    fences: false,
    offPiste: false,
  });

  // the lane's tint, fading in down to the line, and the checkers past it
  const tint = ctx.createLinearGradient(0, L - 2.2 * S, 0, L);

  tint.addColorStop(0, `${colors.main}00`);
  tint.addColorStop(0.35, `${colors.main}12`);
  tint.addColorStop(1, `${colors.main}1c`);
  ctx.fillStyle = tint;
  ctx.fillRect(box.x, L - 2.2 * S, box.w, 2.2 * S);

  const sq = 0.27;

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(box.x, L, box.w, sq * 2 * S);
  ctx.fillStyle = ink;

  for (let row = 0; row < 2; row += 1) {
    const left = Math.floor((xc - box.w / 2 / S) / sq) - 1;
    const right = Math.ceil((xc + box.w / 2 / S) / sq) + 1;

    for (let col = left; col <= right; col += 1) {
      if ((col + row) % 2 === 0) continue;

      const x0 = sx(col * sq);
      const x1 = sx((col + 1) * sq);

      ctx.fillRect(x0, L + row * sq * S, x1 - x0, sq * S);
    }
  }

  // the groove behind the board
  const n = fillTrail(race, side, frame.t, (x, y) => [sx(x), sy(y)]);

  if (n >= 2) {
    drawSlalomCarveTrail(ctx, trailXY, n, {
      scale: S,
      fadeFrom: trailXY[1],
      fadeTo: trailXY[n * 2 - 1],
    });
  }

  // the rider, as the course view draws them, at this frame's race time
  const rider = frame.riders[riderIndex(side)];
  const look = getSlalomRiderLook(rider, { winner: null });
  const bx = sx(rider.x);
  const by = sy(rider.y);
  const anchors = drawSlalomRider(ctx, bx, by, {
    ...look,
    scale: S,
    persp: 0,
  });
  const tip = by + leadAt(rider, look);

  // the line over the frame, gold, in the side's colour once its board has
  // reached it
  if (reached) {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(box.x, L - 2.5, box.w, 5);
    ctx.fillStyle = colors.main;
    ctx.fillRect(box.x, L - 1.5, box.w, 3);
  } else {
    ctx.fillStyle = gold;
    ctx.fillRect(box.x, L - 1, box.w, 2);
  }

  // the side, top outer corner; its time on the line once reached
  const px = clamp(box.w * 0.095, 11, 16);
  const outer = side === "RED" ? box.x + 6 : box.x + box.w - 6;
  const align = side === "RED" ? "left" : "right";

  plate(ctx, side, outer, 6, {
    align,
    px,
    fill: colors.main,
    color: "#ffffff",
    family,
  });

  if (reached) {
    plate(ctx, formatSlalomTime(photo.times[side], 3), outer, L + 5, {
      align,
      px,
      fill: colors.main,
      color: "#ffffff",
      family,
      border: "#ffffff",
    });
  }

  ctx.restore();

  return { tip, noseX: anchors.nose[0] };
}

// Paints the review's frame `shot` on the whole canvas; `verdict` once the
// result is in: the winner's crop framed in gold with its 1, the other
// dimmed. `family` is the display face stack.
export function drawSlalomPhoto(
  ctx: CanvasRenderingContext2D,
  size: SlalomCanvasSize,
  race: SlalomRace,
  photo: SlalomPhoto,
  shot: SlalomPhotoShot,
  verdict: boolean,
  family: string,
) {
  const W = Math.max(1, size.width);
  const H = Math.max(1, size.height);
  const dpr = size.dpr > 0 ? size.dpr : 1;
  const gap = clamp(Math.round(W * 0.02), 4, 8);
  const cropW = (W - gap) / 2;
  const S = H / (photo.above + photo.below);
  const L = photo.above * S;
  const px = clamp(cropW * 0.095, 11, 16);
  const frame = shot.frame;
  const boxes: Record<SlalomSide, Box> = {
    RED: { x: 0, w: cropW, h: H },
    BLUE: { x: cropW + gap, w: cropW, h: H },
  };

  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
  ctx.clearRect(0, 0, W, H);

  const crops: Record<SlalomSide, CropResult> = {
    RED: drawCrop(ctx, race, photo, frame, "RED", boxes.RED, S, L, family),
    BLUE: drawCrop(ctx, race, photo, frame, "BLUE", boxes.BLUE, S, L, family),
  };

  // the line carries on across the gap between the frames
  ctx.fillStyle = gold;
  ctx.fillRect(cropW, L - 1, gap, 2);

  // the result: the other dimmed, the winner framed in gold with its 1
  if (verdict) {
    const win = boxes[photo.winner];
    const lose = boxes[photo.loser];

    ctx.save();
    roundRect(ctx, lose.x, 0, lose.w, lose.h, Math.min(10, lose.w * 0.06));
    ctx.fillStyle = "rgba(17,24,39,0.42)";
    ctx.fill();
    roundRect(ctx, win.x + 1.5, 1.5, win.w - 3, win.h - 3, Math.min(9, win.w * 0.06));
    ctx.lineWidth = 3;
    ctx.strokeStyle = gold;
    ctx.stroke();

    const r = px * 0.78;
    const cx =
      photo.winner === "RED" ? win.x + win.w - 6 - r : win.x + 6 + r;
    const cy = 6 + r;

    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = gold;
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = ink;
    ctx.stroke();
    ctx.font = font(800, px * 1.05, family, false);
    ctx.fillStyle = ink;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("1", cx, cy + px * 0.05);
    ctx.restore();
  }

  // the decisive frame: how far short of the line the other board is, in
  // time, or, in a dead heat the time cannot split, in centimetres to scale
  // (SLALOM_REAL_SCALE)
  if (shot.stage === "decisive") {
    const side = photo.loser;
    const box = boxes[side];
    const { tip, noseX } = crops[side];
    const colors = getSlalomSideColors(side);
    const x = clamp(noseX + 0.3 * S + 4, box.x + 10, box.x + box.w - 10);
    const top = Math.min(tip, L - 2);

    ctx.save();
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x - 5, top);
    ctx.lineTo(x + 5, top);
    ctx.moveTo(x, top);
    ctx.lineTo(x, L);
    ctx.moveTo(x - 5, L);
    ctx.lineTo(x + 5, L);
    ctx.stroke();
    ctx.setLineDash([3, 3]);
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(noseX, top);
    ctx.lineTo(x - 5, top);
    ctx.stroke();
    ctx.restore();

    const short = FINISH - frame.riders[side === "RED" ? 0 : 1].y;
    const text = photo.deadHeat
      ? `+${Math.max(0.1, short * SLALOM_REAL_SCALE * 100).toFixed(1)}cm`
      : `+${formatSlalomTime(photo.margin, 3)}`;
    const chipY = clamp((top + L) / 2 - px * 0.66, 30, L - px * 1.32 - 3);

    ctx.font = font(800, px, family);

    const w = ctx.measureText(text).width + px * 0.84;
    const right = x + 6 + w <= box.x + box.w - 4;

    plate(ctx, text, right ? x + 6 : x - 6, chipY, {
      align: right ? "left" : "right",
      px,
      fill: ink,
      color: colors.pale,
      family,
      border: colors.main,
    });
  }

  // the camera's stamp: the frame's race time, and the step while stepping
  plate(ctx, formatSlalomTime(frame.stamp, 3), W / 2, H - px * 1.32 - 6, {
    align: "center",
    px: px * 1.08,
    fill: ink,
    color: gold,
    family,
    border: gold,
  });

  if (shot.stage === "frames") {
    const count = String(photo.frames.length).padStart(2, "0");
    const step = String(shot.index + 1).padStart(2, "0");

    plate(ctx, `${step}/${count}`, W / 2, 6, {
      align: "center",
      px: px * 0.9,
      fill: "rgba(17,24,39,0.82)",
      color: "#ffffff",
      family,
    });
  }

  ctx.restore();
}
