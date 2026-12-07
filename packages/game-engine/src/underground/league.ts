import { undergroundRoster, type UndergroundFighter } from "./fighters.js";
import {
  getUndergroundOdds,
  rateUndergroundBout,
  undergroundStartRating,
  type UndergroundOdds,
} from "./odds.js";
import { pickUndergroundWeighted, type UndergroundRandom } from "./random.js";
import type {
  UndergroundBoutResult,
  UndergroundCorner,
  UndergroundFinishMethod,
} from "./simulation.js";

// The league: every fighter's public record and rating, and the matchmaking
// that sets the next bouts. There are no seasons; records keep growing.

export const undergroundRecentBoutLimit = 10;
// A fighter does not meet any of their last few opponents again.
export const undergroundRematchCooldown = 3;
// A win at these odds or longer counts as an upset.
export const undergroundUpsetOdds = 260;

export type UndergroundStandingBout = {
  fightNo: number;
  opponentId: string;
  result: "W" | "L";
  method: UndergroundFinishMethod;
  round: number;
  // The odds this fighter carried into the bout, in hundredths.
  odds: number;
};

export type UndergroundStanding = {
  fighterId: string;
  rating: number;
  wins: number;
  losses: number;
  // Wins and losses by KO or TKO.
  koWins: number;
  koLosses: number;
  // 3 is three wins in a row, -2 two losses in a row, 0 before the first bout.
  streak: number;
  // Oldest first, at most undergroundRecentBoutLimit.
  recent: UndergroundStandingBout[];
};

export type UndergroundMatchup = { red: string; blue: string };

export type UndergroundBoutRecord = UndergroundMatchup & {
  fightNo: number;
  odds: UndergroundOdds;
  result: Pick<UndergroundBoutResult, "winner" | "method" | "round">;
};

export function createUndergroundStandings(
  roster: readonly UndergroundFighter[] = undergroundRoster,
): UndergroundStanding[] {
  return roster.map((fighter) => ({
    fighterId: fighter.id,
    rating: undergroundStartRating,
    wins: 0,
    losses: 0,
    koWins: 0,
    koLosses: 0,
    streak: 0,
    recent: [],
  }));
}

export function getUndergroundBoutCount(standing: UndergroundStanding) {
  return standing.wins + standing.losses;
}

// Pairs up `count` bouts with nobody booked twice. The fighter with the
// fewest bouts goes first and meets someone near their rating who has also
// fought little and is not one of their last few opponents; corners are drawn
// at random.
export function drawUndergroundMatchups(
  standings: readonly UndergroundStanding[],
  random: UndergroundRandom,
  count: number,
): UndergroundMatchup[] {
  if (!Number.isInteger(count) || count < 0 || count * 2 > standings.length) {
    throw new Error(
      `Cannot book ${count} bouts from ${standings.length} fighters.`,
    );
  }

  const available = [...standings];
  const matchups: UndergroundMatchup[] = [];

  while (matchups.length < count) {
    const fewest = Math.min(...available.map(getUndergroundBoutCount));
    const leaders = available.filter(
      (standing) => getUndergroundBoutCount(standing) === fewest,
    );
    const first = leaders[
      Math.floor(random() * leaders.length)
    ] as UndergroundStanding;
    const others = available.filter((standing) => standing !== first);
    const fresh = others.filter((standing) => !metRecently(first, standing));
    const candidates = fresh.length > 0 ? fresh : others;
    const second = pickUndergroundWeighted(
      random,
      candidates.map((standing) => {
        const gap = (standing.rating - first.rating) / 150;
        const bouts = getUndergroundBoutCount(standing);
        const freshness =
          bouts === fewest ? 3 : bouts === fewest + 1 ? 1 : 0.25;

        return [standing, freshness / (1 + gap * gap)] as const;
      }),
    );

    available.splice(available.indexOf(first), 1);
    available.splice(available.indexOf(second), 1);
    matchups.push(
      random() < 0.5
        ? { red: first.fighterId, blue: second.fighterId }
        : { red: second.fighterId, blue: first.fighterId },
    );
  }

  return matchups;
}

export function getUndergroundMatchupOdds(
  standings: readonly UndergroundStanding[],
  matchup: UndergroundMatchup,
): UndergroundOdds {
  return getUndergroundOdds(
    requireStanding(standings, matchup.red).rating,
    requireStanding(standings, matchup.blue).rating,
  );
}

// The standings after one bout: both records, streaks and ratings move.
export function applyUndergroundBout(
  standings: readonly UndergroundStanding[],
  bout: UndergroundBoutRecord,
): UndergroundStanding[] {
  if (bout.red === bout.blue) {
    throw new Error("A fighter cannot fight themselves.");
  }

  const winnerCorner = bout.result.winner;
  const loserCorner: UndergroundCorner =
    winnerCorner === "RED" ? "BLUE" : "RED";
  const winnerId = winnerCorner === "RED" ? bout.red : bout.blue;
  const loserId = winnerCorner === "RED" ? bout.blue : bout.red;
  const ratings = rateUndergroundBout(
    requireStanding(standings, winnerId).rating,
    requireStanding(standings, loserId).rating,
  );
  const stoppage = bout.result.method !== "DECISION";

  return standings.map((standing) => {
    if (standing.fighterId === winnerId) {
      return record(standing, {
        won: true,
        stoppage,
        rating: ratings.winner,
        entry: {
          fightNo: bout.fightNo,
          opponentId: loserId,
          result: "W",
          method: bout.result.method,
          round: bout.result.round,
          odds: bout.odds[winnerCorner === "RED" ? "red" : "blue"],
        },
      });
    }

    if (standing.fighterId === loserId) {
      return record(standing, {
        won: false,
        stoppage,
        rating: ratings.loser,
        entry: {
          fightNo: bout.fightNo,
          opponentId: winnerId,
          result: "L",
          method: bout.result.method,
          round: bout.result.round,
          odds: bout.odds[loserCorner === "RED" ? "red" : "blue"],
        },
      });
    }

    return standing;
  });
}

// Best first: rating, then wins, then fewer losses, then the given order.
export function rankUndergroundStandings(
  standings: readonly UndergroundStanding[],
): UndergroundStanding[] {
  return standings
    .map((standing, index) => ({ standing, index }))
    .sort(
      (left, right) =>
        right.standing.rating - left.standing.rating ||
        right.standing.wins - left.standing.wins ||
        left.standing.losses - right.standing.losses ||
        left.index - right.index,
    )
    .map(({ standing }) => standing);
}

function record(
  standing: UndergroundStanding,
  input: {
    won: boolean;
    stoppage: boolean;
    rating: number;
    entry: UndergroundStandingBout;
  },
): UndergroundStanding {
  return {
    ...standing,
    rating: input.rating,
    wins: standing.wins + (input.won ? 1 : 0),
    losses: standing.losses + (input.won ? 0 : 1),
    koWins: standing.koWins + (input.won && input.stoppage ? 1 : 0),
    koLosses: standing.koLosses + (!input.won && input.stoppage ? 1 : 0),
    streak: input.won
      ? Math.max(0, standing.streak) + 1
      : Math.min(0, standing.streak) - 1,
    recent: [...standing.recent, input.entry].slice(
      -undergroundRecentBoutLimit,
    ),
  };
}

function metRecently(left: UndergroundStanding, right: UndergroundStanding) {
  return (
    left.recent
      .slice(-undergroundRematchCooldown)
      .some((bout) => bout.opponentId === right.fighterId) ||
    right.recent
      .slice(-undergroundRematchCooldown)
      .some((bout) => bout.opponentId === left.fighterId)
  );
}

function requireStanding(
  standings: readonly UndergroundStanding[],
  fighterId: string,
) {
  const standing = standings.find(
    (candidate) => candidate.fighterId === fighterId,
  );

  if (!standing) {
    throw new Error(`No standing for underground fighter: ${fighterId}`);
  }

  return standing;
}
