// BK Underground (draft): the fighters and what makes each one different.
// Stats run from 1 to 10 and are public: the odds come from them alone.

export type UndergroundStats = {
  // Damage per landed blow.
  power: number;
  // How often the fighter throws, and how often they slip a blow.
  speed: number;
  // Accuracy, clean (critical) shots, and blocking.
  technique: number;
  // Hit points and knockdown resistance.
  toughness: number;
  // Gas tank: what each action costs and how fast it comes back.
  stamina: number;
};

export type UndergroundStatKey = keyof UndergroundStats;

export type UndergroundTrait =
  // Now and then winds up a haymaker that can end the fight in one blow.
  | "LUCKY_PUNCH"
  // Hard to knock down; once a fight, stays up at 1 HP after a finishing blow.
  | "IRON_CHIN"
  // Below a third of their HP: hits harder and faster, defends worse.
  | "BERSERK"
  // After slipping a blow, often fires straight back.
  | "COUNTER"
  // Headbutts and low blows that stun; there is no referee down here.
  | "DIRTY"
  // Taunts the crowd; each taunt makes their next clean shots bigger.
  | "SHOWBOAT"
  // Flaw: knocked down more easily, and clean shots hurt more.
  | "GLASS_JAW"
  // Miracle dodges, stumbles, and sudden flurries.
  | "DRUNKEN"
  // Weak in the first round, strongest in the last.
  | "SLOW_STARTER"
  // Blocks more often and lets less through the guard.
  | "STONEWALL"
  // Once a fight, comes back from the brink with HP and a full tank.
  | "SECOND_WIND";

export type UndergroundFighter = {
  id: string;
  name: string;
  nickname: string;
  // Display color for the fighter's trunks and badges.
  color: string;
  stats: UndergroundStats;
  traits: readonly UndergroundTrait[];
};

export const undergroundStatKeys: readonly UndergroundStatKey[] = [
  "power",
  "speed",
  "technique",
  "toughness",
  "stamina",
];

export const undergroundTraits: readonly UndergroundTrait[] = [
  "LUCKY_PUNCH",
  "IRON_CHIN",
  "BERSERK",
  "COUNTER",
  "DIRTY",
  "SHOWBOAT",
  "GLASS_JAW",
  "DRUNKEN",
  "SLOW_STARTER",
  "STONEWALL",
  "SECOND_WIND",
];

export const undergroundStatRange = { min: 1, max: 10 } as const;

// The draft roster. Matchups are deliberately uneven: the odds, not the
// stats, keep a bet on the underdog worth making.
export const undergroundRoster: readonly UndergroundFighter[] = [
  {
    id: "steel",
    name: "차무진",
    nickname: "강철",
    color: "#5b6b82",
    stats: { power: 8, speed: 7, technique: 8, toughness: 8, stamina: 7 },
    traits: ["IRON_CHIN"],
  },
  {
    id: "swallow",
    name: "류하나",
    nickname: "제비",
    color: "#14907f",
    stats: { power: 4, speed: 10, technique: 8, toughness: 4, stamina: 7 },
    traits: ["COUNTER"],
  },
  {
    id: "maddog",
    name: "장두칠",
    nickname: "광견",
    color: "#d9541e",
    stats: { power: 8, speed: 6, technique: 4, toughness: 6, stamina: 6 },
    traits: ["BERSERK"],
  },
  {
    id: "wall",
    name: "곽우람",
    nickname: "철벽",
    color: "#7a5a33",
    stats: { power: 5, speed: 2, technique: 5, toughness: 10, stamina: 9 },
    traits: ["STONEWALL", "SLOW_STARTER"],
  },
  {
    id: "viper",
    name: "구렁태",
    nickname: "독사",
    color: "#3f8a2c",
    stats: { power: 6, speed: 7, technique: 6, toughness: 5, stamina: 6 },
    traits: ["DIRTY"],
  },
  {
    id: "showtime",
    name: "박제이",
    nickname: "쇼타임",
    color: "#c9961a",
    stats: { power: 9, speed: 8, technique: 6, toughness: 3, stamina: 5 },
    traits: ["SHOWBOAT", "GLASS_JAW"],
  },
  {
    id: "drunk",
    name: "백노인",
    nickname: "취권 영감",
    color: "#7a4fa3",
    stats: { power: 4, speed: 5, technique: 9, toughness: 3, stamina: 3 },
    traits: ["DRUNKEN", "SECOND_WIND"],
  },
  {
    id: "onepunch",
    name: "나둔해",
    nickname: "한방",
    color: "#b3263a",
    stats: { power: 4, speed: 1, technique: 2, toughness: 6, stamina: 4 },
    traits: ["LUCKY_PUNCH"],
  },
];

export function getUndergroundFighter(fighterId: string): UndergroundFighter {
  const fighter = undergroundRoster.find((entry) => entry.id === fighterId);

  if (!fighter) {
    throw new Error(`Unknown underground fighter: ${fighterId}`);
  }

  return fighter;
}

export function assertUndergroundFighter(fighter: UndergroundFighter) {
  for (const key of undergroundStatKeys) {
    const value = fighter.stats[key];

    if (
      !Number.isInteger(value) ||
      value < undergroundStatRange.min ||
      value > undergroundStatRange.max
    ) {
      throw new Error(
        `Fighter ${fighter.id} has ${key} ${value}; stats run from ${undergroundStatRange.min} to ${undergroundStatRange.max}.`,
      );
    }
  }

  for (const trait of fighter.traits) {
    if (!undergroundTraits.includes(trait)) {
      throw new Error(`Fighter ${fighter.id} has unknown trait ${trait}.`);
    }
  }
}
