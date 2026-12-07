import {
  replayUndergroundLocalBout,
  type UndergroundBout,
  type UndergroundLocalFightRecord,
} from "@bk-games/shared/src/underground-local";

// Replaying a bout runs the whole simulation again, so each one is kept for
// the screens that show it. A night's seed is drawn fresh, so the seed and
// the bout's place name one replay.

const maxCachedReplays = 40;
const replays = new Map<string, UndergroundBout | null>();

export function getUndergroundReplay(
  fight: UndergroundLocalFightRecord,
  boutNo: number,
): UndergroundBout | null {
  const key = `${fight.engineVersion}:${fight.seed}:${boutNo}`;
  const cached = replays.get(key);

  if (cached !== undefined) {
    return cached;
  }

  const replay = replayUndergroundLocalBout(fight, boutNo);

  replays.set(key, replay);

  if (replays.size > maxCachedReplays) {
    const oldest = replays.keys().next().value;

    if (oldest !== undefined) {
      replays.delete(oldest);
    }
  }

  return replay;
}
