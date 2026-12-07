import Image from "next/image";
import {
  getUndergroundLocalRoster,
  type UndergroundLocalFighterProfile,
  type UndergroundStanding,
} from "@bk-games/shared/src/underground-local";

import { getUndergroundPortraitUri } from "./underground-art";
import {
  formatRecord,
  formatStreak,
  undergroundCountryNames,
} from "./underground-format";
import styles from "./underground.module.css";

// Fighters as every BK Underground screen shows them: a portrait, the flag
// beside the ring name, the real name under it and the public record.

const roster = getUndergroundLocalRoster();
const rosterById = new Map(roster.map((fighter) => [fighter.id, fighter]));

export function getUndergroundProfiles() {
  return roster;
}

export function getUndergroundProfile(
  fighterId: string,
): UndergroundLocalFighterProfile {
  return (
    rosterById.get(fighterId) ?? {
      id: fighterId,
      ringName: fighterId,
      realName: "",
      country: "",
      background: "",
      build: "average",
    }
  );
}

export function Flag({ country }: { country: string }) {
  const name = undergroundCountryNames[country];

  if (!name) {
    return null;
  }

  return (
    <Image
      alt={name}
      className={styles.flag}
      height={15}
      src={`/underground/flags/${country.toLowerCase()}.svg`}
      title={name}
      unoptimized
      width={20}
    />
  );
}

export function Portrait({
  fighter,
  large = false,
}: {
  fighter: UndergroundLocalFighterProfile;
  large?: boolean;
}) {
  return (
    <Image
      alt=""
      className={
        large ? `${styles.portrait} ${styles.portraitLarge}` : styles.portrait
      }
      height={large ? 98 : 62}
      src={getUndergroundPortraitUri(fighter.id, fighter.build)}
      unoptimized
      width={large ? 92 : 58}
    />
  );
}

// The flag and the ring name on one line.
export function RingName({
  fighter,
  className = styles.ringName,
}: {
  fighter: UndergroundLocalFighterProfile;
  className?: string;
}) {
  return (
    <span className={className}>
      <Flag country={fighter.country} />
      <span>{fighter.ringName}</span>
    </span>
  );
}

export function StreakBadge({ streak }: { streak: number }) {
  const label = formatStreak(streak);

  if (!label) {
    return null;
  }

  return (
    <span className={streak > 0 ? styles.streakWin : styles.streakLose}>
      {label}
    </span>
  );
}

export function RecordLine({
  standing,
  rank,
}: {
  standing: UndergroundStanding | undefined;
  rank?: number | null;
}) {
  return (
    <span className={styles.meta}>
      {rank ? <span className={styles.rankBadge}>#{rank}</span> : null}
      <span>{formatRecord(standing)}</span>
      {standing ? <StreakBadge streak={standing.streak} /> : null}
    </span>
  );
}

// Each fighter's standing and league rank, for the screens to look up. A
// fighter is ranked once they have fought.
export function indexStandings(
  standings: readonly UndergroundStanding[],
  ranked: readonly UndergroundStanding[],
) {
  const byId = new Map(
    standings.map((standing) => [standing.fighterId, standing]),
  );
  const ranks = new Map<string, number>();

  ranked.forEach((standing, index) => {
    if (standing.wins + standing.losses > 0) {
      ranks.set(standing.fighterId, index + 1);
    }
  });

  return {
    standing: (fighterId: string) => byId.get(fighterId),
    rank: (fighterId: string) => ranks.get(fighterId) ?? null,
  };
}
