import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";

import { buildRacingCard, getRacingCardOddsNumerator } from "./racing-card.js";
import { drawRacingCardRaceResult } from "./racing-card-simulation.js";
import {
  addRacingRaceToRecords,
  buildRacingMarketOddsBoard,
  getRacingPreseasonRecords,
} from "./racing-form.js";
import { RACING_ODDS_DENOMINATOR } from "./racing-tickets.js";
import {
  RACING_TIPSTERS,
  RACING_TIP_BET_TYPES,
  getRacingTipSelection,
  getRacingTips,
  getRacingTipster,
  isRacingTipHit,
  isRacingTipsterId,
  scoreRacingTipsters,
} from "./racing-tipsters.js";

test("four tipsters, from the dearest down", () => {
  assert.deepEqual(
    RACING_TIPSTERS.map((tipster) => [
      tipster.id,
      tipster.epithet,
      tipster.name,
      tipster.price,
      tipster.winRate,
      tipster.placeRate,
    ]),
    [
      ["chairman", "조교사랑 사돈 맺은", "마주 회장님", "100000", 60, 75],
      ["granny", "최근 집 날린", "올인 신사", "3000", 35, 45],
      ["excel", "정품 인증 풀린", "엑셀 오과장", "1000", 42, 63],
      ["dream", "출입 금지 당한", "경마장 죽돌이", "200", 20, 36],
    ],
  );
  assert.equal(getRacingTipster("excel"), RACING_TIPSTERS[2]);
  assert.equal(getRacingTipster("oracle"), null);
  assert.equal(isRacingTipsterId("dream"), true);
  assert.equal(isRacingTipsterId("oracle"), false);
});

test("a race always gets the same picks: three different horses each", () => {
  const records = getRacingPreseasonRecords();

  for (let raceNo = 1; raceNo <= 50; raceNo += 1) {
    const race = runRace(raceNo, `same-${raceNo}`);
    const tips = getRacingTips({ ...race, records });

    assert.deepEqual(getRacingTips({ ...race, records }), tips);
    assert.deepEqual(
      tips.map((tip) => tip.tipsterId),
      ["chairman", "granny", "excel", "dream"],
    );

    for (const tip of tips) {
      assert.equal(tip.entryNumbers.length, 3);
      assert.equal(new Set(tip.entryNumbers).size, 3);
      assert.ok(tip.entryNumbers.every((number) => number >= 1 && number <= 6));
      assert.ok(tip.line.length > 0);
      assert.doesNotMatch(tip.line, /[{}]/);
    }
  }
});

test("a pick's tickets win by the ticket rules", () => {
  const pick = [3, 5, 1];
  const finishOrder = [3, 1, 5, 2, 6, 4];
  const hits = RACING_TIP_BET_TYPES.filter((betType) =>
    isRacingTipHit(pick, betType, finishOrder),
  );

  // 3 wins, 5 is third: the place ticket on 3 and the box tickets win.
  assert.deepEqual(hits, ["WIN", "PLACE", "QUINELLA_PLACE", "TRIO"]);
  assert.deepEqual(getRacingTipSelection(pick, "WIN"), [3]);
  assert.deepEqual(getRacingTipSelection(pick, "QUINELLA"), [3, 5]);
  assert.deepEqual(getRacingTipSelection(pick, "EXACTA"), [3, 5]);
  assert.deepEqual(getRacingTipSelection(pick, "TRIO"), [1, 3, 5]);
  assert.deepEqual(getRacingTipSelection(pick, "TRIFECTA"), [3, 5, 1]);
  assert.equal(isRacingTipHit([3, 1, 5], "TRIFECTA", finishOrder), true);
  assert.equal(isRacingTipHit([1, 3, 5], "PLACE", finishOrder), true);
  assert.equal(isRacingTipHit([5, 3, 1], "PLACE", finishOrder), false);

  const [chairman, granny, excel, dream] = scoreRacingTipsters([
    {
      finishOrder,
      tips: [
        { tipsterId: "granny", entryNumbers: pick },
        { tipsterId: "excel", entryNumbers: [1, 3, 5] },
      ],
    },
    {
      finishOrder: [1, 2, 3, 4, 5, 6],
      tips: [{ tipsterId: "granny", entryNumbers: [1, 2, 3] }],
    },
  ]);

  assert.equal(granny?.races, 2);
  assert.equal(granny?.hits.WIN, 2);
  assert.equal(granny?.hits.TRIFECTA, 1);
  assert.equal(excel?.races, 1);
  assert.equal(excel?.hits.WIN, 0);
  assert.equal(excel?.hits.QUINELLA, 1);
  assert.equal(dream?.races, 0);
  assert.equal(chairman?.races, 0);
});

test("each tipster hits about as often as they promise", () => {
  const races = 2_000;
  const wins = new Map<string, number>();
  const places = new Map<string, number>();
  // What a 1-point win ticket on the pick for first paid back, over all races.
  const returns = new Map<string, number>();
  let favoriteWins = 0;
  let records = getRacingPreseasonRecords();

  for (let raceNo = 1; raceNo <= races; raceNo += 1) {
    const race = runRace(raceNo, `grade-${raceNo}`);
    const { chances, oddsBoard } = buildRacingMarketOddsBoard(
      race.card,
      records,
      9_000,
    );
    const favorite = chances.indexOf(Math.max(...chances)) + 1;

    favoriteWins += race.finishOrder[0] === favorite ? 1 : 0;

    for (const tip of getRacingTips({ ...race, records })) {
      const [first] = tip.entryNumbers as [number];

      returns.set(
        tip.tipsterId,
        (returns.get(tip.tipsterId) ?? 0) +
          (race.finishOrder[0] === first
            ? (getRacingCardOddsNumerator(oddsBoard, "WIN", [first]) ?? 0) /
              RACING_ODDS_DENOMINATOR
            : 0),
      );
      wins.set(
        tip.tipsterId,
        (wins.get(tip.tipsterId) ?? 0) +
          (isRacingTipHit(tip.entryNumbers, "WIN", race.finishOrder) ? 1 : 0),
      );
      places.set(
        tip.tipsterId,
        (places.get(tip.tipsterId) ?? 0) +
          (isRacingTipHit(tip.entryNumbers, "PLACE", race.finishOrder) ? 1 : 0),
      );
    }

    records = addRacingRaceToRecords(records, {
      raceNo,
      distanceM: race.card.distanceM,
      results: race.finishOrder.map((number, index) => ({
        horseId: race.card.entries[number - 1]?.horseId ?? "",
        rank: index + 1,
      })),
    });
  }

  for (const tipster of RACING_TIPSTERS) {
    const winRate = (100 * (wins.get(tipster.id) ?? 0)) / races;
    const placeRate = (100 * (places.get(tipster.id) ?? 0)) / races;

    assert.ok(
      Math.abs(winRate - tipster.winRate) < 4,
      `${tipster.id} ${winRate}`,
    );
    assert.ok(
      Math.abs(placeRate - tipster.placeRate) < 4,
      `${tipster.id} ${placeRate}`,
    );
  }

  // The dearer the pick, the more a win ticket on it pays back.
  for (const [index, dearer] of RACING_TIPSTERS.slice(0, -1).entries()) {
    const cheaper = RACING_TIPSTERS[index + 1]?.id ?? "";
    const lead =
      ((returns.get(dearer.id) ?? 0) - (returns.get(cheaper) ?? 0)) / races;

    assert.ok(lead > 0.1, `${dearer.id} over ${cheaper} ${lead}`);
  }

  // The chairman hits clearly more often than anyone, first and placed.
  for (const tipster of RACING_TIPSTERS.slice(1)) {
    for (const hits of [wins, places]) {
      const lead =
        (100 * ((hits.get("chairman") ?? 0) - (hits.get(tipster.id) ?? 0))) /
        races;

      assert.ok(lead > 4, `chairman over ${tipster.id} ${lead}`);
    }
  }

  // The manager beats backing the favorite; the regular does not.
  const favoriteRate = (100 * favoriteWins) / races;

  assert.ok((getRacingTipster("excel")?.winRate ?? 0) > favoriteRate + 5);
  assert.ok((getRacingTipster("dream")?.winRate ?? 0) < favoriteRate);
});

// A card, a seed and its result, as a race on a device runs them.
function runRace(raceNo: number, seedText: string) {
  const card = buildRacingCard(raceNo);
  const seed = createHash("sha256").update(seedText).digest("hex");
  const final = drawRacingCardRaceResult({
    seed,
    distanceM: card.distanceM,
    entries: card.entries.map((entry) => ({
      raceEntryId: String(entry.number),
      number: entry.number,
      strength: entry.winProbability,
    })),
  });

  return {
    card,
    seed,
    finishOrder: final
      .slice()
      .sort((left, right) => left.finalRank - right.finalRank)
      .map((entry) => Number(entry.raceEntryId)),
  };
}
