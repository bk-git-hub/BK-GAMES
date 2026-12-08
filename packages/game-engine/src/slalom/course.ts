// BK Slalom's course: two parallel giant slalom courses side by side, set
// the same way, as a parallel event sets them. Units are metres. Y runs down
// the fall line from the start line (0) to the finish line (420); X runs
// across the slope, negative on the left of the screen. RED is the left
// course and BLUE the right; BLUE is RED moved SLALOM_LANE_GAP to the right,
// so gates with the same number sit at the same height and on the same side
// of their lane, both riders turn the same way at the same moment, and a run
// on one course is the same run on the other, moved across.

export type SlalomSide = "RED" | "BLUE";

export const slalomSides: readonly SlalomSide[] = ["RED", "BLUE"];

export const SLALOM_FINISH_Y = 420;
export const SLALOM_GATE_COUNT = 20;
export const SLALOM_GATE_SPACING = 20;
// Lane centres are this far apart; the fences stand at X = ±SLALOM_FENCE_X.
export const SLALOM_LANE_GAP = 12;
export const SLALOM_FENCE_X = 11;
// The ideal line swings this far either side of its lane centre.
export const SLALOM_TURN_AMP = 4;
// Each turning pole stands this far from its lane centre, alternating sides.
export const SLALOM_GATE_OFFSET = 3.5;
// Length of the start ramp below the start gates; riders run straight on it.
export const SLALOM_START_RAMP = 4.2;
// A rider waiting in the start gate stands with the board's centre this far
// behind the start line, on the start deck.
export const SLALOM_START_Y = -0.9;
// The time gap between the riders is shown as they pass these gates.
export const SLALOM_SPLIT_GATES: readonly number[] = [5, 10, 15];
// The roll (a low bump) in the middle section: its crest stands at y and it
// runs length / 2 either side.
export const slalomRolls: readonly { y: number; length: number }[] = [
  { y: 190, length: 18 },
];

export type SlalomSectionId = "start" | "upper" | "middle" | "lower" | "finish";

export type SlalomSection = {
  id: SlalomSectionId;
  name: string;
  from: number;
  to: number;
  // First and last gate in the section; null for the start.
  gates: readonly [number, number] | null;
};

export const slalomSections: readonly SlalomSection[] = [
  { id: "start", name: "출발", from: 0, to: 20, gates: null },
  { id: "upper", name: "상단 급사면", from: 20, to: 140, gates: [1, 6] },
  { id: "middle", name: "중간 완사면", from: 140, to: 240, gates: [7, 11] },
  { id: "lower", name: "하단 급사면", from: 240, to: 380, gates: [12, 18] },
  { id: "finish", name: "피니시 피치", from: 380, to: 420, gates: [19, 20] },
];

// Gate n (1..20) stands about 10 + 20n metres down the course.
export function getSlalomGateY(n: number): number {
  return 10 + SLALOM_GATE_SPACING * n;
}

export function getSlalomLaneX(side: SlalomSide): number {
  return side === "RED" ? -SLALOM_LANE_GAP / 2 : SLALOM_LANE_GAP / 2;
}

// The turning pole of gate n. On both courses odd gates stand on the left
// of the lane and even gates on the right.
export function getSlalomGateX(side: SlalomSide, n: number): number {
  return getSlalomLaneX(side) - SLALOM_GATE_OFFSET * (n % 2 === 1 ? 1 : -1);
}

// A point on RED's course, at the same place on `side`'s course.
export function getSlalomCourseX(side: SlalomSide, redX: number): number {
  return redX + getSlalomLaneX(side) - getSlalomLaneX("RED");
}

export function getSlalomSection(y: number): SlalomSection {
  return (
    slalomSections.find((section) => y < section.to) ??
    slalomSections[slalomSections.length - 1]
  );
}

export type SlalomLinePoint = {
  // Lateral position (m).
  x: number;
  // Direction of travel against the fall line (rad); positive heads to +X.
  heading: number;
  // Which way the line is bending: +1 towards +X, -1 towards -X.
  turn: 1 | -1;
  // Signed curvature (1/m).
  curvature: number;
};

const turnOrigin = getSlalomGateY(0);
const turnRate = Math.PI / SLALOM_GATE_SPACING;
const firstGateY = getSlalomGateY(1);
const lastGateY = getSlalomGateY(SLALOM_GATE_COUNT);
// After the last gate the line straightens over this distance, drifting
// this far back towards the lane centre.
const exitLength = 18;
const exitDrift = 1.5;

// The ideal racing line: off the ramp it eases into gate 1, then swings as a
// cosine of ±SLALOM_TURN_AMP with its apex at each gate's height, half a
// metre outside the pole, and straightens after gate 20. BLUE's line is
// RED's, moved across to its lane. `start` is where the rider leaves the ramp.
export function getSlalomIdealLine(
  side: SlalomSide,
  y: number,
  start: number = SLALOM_START_RAMP,
): SlalomLinePoint {
  const [offset, slope, bend] = getRedOffset(y, start);

  return {
    x: getSlalomLaneX(side) + offset,
    heading: Math.atan(slope),
    turn: bend >= 0 ? 1 : -1,
    curvature: bend / Math.pow(1 + slope * slope, 1.5),
  };
}

// RED's ideal line as an offset from its lane centre, with its first and
// second derivatives along the fall line.
function getRedOffset(y: number, start: number): [number, number, number] {
  const amp = SLALOM_TURN_AMP;

  if (y <= start) {
    return [0, 0, 0];
  }

  if (y < firstGateY) {
    const length = firstGateY - start;
    const [e, de, dde] = smoothstep((y - start) / length);
    const target = amp * Math.cos(turnRate * (firstGateY - turnOrigin));

    return [target * e, (target * de) / length, (target * dde) / (length * length)];
  }

  if (y <= lastGateY) {
    const phase = turnRate * (y - turnOrigin);

    return [
      amp * Math.cos(phase),
      -amp * turnRate * Math.sin(phase),
      -amp * turnRate * turnRate * Math.cos(phase),
    ];
  }

  const end = amp * Math.cos(turnRate * (lastGateY - turnOrigin));
  const sign = end >= 0 ? 1 : -1;
  const [e, de, dde] = smoothstep((y - lastGateY) / exitLength);

  return [
    end - sign * exitDrift * e,
    (-sign * exitDrift * de) / exitLength,
    (-sign * exitDrift * dde) / (exitLength * exitLength),
  ];
}

// Smoothstep and its first two derivatives.
function smoothstep(u: number): [number, number, number] {
  if (u <= 0) {
    return [0, 0, 0];
  }

  if (u >= 1) {
    return [1, 0, 0];
  }

  return [u * u * (3 - 2 * u), 6 * u * (1 - u), 6 - 12 * u];
}
