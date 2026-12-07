// BK Derby's stable: forty horses, six of which run in each race. Stats run
// from 1 to 100. Speed matters most over short races and stamina over long
// ones; burst is the finishing kick; consistency keeps a horse's day-to-day
// condition steady. The running style shapes how a horse runs its race, not
// whether it wins: see racing-card.ts for the odds and
// racing-card-simulation.ts for the race.

export type RacingRunningStyle = "FRONT" | "STALKER" | "MIDPACK" | "CLOSER";

export const RACING_RUNNING_STYLES: readonly RacingRunningStyle[] = [
  "FRONT",
  "STALKER",
  "MIDPACK",
  "CLOSER",
];

export type RacingStableHorse = {
  horseId: string;
  name: string;
  silkColor: string;
  style: RacingRunningStyle;
  speed: number;
  stamina: number;
  burst: number;
  consistency: number;
};

type HorseRow = [
  name: string,
  silkColor: string,
  style: RacingRunningStyle,
  speed: number,
  stamina: number,
  burst: number,
  consistency: number,
];

// The first six are the original BK Derby lineup and keep their ids, so the
// races already on a device still count toward their records.
const horseRows: HorseRow[] = [
  ["Crimson Circuit", "#d83a34", "STALKER", 84, 76, 80, 72],
  ["Azure Relay", "#2563eb", "MIDPACK", 78, 86, 78, 82],
  ["Golden Vector", "#d99a21", "FRONT", 94, 76, 84, 70],
  ["Emerald Drift", "#16834a", "CLOSER", 70, 76, 80, 60],
  ["Ivory Signal", "#e5e1d8", "STALKER", 82, 80, 78, 88],
  ["Violet Comet", "#7c3aed", "CLOSER", 80, 74, 88, 58],
  ["Obsidian Echo", "#27272a", "CLOSER", 82, 84, 90, 62],
  ["Platinum Crest", "#cbd5e1", "STALKER", 88, 84, 84, 84],
  ["Arctic Blaze", "#7dd3fc", "FRONT", 92, 82, 80, 74],
  ["Sapphire Dash", "#1d4ed8", "MIDPACK", 80, 92, 84, 78],
  ["Cobalt Thunder", "#1e40af", "FRONT", 88, 74, 78, 66],
  ["Ruby Momentum", "#be123c", "CLOSER", 76, 80, 84, 70],
  ["Neon Falcon", "#a3e635", "FRONT", 90, 68, 82, 60],
  ["Jade Tempest", "#059669", "MIDPACK", 78, 82, 82, 74],
  ["Garnet Fury", "#9f1239", "STALKER", 84, 74, 82, 64],
  ["Sable Phantom", "#44403c", "CLOSER", 72, 84, 84, 66],
  ["Navy Sentinel", "#1e3a8a", "STALKER", 80, 84, 74, 90],
  ["Scarlet Pulse", "#ef4444", "FRONT", 86, 66, 74, 62],
  ["Amber Orbit", "#f59e0b", "MIDPACK", 74, 78, 76, 76],
  ["Silver Cipher", "#a1a1aa", "STALKER", 78, 72, 74, 80],
  ["Indigo Voltage", "#4f46e5", "FRONT", 88, 64, 74, 56],
  ["Copper Meteor", "#b45309", "CLOSER", 70, 74, 82, 64],
  ["Pearl Horizon", "#f5f5f4", "MIDPACK", 70, 86, 70, 84],
  ["Teal Frequency", "#0d9488", "STALKER", 76, 76, 72, 74],
  ["Bronze Vortex", "#92400e", "MIDPACK", 74, 80, 74, 70],
  ["Topaz Rally", "#eab308", "FRONT", 82, 68, 76, 68],
  ["Rose Velocity", "#f43f5e", "CLOSER", 72, 68, 86, 54],
  ["Magenta Pilot", "#c026d3", "STALKER", 78, 70, 76, 70],
  ["Maroon Legacy", "#7f1d1d", "MIDPACK", 66, 88, 72, 80],
  ["Cyan Quasar", "#06b6d4", "CLOSER", 72, 74, 80, 72],
  ["Coral Breeze", "#fb7185", "STALKER", 70, 68, 70, 76],
  ["Saffron Glide", "#f97316", "MIDPACK", 68, 74, 70, 70],
  ["Lilac Mirage", "#c4b5fd", "CLOSER", 62, 70, 78, 52],
  ["Graphite Storm", "#52525b", "FRONT", 80, 62, 68, 58],
  ["Mint Cascade", "#6ee7b7", "MIDPACK", 66, 78, 68, 74],
  ["Charcoal Raider", "#3f3f46", "FRONT", 78, 64, 68, 62],
  ["Lemon Spark", "#fde047", "STALKER", 74, 66, 70, 66],
  ["Olive Runway", "#65a30d", "MIDPACK", 64, 80, 66, 82],
  ["Plum Paradox", "#86198f", "CLOSER", 66, 68, 78, 48],
  ["Onyx Rocket", "#18181b", "FRONT", 82, 60, 68, 50],
];

export const RACING_STABLE: readonly RacingStableHorse[] = horseRows.map(
  ([name, silkColor, style, speed, stamina, burst, consistency], index) => ({
    horseId: `stable-${index + 1}`,
    name,
    silkColor,
    style,
    speed,
    stamina,
    burst,
    consistency,
  }),
);

const horseById = new Map(RACING_STABLE.map((horse) => [horse.horseId, horse]));

export function getRacingStableHorse(horseId: string) {
  return horseById.get(horseId) ?? null;
}

export function isRacingRunningStyle(
  value: unknown,
): value is RacingRunningStyle {
  return RACING_RUNNING_STYLES.some((style) => style === value);
}
