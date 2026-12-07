// The BK BMX track: 380 m unrolled from the start hill to the finish line,
// with four jumps, three berms, and roller sections. Distances are meters
// along the track; height is meters above the infield; a rider's line across
// the track runs from 0 (far side) to 1 (near side).

export const BMX_FINISH_X = 380;

export type BmxSectionKind = "start" | "jump" | "pump" | "berm";

export type BmxSection = {
  id: string;
  kind: BmxSectionKind;
  // Where the section starts and ends along the track.
  a: number;
  b: number;
  label: string;
  short: string;
  // Berms only: which side is the inside line (1 = near side, 0 = far side).
  inside?: 0 | 1;
};

export type BmxJump = {
  id: string;
  name: string;
  // The take-off lip and the landing's sweet spot.
  lip: number;
  sweetA: number;
  sweetB: number;
  target: number;
  // The lip's height and take-off angle.
  h: number;
  th: number;
};

// Track zones: what a rider does with the pedals there.
export const bmxZones = {
  pedal: 0,
  start: 1,
  face: 2,
  pump: 3,
  berm: 4,
  run: 5,
} as const;

export const bmxSections: readonly BmxSection[] = [
  { id: "start", kind: "start", a: -3, b: 17.3, label: "스타트 힐", short: "START" },
  { id: "double", kind: "jump", a: 32, b: 52, label: "더블", short: "DOUBLE" },
  { id: "rollers1", kind: "pump", a: 62, b: 86, label: "롤러", short: "ROLLERS" },
  { id: "berm1", kind: "berm", a: 92, b: 122, label: "1번 베름", short: "BERM 1", inside: 1 },
  { id: "rhythm", kind: "pump", a: 128, b: 176, label: "리듬 섹션", short: "RHYTHM" },
  { id: "table", kind: "jump", a: 182, b: 199, label: "테이블탑", short: "TABLE" },
  { id: "berm2", kind: "berm", a: 206, b: 236, label: "2번 베름", short: "BERM 2", inside: 0 },
  { id: "stepup", kind: "jump", a: 242, b: 260, label: "스텝업", short: "STEP-UP" },
  { id: "pro", kind: "jump", a: 266, b: 285, label: "프로 더블", short: "PRO" },
  { id: "berm3", kind: "berm", a: 296, b: 326, label: "3번 베름", short: "BERM 3", inside: 1 },
  { id: "rollers2", kind: "pump", a: 332, b: 366, label: "피니시 롤러", short: "ROLLERS" },
];

export const bmxBerms: readonly BmxSection[] = bmxSections.filter(
  (section) => section.kind === "berm",
);

// Each roller: start, length, height.
export const bmxRollers: readonly (readonly [number, number, number])[] = [
  [62, 8, 0.8],
  [70, 8, 0.8],
  [78, 8, 0.8],
  [128, 8, 0.75],
  [136, 8, 0.75],
  [144, 8, 0.75],
  [152, 8, 0.75],
  [160, 8, 0.75],
  [168, 8, 0.75],
  [332, 8, 0.7],
  [340, 8, 0.7],
  [356, 9, 0.9],
];

function clamp(value: number, min: number, max: number) {
  return value < min ? min : value > max ? max : value;
}

function smooth01(u: number) {
  const v = clamp(u, 0, 1);

  return v * v * (3 - 2 * v);
}

function rawHeight(x: number): number {
  if (x < 17.29) {
    if (x <= -2.5) return 5.875;
    if (x <= 11.2857) return 5 - 0.35 * x;
    const u = x - 11.2857;
    return Math.max(0, 1.05 - 0.35 * u + (0.35 / 12) * u * u);
  }
  if (x >= 32 && x < 52) {
    if (x < 36) return 1.4 * Math.pow((x - 32) / 4, 1.6);
    if (x < 37) return 1.4;
    if (x < 39.5) return 1.4 * (1 - smooth01((x - 37) / 2.5));
    if (x < 42.5) return 0;
    if (x < 45) return 1.4 * smooth01((x - 42.5) / 2.5);
    if (x < 45.8) return 1.4;
    return 1.4 * Math.pow(1 - (x - 45.8) / 6.2, 1.3);
  }
  if (x >= 182 && x < 199) {
    if (x < 186) return 1.3 * Math.pow((x - 182) / 4, 1.6);
    if (x < 193) return 1.3;
    return 1.3 * Math.pow(1 - (x - 193) / 6, 1.6);
  }
  if (x >= 242 && x < 260) {
    if (x < 246) return 1.1 * Math.pow((x - 242) / 4, 1.6);
    if (x < 247) return 1.1 * (1 - smooth01(x - 246));
    if (x < 248.5) return 0;
    if (x < 250.3) return 1.7 * smooth01((x - 248.5) / 1.8);
    if (x < 255) return 1.7;
    return 1.7 * (1 - smooth01((x - 255) / 5));
  }
  if (x >= 266 && x < 285) {
    if (x < 271) return 2.0 * Math.pow((x - 266) / 5, 1.6);
    if (x < 271.6) return 2.0;
    if (x < 273.5) return 2.0 * (1 - smooth01((x - 271.6) / 1.9));
    if (x < 275) return 0;
    if (x < 277.5) return 2.0 * smooth01((x - 275) / 2.5);
    if (x < 278.3) return 2.0;
    return 2.0 * Math.pow(1 - (x - 278.3) / 6.7, 1.4);
  }
  for (const [start, length, height] of bmxRollers) {
    if (x >= start && x < start + length) {
      return height * 0.5 * (1 - Math.cos((2 * Math.PI * (x - start)) / length));
    }
  }
  return 0;
}

// The profile is sampled every 5 cm, with its slope and curvature, so a race
// reads the track by interpolation.
const X0 = -6;
const X1 = 440;
const RES = 0.05;
const NS = Math.round((X1 - X0) / RES) + 1;
const HA = new Float32Array(NS);
const SA = new Float32Array(NS);
const CA = new Float32Array(NS);
const ZA = new Uint8Array(NS);

for (let i = 0; i < NS; i += 1) HA[i] = rawHeight(X0 + i * RES);
for (let i = 0; i < NS; i += 1) {
  const a = HA[Math.max(0, i - 1)];
  const b = HA[Math.min(NS - 1, i + 1)];
  SA[i] = (b - a) / (2 * RES);
}
for (let i = 0; i < NS; i += 1) {
  const a = SA[Math.max(0, i - 4)];
  const b = SA[Math.min(NS - 1, i + 4)];
  CA[i] = (b - a) / (8 * RES);
}

export function getBmxRollerIndex(x: number): number {
  for (let i = 0; i < bmxRollers.length; i += 1) {
    const [start, length] = bmxRollers[i];
    if (x >= start && x < start + length) return i;
  }
  return -1;
}

for (let i = 0; i < NS; i += 1) {
  const x = X0 + i * RES;
  let zone: number = bmxZones.pedal;
  if (x < 17.3) zone = bmxZones.start;
  else if (x >= BMX_FINISH_X) zone = bmxZones.run;
  else if (getBmxRollerIndex(x) >= 0) zone = bmxZones.pump;
  else {
    for (const section of bmxSections) {
      if (x >= section.a && x < section.b) {
        if (section.kind === "jump") zone = bmxZones.face;
        else if (section.kind === "berm") zone = bmxZones.berm;
      }
    }
  }
  ZA[i] = zone;
}

function sampleIndex(x: number) {
  return clamp((x - X0) / RES, 0, NS - 1.001);
}

export function getBmxTrackHeight(x: number): number {
  const f = sampleIndex(x);
  const i = f | 0;
  const r = f - i;
  return HA[i] + (HA[i + 1] - HA[i]) * r;
}

export function getBmxTrackSlope(x: number): number {
  const f = sampleIndex(x);
  const i = f | 0;
  const r = f - i;
  return SA[i] + (SA[i + 1] - SA[i]) * r;
}

export function getBmxTrackCurvature(x: number): number {
  return CA[Math.round(sampleIndex(x))];
}

export function getBmxTrackZone(x: number): number {
  return ZA[Math.floor(sampleIndex(x))];
}

export function getBmxBermIndex(x: number): number {
  for (let i = 0; i < bmxBerms.length; i += 1) {
    if (x >= bmxBerms[i].a && x < bmxBerms[i].b) return i;
  }
  return -1;
}

// How far into a berm's banking x is: 0 outside a berm, 1 in its middle.
export function getBmxBankEnvelope(x: number): number {
  const index = getBmxBermIndex(x);
  if (index < 0) return 0;
  const berm = bmxBerms[index];
  return smooth01((x - berm.a) / 6) * smooth01((berm.b - x) / 6);
}

// How far a line is toward the berm's outside wall, from 0 to 1.
export function getBmxBermOutside(index: number, lat: number): number {
  return bmxBerms[index].inside === 1 ? 1 - lat : lat;
}

// The berm wall's extra height on a line.
export function getBmxBank(x: number, lat: number): number {
  const index = getBmxBermIndex(x);
  if (index < 0) return 0;
  const outside = getBmxBermOutside(index, lat);
  return getBmxBankEnvelope(x) * 2.1 * outside * outside;
}

export function getBmxGroundHeight(x: number, lat: number): number {
  return getBmxTrackHeight(x) + getBmxBank(x, lat);
}

export function getBmxSectionName(x: number): string {
  for (const section of bmxSections) {
    if (x >= section.a && x < section.b) return section.label;
  }
  return "직선";
}

export const bmxJumps: readonly BmxJump[] = [
  { id: "double", name: "더블", lip: 36, sweetA: 46.3, sweetB: 50.8, target: 48.6 },
  { id: "table", name: "테이블탑", lip: 186, sweetA: 194, sweetB: 197.6, target: 195.9 },
  { id: "stepup", name: "스텝업", lip: 246, sweetA: 250.8, sweetB: 260, target: 252.6 },
  { id: "pro", name: "프로 더블", lip: 271, sweetA: 278.8, sweetB: 283.2, target: 280.6 },
].map((jump) => ({
  ...jump,
  h: getBmxTrackHeight(jump.lip),
  th: Math.atan(
    (getBmxTrackHeight(jump.lip) - getBmxTrackHeight(jump.lip - 0.3)) / 0.3,
  ),
}));
