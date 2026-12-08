// BK Slalom on one device, with no account and no server. This module is
// being built; for now it only passes on the course geometry, so the web app
// reads BK Slalom through this module alone.
export {
  SLALOM_FENCE_X,
  SLALOM_FINISH_Y,
  SLALOM_GATE_COUNT,
  SLALOM_GATE_OFFSET,
  SLALOM_GATE_SPACING,
  SLALOM_LANE_GAP,
  SLALOM_SPLIT_GATES,
  SLALOM_START_RAMP,
  SLALOM_TURN_AMP,
  getSlalomGateX,
  getSlalomGateY,
  getSlalomIdealLine,
  getSlalomLaneX,
  getSlalomSection,
  mirrorSlalomX,
  slalomRolls,
  slalomSections,
  slalomSides,
} from "@bk-games/game-engine";
export type {
  SlalomLinePoint,
  SlalomSection,
  SlalomSectionId,
  SlalomSide,
} from "@bk-games/game-engine";
