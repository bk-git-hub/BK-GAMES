"use client";

import {
  memo,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ChevronRight, Home, X } from "lucide-react";
import {
  getRacingCardOddsNumerator,
  type RacingCardOddsBoard,
  type RacingCardPace,
} from "@bk-games/shared/src/racing-card";
import { getRacingDistanceBand } from "@bk-games/shared/src/racing-form";
import {
  RACING_LOCAL_COUNTDOWN_MS,
  RacingLocalError,
  buildRacingLocalOddsBoard,
  getRacingLocalDate,
  type RacingLocalBetHistorySnapshot,
  type RacingLocalCardView,
  type RacingLocalCountdown,
  type RacingLocalErrorCode,
  type RacingLocalRaceTip,
  type RacingLocalStateResponse,
  type RacingLocalTipsterView,
} from "@bk-games/shared/src/racing-local";
import type {
  RacingSoloConfig,
  RacingSoloRacePhase,
  RacingSoloViewer,
} from "@bk-games/shared/src/racing-solo";
import type { RacingRunningStyle } from "@bk-games/shared/src/racing-stable";
import {
  RACING_ODDS_DENOMINATOR,
  calculateRacingPayoutAmount,
} from "@bk-games/shared/src/racing-tickets";
import {
  RACING_TIP_BET_TYPES,
  getRacingTipSelection,
  getRacingTipster,
  isRacingTipHit,
  type RacingTipsterId,
} from "@bk-games/shared/src/racing-tipsters";
import type {
  RacingBetHistoryStatus,
  RacingBetType,
  RacingHorseSnapshot,
  RacingRaceEntrySnapshot,
  RacingSettledRaceSnapshot,
} from "@bk-games/shared/src/socket-events";

import {
  buyLocalDerbyTip,
  claimLocalDerbyDailyReward,
  getLocalDerbyDailyReward,
  listLocalDerbyBets,
  listLocalDerbyRaces,
  loadLocalDerbyState,
  startLocalDerbyRace,
  subscribeToLocalDerbyChanges,
  type LocalDerbyDailyReward,
} from "@/lib/bk-derby-local";
import { formatCompactPoints } from "@/lib/compact-points";
import { useOtherHeldWinnings } from "@/lib/use-device-held-winnings";
import {
  createLineupEntries,
  createPointsRun,
  createPracticeRun,
  createRaceCardView,
  getSlipFingerprint,
  getSlipTotal,
  getSoloRunFinishMarks,
  getSoloRunFinishedCount,
  getSoloRunPhase,
  getSoloRunVisibleEntries,
  sampleSoloRunTick,
  toSettledRaceSnapshot,
  toStartTicketRequests,
  type SoloRaceCard,
  type SoloRaceFinishMark,
  type SoloRaceRun,
  type SoloRaceTick,
  type SoloSlipTicket,
} from "./solo-race";
import {
  saveCountdownPreference,
  useCountdownPreference,
} from "./countdown-preference";
import { primeStartBeeps, scheduleStartBeeps } from "./start-beeps";
import { TipsterAvatar } from "./tipster-avatar";
import styles from "./page.module.css";

type AssetHorse = {
  color: string;
  duration: string;
  file: string;
  leader?: boolean;
  offset: string;
};

type DisplayHorse = AssetHorse & {
  isCoasting: boolean;
  lane: number;
  name: string;
  number: number;
  progress: number;
  raceEntryId: string;
  rank: number | null;
  startLaneTop: string;
  startX: string;
};

type BetHorseOption = {
  color: AssetHorse["color"];
  name: string;
  number: number;
};

type RaceResultEntry = {
  color: AssetHorse["color"];
  finishedAtMs: number | null;
  name: string;
  number: number;
  raceEntryId: string;
  rank: number | null;
};

type RaceResultBoard = {
  entries: RaceResultEntry[];
  isComplete: boolean;
  isPractice: boolean;
  raceId: string;
  raceNo: number;
};

type StartCountdownOverlay = {
  isStartCue: boolean;
  label: string;
  value: string;
};

type BetFeedback = {
  // When it was shown; a newer race phase replaces older feedback.
  atMs: number;
  detail: string;
  tone: "pending" | "success" | "error";
  title: string;
};

type RacingTicketOutcomeStatus = "pending" | "won" | "lost" | "rejected";

type RacingTicketSelection = {
  color: AssetHorse["color"];
  name: string;
  number: number;
  raceEntryId: string;
};

type RacingTicketItem = {
  amount: number | null;
  betId: string;
  betType: RacingBetType;
  createdAt: string;
  // The odds the ticket was sold at; null for tickets from before race cards.
  oddsNumerator: number | null;
  payoutAmount: number | null;
  raceId: string;
  raceNo: number;
  selections: RacingTicketSelection[];
  serverStatus: RacingBetHistoryStatus;
};

type RacingTicketResultEntry = {
  color: AssetHorse["color"];
  finalRank: number;
  number: number;
  raceEntryId: string;
};

type RacingTicketHistoryItem = RacingTicketItem & {
  outcomeDetail: string;
  outcomeStatus: RacingTicketOutcomeStatus;
  projectedReturn: number | null;
  resultOrder: RacingTicketResultEntry[];
};

type HistoryStatus = "idle" | "loading" | "ready" | "error";

type RaceHistoryViewState = {
  errorMessage: string | null;
  races: RacingSettledRaceSnapshot[];
  status: HistoryStatus;
};

type BetHistoryViewState = {
  bets: RacingLocalBetHistorySnapshot[];
  errorMessage: string | null;
  status: HistoryStatus;
};

type RacingBetTypeConfig = {
  description: string;
  label: string;
  ordered: boolean;
  requiredSelections: number;
  shortLabel: string;
  type: RacingBetType;
};

// What the track shows: the lineup waiting for a start, or a race.
type DerbyTrackPhase = "BETTING" | "LOCKING_BETS" | "RUNNING" | "SETTLED";

type DerbyRaceView = {
  entries: RacingRaceEntrySnapshot[];
  isPractice: boolean;
  raceId: string;
  raceNo: number;
};

type DerbyTrackView = {
  // How long the race's countdown runs; null while the lineup waits.
  countdownMs: number | null;
  phase: DerbyTrackPhase;
  race: DerbyRaceView;
  // On this browser's clock; null while the lineup waits.
  startMs: number | null;
};

type SoloRuns = {
  current: SoloRaceRun | null;
};

type SoloPointsRuns = {
  last: SoloRaceRun | null;
  previousRaceId: string | null;
};

type LoadStatus = "loading" | "ready" | "error";

type StartRaceOutcome =
  | { ok: true; kind: "points"; replayed: boolean }
  | { ok: true; kind: "practice" }
  | { ok: true; kind: "cancelled" }
  | { ok: false; code: RacingLocalErrorCode; message: string };

type DailyRewardOutcome =
  | { ok: true; claimed: boolean; amount: string }
  | { ok: false };

type BuyTipOutcome =
  | { ok: true; replayed: boolean; walletBalance: string }
  | { ok: false; code: RacingLocalErrorCode; message: string };

// The next race's card and tipsters, as the device last gave them.
type LoadedRaceCard = {
  card: RacingLocalCardView;
  horses: RacingHorseSnapshot[];
  tipsters: RacingLocalTipsterView[];
};

// The picks the player bought for a race on screen; the finish order only
// once its horses have crossed the line.
type BoughtTipsView = {
  raceNo: number;
  tips: RacingLocalRaceTip[];
  names: Map<number, string>;
  finishOrder: number[] | null;
};

const activeClockMs = 100;
const idleClockMs = 1_000;
const raceHistoryLimit = 8;
const betHistoryLimit = 20;
const noHorses: RacingHorseSnapshot[] = [];
const noTipsters: RacingLocalTipsterView[] = [];
// How long START stays on the track once the gates open.
const startCountdownHoldMs = 1_400;
// The soundtrack's intro runs 14 seconds before the race theme. Over the
// standard countdown it plays at 1.4x, so the theme lands on the start. The
// quick countdown has start beeps instead, and the soundtrack comes in at the
// theme. Either way the race plays at 1.2x.
const raceBgmLeadMs = 14_000;
const raceBgmIntroRate = raceBgmLeadMs / RACING_LOCAL_COUNTDOWN_MS.standard;
const raceBgmRaceRate = 1.2;
const raceBgmSyncDriftSeconds = 0.7;
const raceBgmVolume = 0.58;
const raceBgmSrc = "/racing/audio/william-tell-overture-remix.mp3";
const worldScale = 7.2;
const trackStartPercent = 1.2;
const trackFinishPercent = 91.5;
const runnerFinishNoseOffsetPx = 185;
const postFinishTrackOvershootRatio = 0.075;
const maxVisualRaceProgress = 1 + postFinishTrackOvershootRatio;
const postFinishCoastDurationMs = 2_400;
const maxCameraTranslatePercent = ((worldScale - 1) / worldScale) * 100;
const leaderViewportAnchorPercent = 50 / worldScale;
const startLaneTops = [
  "31%",
  "39.5%",
  "48%",
  "56.5%",
  "65%",
  "73.5%",
  "82%",
  "90.5%",
];
const defaultRacingBetType: RacingBetType = "WIN";
const quickStakeAmounts = [100, 500, 1_000, 5_000] as const;
const countdownOptions: {
  countdown: RacingLocalCountdown;
  detail: string;
  label: string;
}[] = [
  {
    countdown: "standard",
    detail: "기본",
    label: `${RACING_LOCAL_COUNTDOWN_MS.standard / 1_000}초`,
  },
  {
    countdown: "quick",
    detail: "빠른 출발",
    label: `${RACING_LOCAL_COUNTDOWN_MS.quick / 1_000}초`,
  },
];
const idleRaceHistory: RaceHistoryViewState = {
  errorMessage: null,
  races: [],
  status: "idle",
};
const idleBetHistory: BetHistoryViewState = {
  bets: [],
  errorMessage: null,
  status: "idle",
};

const racingBetTypeConfigs: RacingBetTypeConfig[] = [
  {
    description: "1등",
    label: "단승",
    ordered: true,
    requiredSelections: 1,
    shortLabel: "WIN",
    type: "WIN",
  },
  {
    description: "2등 이내",
    label: "연승",
    ordered: false,
    requiredSelections: 1,
    shortLabel: "PLC",
    type: "PLACE",
  },
  {
    description: "1등-2등 조합",
    label: "복승",
    ordered: false,
    requiredSelections: 2,
    shortLabel: "QNL",
    type: "QUINELLA",
  },
  {
    description: "1등-2등 순서",
    label: "쌍승",
    ordered: true,
    requiredSelections: 2,
    shortLabel: "EXA",
    type: "EXACTA",
  },
  {
    description: "3등 내 2두",
    label: "복연승",
    ordered: false,
    requiredSelections: 2,
    shortLabel: "QPL",
    type: "QUINELLA_PLACE",
  },
  {
    description: "1등-3등 조합",
    label: "삼복승",
    ordered: false,
    requiredSelections: 3,
    shortLabel: "TRI",
    type: "TRIO",
  },
  {
    description: "1등-3등 순서",
    label: "삼쌍승",
    ordered: true,
    requiredSelections: 3,
    shortLabel: "TRF",
    type: "TRIFECTA",
  },
];

const runningStyleLabels: Record<
  RacingRunningStyle,
  { label: string; detail: string }
> = {
  FRONT: { label: "도주", detail: "출발부터 앞에서 끌고 갑니다." },
  STALKER: { label: "선행", detail: "선두 바로 뒤에서 기회를 봅니다." },
  MIDPACK: { label: "선입", detail: "무리 가운데서 힘을 아꼈다가 나섭니다." },
  CLOSER: { label: "추입", detail: "뒤에서 따라가다 막판에 몰아칩니다." },
};

const paceLabels: Record<RacingCardPace, { label: string; detail: string }> = {
  SLOW: {
    label: "페이스 느림",
    detail: "도주마가 없어 선행마가 흐름을 쥡니다.",
  },
  EVEN: {
    label: "페이스 보통",
    detail: "도주마 한 마리가 편하게 앞에 섭니다.",
  },
  FAST: {
    label: "페이스 빠름",
    detail: "도주마끼리 다퉈 뒤에서 오는 말에게 기회가 옵니다.",
  },
};

const distanceBandLabels = ["단거리", "중거리", "장거리"] as const;

const assetHorses: AssetHorse[] = [
  {
    color: "red",
    duration: "4.2s",
    file: "/racing/generated-reference-style/horse-01-red-gallop-7f.png",
    leader: true,
    offset: "-2.7s",
  },
  {
    color: "orange",
    duration: "4.35s",
    file: "/racing/generated-reference-style/horse-02-orange-gallop-7f.png",
    offset: "-2.2s",
  },
  {
    color: "blue",
    duration: "4.5s",
    file: "/racing/generated-reference-style/horse-03-blue-gallop-7f.png",
    offset: "-1.75s",
  },
  {
    color: "yellow",
    duration: "4.65s",
    file: "/racing/generated-reference-style/horse-04-yellow-gallop-7f.png",
    offset: "-1.25s",
  },
  {
    color: "purple",
    duration: "4.85s",
    file: "/racing/generated-reference-style/horse-05-purple-gallop-7f.png",
    offset: "-0.75s",
  },
  {
    color: "green",
    duration: "5.05s",
    file: "/racing/generated-reference-style/horse-06-green-gallop-7f.png",
    offset: "-0.3s",
  },
];

export function BkDerbyClient() {
  const router = useRouter();
  const solo = useSoloRacing();
  const otherHeld = useOtherHeldWinnings("racing");
  const { clockMs, config, runs, viewer } = solo;
  const hasWallet = viewer !== null;
  const run = runs.current;
  const runPhase = run ? getSoloRunPhase(run, clockMs) : null;
  const isRaceActive = runPhase === "COUNTDOWN" || runPhase === "RUNNING";
  const isRunFinished = run !== null && clockMs >= run.timeline.finishMs;
  const finishedCount = run ? getSoloRunFinishedCount(run, clockMs) : 0;
  const lastPointsRun = solo.pointsRuns.last;
  const finishedPointsRaceId =
    lastPointsRun && clockMs >= lastPointsRun.timeline.finishMs
      ? lastPointsRun.raceId
      : solo.pointsRuns.previousRaceId;
  const historyRefreshKey = `${finishedPointsRaceId ?? "-"}:${solo.historyVersion}`;
  const raceHistory = useSoloRaceHistory(
    hasWallet,
    solo.isStateFresh,
    historyRefreshKey,
  );
  const betHistory = useSoloBetHistory(
    hasWallet,
    solo.isStateFresh,
    historyRefreshKey,
  );
  const [trackWidthPx, setTrackWidthPx] = useState(0);
  const [isBgmBlocked, setIsBgmBlocked] = useState(false);
  const [isBgmPlaying, setIsBgmPlaying] = useState(false);
  const [isBgmUnlocked, setIsBgmUnlocked] = useState(false);
  const [selectedBetType, setSelectedBetType] =
    useState<RacingBetType>(defaultRacingBetType);
  const [selectedBetNumbers, setSelectedBetNumbers] = useState<number[]>([]);
  const [betAmount, setBetAmount] = useState("100");
  const [betFeedback, setBetFeedback] = useState<BetFeedback | null>(null);
  const [slip, setSlip] = useState<SoloSlipTicket[]>([]);
  const countdown = useCountdownPreference();
  const bgmRef = useRef<HTMLAudioElement | null>(null);
  const bgmRaceIdRef = useRef<string | null>(null);
  const bgmTargetSecondsRef = useRef<number | null>(null);
  const bgmShouldPlayRef = useRef(false);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const lineup = useMemo(() => createLineupEntries(solo.horses), [solo.horses]);
  const visibleRunEntries = useMemo(
    () => (run ? getSoloRunVisibleEntries(run, finishedCount) : null),
    [finishedCount, run],
  );
  const finishMarks = useMemo(
    () => (run ? getSoloRunFinishMarks(run, finishedCount) : []),
    [finishedCount, run],
  );
  // Tickets are picked from one race's card. Once another race has used it,
  // they no longer apply; they leave the slip at its next change.
  const slipRaceNo = solo.nextRaceNo;
  const activeSlip = useMemo(
    () => slip.filter((ticket) => ticket.raceNo === slipRaceNo),
    [slip, slipRaceNo],
  );
  const droppedSlipCount = slip.length - activeSlip.length;
  const nextIsPractice = !hasWallet || activeSlip.length === 0;
  const nextRaceNo = nextIsPractice ? solo.nextPracticeNo : solo.nextRaceNo;
  const trackView = useMemo(
    () =>
      buildTrackView({
        lineup,
        nextIsPractice,
        nextRaceNo,
        run,
        runPhase,
        visibleRunEntries,
      }),
    [lineup, nextIsPractice, nextRaceNo, run, runPhase, visibleRunEntries],
  );
  const currentRaceId = trackView.race.raceId;
  const displayTick = useMemo(
    () =>
      run && (runPhase === "RUNNING" || runPhase === "RESULT")
        ? sampleSoloRunTick(run, clockMs)
        : null,
    [clockMs, run, runPhase],
  );
  // The board fills in as horses cross the line and stays through the result;
  // it is gone once the race leaves the screen, so it never covers the gate.
  const visibleResultBoard = useMemo(
    () => buildRaceResultBoard(trackView, finishMarks),
    [finishMarks, trackView],
  );
  const displayHorses = useMemo(
    () => buildDisplayHorses(trackView, displayTick, clockMs, finishMarks),
    [clockMs, displayTick, finishMarks, trackView],
  );
  const isRaceRunning = trackView.phase === "RUNNING";
  const leaderHorse = getLeaderHorse(displayHorses);
  const cameraTranslatePercent = getCameraTranslatePercent(
    leaderHorse?.progress ?? 0,
  );
  const progressHorses = useMemo(
    () => [...displayHorses].sort((left, right) => left.number - right.number),
    [displayHorses],
  );
  // The card of the race on the track, or of the next race while the gate
  // waits.
  const shownCard =
    (run && trackView.race.raceId === run.raceId ? run.card : null) ??
    solo.cardView;
  // The picks bought for the last points race stay up until the next one,
  // and show whether they hit once its horses cross the line.
  const boughtTips = useMemo<BoughtTipsView | null>(() => {
    if (!lastPointsRun || lastPointsRun.boughtTips.length === 0) {
      return null;
    }

    return {
      raceNo: lastPointsRun.raceNo,
      tips: lastPointsRun.boughtTips,
      names: new Map(
        lastPointsRun.entries.map((entry) => [entry.number, entry.name]),
      ),
      finishOrder:
        finishedPointsRaceId === lastPointsRun.raceId
          ? [...lastPointsRun.entries]
              .sort((left, right) => left.finalRank - right.finalRank)
              .map((entry) => entry.number)
          : null,
    };
  }, [finishedPointsRaceId, lastPointsRun]);
  const bettingHorses = useMemo<BetHorseOption[]>(
    () =>
      lineup.map((entry) => ({
        color: getHistoryHorseColor(entry.number),
        name: entry.name,
        number: entry.number,
      })),
    [lineup],
  );
  const horseNames = useMemo(
    () => new Map(lineup.map((entry) => [entry.number, entry.name])),
    [lineup],
  );
  const availableBetTypeConfigs = useMemo(
    () => getAvailableBetTypeConfigs(config?.betTypes ?? null),
    [config],
  );
  const effectiveBetType = availableBetTypeConfigs.some(
    (betTypeConfig) => betTypeConfig.type === selectedBetType,
  )
    ? selectedBetType
    : (availableBetTypeConfigs[0]?.type ?? defaultRacingBetType);
  const activeBetTypeConfig = getRacingBetTypeConfig(effectiveBetType);
  const lineupNumbers = useMemo(
    () => new Set(lineup.map((entry) => entry.number)),
    [lineup],
  );
  const activeSelectedNumbers = selectedBetNumbers
    .filter((entryNumber) => lineupNumbers.has(entryNumber))
    .slice(0, activeBetTypeConfig.requiredSelections);
  const statusLabel = getStatusLabel(trackView);
  const statusDetail =
    (trackView.phase === "RUNNING"
      ? getFinishOrderText(visibleResultBoard)
      : null) ?? getStatusDetail(trackView, displayTick);
  const trackNotice =
    run && !run.frames && runPhase !== "DONE"
      ? "이 화면의 재생이 정산 결과와 달라 결과만 표시합니다. 새로고침하면 최신 화면으로 볼 수 있습니다."
      : null;
  const worldLayerClassName = `${styles.worldLayer} ${styles.liveWorldLayer}`;
  const startCountdownOverlay = getStartCountdownOverlay(trackView, clockMs);
  const raceTimerText = getTimerText(trackView, clockMs);
  const raceTimerLabel = getTimerLabel(trackView);
  const racePhaseValue = getRacePhaseValue(trackView, clockMs);
  // A race settles when it starts; the wallet shows the payout only once the
  // horses cross the line on screen. Other games' winnings stay out of it
  // too until their screens show them.
  const pendingPayout =
    run?.kind === "points" && !isRunFinished ? run.payoutTotal : 0;
  const otherHeldAmount =
    otherHeld === null
      ? null
      : parseNonNegativePointAmountText(otherHeld.amount);
  // Claimable again once the Korea-time date turns over.
  const canClaimDailyReward =
    solo.dailyReward !== null &&
    (!solo.dailyReward.claimedToday ||
      solo.dailyReward.date !== getRacingLocalDate(clockMs));
  const walletBalanceAmount = parseNonNegativePointAmountText(
    solo.walletBalance,
  );
  const displayedWalletBalance =
    walletBalanceAmount === null || otherHeldAmount === null
      ? null
      : Math.max(0, walletBalanceAmount - pendingPayout - otherHeldAmount);
  const slipTotal = getSlipTotal(activeSlip);
  const displayedRaceHistory = useDisplayedRaceHistory({
    currentRun: run,
    isRunFinished,
    practiceRuns: solo.practiceRuns,
    serverHistory: raceHistory,
  });
  const ticketHistory = useMemo(
    () =>
      buildSoloTicketHistory({
        bets: betHistory.bets,
        isRunFinished,
        races: raceHistory.races,
        run,
      }),
    [betHistory.bets, isRunFinished, raceHistory.races, run],
  );
  const addTicketValidationReason = getAddTicketValidation({
    amountText: betAmount,
    hasWallet,
    isStartPending: solo.isStartPending,
    limits: config?.bettingLimits ?? null,
    maxTickets: config?.maxTicketsPerRace ?? 0,
    selectedCount: activeSelectedNumbers.length,
    slipLength: activeSlip.length,
    typeConfig: activeBetTypeConfig,
  });
  const startValidationReason = getStartValidation({
    isRaceActive,
    isReady:
      solo.loadStatus === "ready" && solo.isStateFresh && lineup.length > 0,
    isStartPending: solo.isStartPending,
    slipTotal,
    walletBalance: displayedWalletBalance,
  });
  const runFeedback = getRunFeedback(run, runPhase);
  const visibleFeedback =
    runFeedback &&
    (!betFeedback || betFeedback.atMs < runFeedback.atMs)
      ? runFeedback
      : betFeedback;
  const feedbackHint = hasWallet
    ? isRaceActive
      ? "경주가 끝나면 다음 경주를 출발할 수 있습니다. 다음 경주 마권은 지금 담아 둘 수 있습니다."
      : activeSlip.length > 0
        ? "출발을 누르면 담은 마권이 한 번에 발권되고 경주가 시작됩니다."
        : (addTicketValidationReason ??
          "마권을 담지 않고 출발하면 연습 경주가 시작됩니다.")
    : "연습 출발을 누르면 포인트 없이 바로 경주가 시작됩니다.";
  const shouldRaceBgmPlay = shouldPlayRaceBgm(trackView, clockMs);
  const raceBgmTargetSeconds = getRaceBgmTargetSeconds(
    trackView,
    clockMs,
    shouldRaceBgmPlay,
  );
  const raceBgmRate = getRaceBgmRate(trackView, clockMs);
  // Kept through the run, so the last beep is not cut as the gates open.
  const startBeepsAtMs =
    isQuickCountdown(trackView) &&
    (trackView.phase === "LOCKING_BETS" || trackView.phase === "RUNNING")
      ? trackView.startMs
      : null;
  const bgmButtonLabel = isBgmPlaying
    ? "BGM playing"
    : isBgmBlocked
      ? "Enable BGM"
      : isBgmUnlocked
        ? "BGM ready"
        : "Prime BGM";

  useEffect(() => {
    bgmTargetSecondsRef.current = raceBgmTargetSeconds;
  }, [raceBgmTargetSeconds]);

  useEffect(() => {
    bgmShouldPlayRef.current = shouldRaceBgmPlay;
  }, [shouldRaceBgmPlay]);

  useEffect(() => {
    const audio = bgmRef.current;

    if (!audio) {
      return;
    }

    // Faster, at the track's own pitch.
    audio.preservesPitch = true;

    const handlePlay = () => {
      setIsBgmPlaying(true);
    };
    const handlePause = () => {
      setIsBgmPlaying(false);
    };

    audio.addEventListener("play", handlePlay);
    audio.addEventListener("pause", handlePause);
    audio.addEventListener("ended", handlePause);

    return () => {
      audio.removeEventListener("play", handlePlay);
      audio.removeEventListener("pause", handlePause);
      audio.removeEventListener("ended", handlePause);
    };
  }, []);

  useEffect(() => {
    const audio = bgmRef.current;

    if (!audio) {
      return;
    }

    // The default rate survives a reload of the media, which resets
    // playbackRate to it.
    audio.defaultPlaybackRate = raceBgmRate;
    audio.playbackRate = raceBgmRate;
  }, [raceBgmRate]);

  useEffect(() => {
    if (startBeepsAtMs === null) {
      return;
    }

    return scheduleStartBeeps(startBeepsAtMs);
  }, [startBeepsAtMs]);

  useEffect(() => {
    const audio = bgmRef.current;

    if (!audio) {
      return;
    }

    audio.loop = true;
    audio.volume = raceBgmVolume;

    if (!shouldRaceBgmPlay) {
      audio.pause();
      audio.currentTime = 0;
      bgmRaceIdRef.current = null;
      bgmTargetSecondsRef.current = null;
      return;
    }

    let isCancelled = false;

    if (bgmRaceIdRef.current !== currentRaceId) {
      bgmRaceIdRef.current = currentRaceId;
      syncRaceBgmPlaybackTime(audio, bgmTargetSecondsRef.current ?? 0, true);
    } else {
      syncRaceBgmPlaybackTime(audio, bgmTargetSecondsRef.current ?? 0, false);
    }

    if (audio.paused) {
      void audio
        .play()
        .then(() => {
          if (isCancelled) {
            return;
          }

          setIsBgmBlocked(false);
          setIsBgmUnlocked(true);
        })
        .catch(() => {
          if (isCancelled) {
            return;
          }

          setIsBgmBlocked(true);
          setIsBgmPlaying(false);
        });
    }

    return () => {
      isCancelled = true;
    };
  }, [currentRaceId, shouldRaceBgmPlay]);

  useEffect(() => {
    const audio = bgmRef.current;

    if (
      !audio ||
      !shouldRaceBgmPlay ||
      raceBgmTargetSeconds === null ||
      audio.paused
    ) {
      return;
    }

    syncRaceBgmPlaybackTime(audio, raceBgmTargetSeconds, false);
  }, [raceBgmTargetSeconds, shouldRaceBgmPlay]);

  useEffect(() => {
    const trackNode = trackRef.current;

    if (!trackNode) {
      return;
    }

    const updateTrackWidth = () => {
      setTrackWidthPx(Math.round(trackNode.getBoundingClientRect().width));
    };
    const resizeObserver =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(updateTrackWidth);

    updateTrackWidth();
    resizeObserver?.observe(trackNode);
    window.addEventListener("resize", updateTrackWidth);

    return () => {
      resizeObserver?.disconnect();
      window.removeEventListener("resize", updateTrackWidth);
    };
  }, []);

  const handleBgmEnable = async () => {
    const audio = bgmRef.current;

    if (!audio) {
      return;
    }

    audio.loop = true;
    audio.volume = raceBgmVolume;

    try {
      if (shouldRaceBgmPlay) {
        if (bgmRaceIdRef.current !== currentRaceId) {
          bgmRaceIdRef.current = currentRaceId;
        }

        syncRaceBgmPlaybackTime(audio, bgmTargetSecondsRef.current ?? 0, true);
        await audio.play();
        setIsBgmPlaying(true);
      } else {
        audio.muted = true;
        await audio.play();
        audio.pause();
        audio.currentTime = 0;
        audio.muted = false;
        setIsBgmPlaying(false);
      }

      setIsBgmBlocked(false);
      setIsBgmUnlocked(true);
    } catch {
      audio.muted = false;
      setIsBgmBlocked(true);
      setIsBgmPlaying(false);
    }
  };

  // Pressing start is a user gesture: unlock the soundtrack now so it can
  // play when the countdown begins, which may be after the start request.
  const primeRaceBgm = () => {
    const audio = bgmRef.current;

    if (!audio || isBgmUnlocked || !audio.paused) {
      return;
    }

    audio.muted = true;
    void audio
      .play()
      .then(() => {
        audio.muted = false;

        if (!bgmShouldPlayRef.current) {
          audio.pause();
          audio.currentTime = 0;
        }

        setIsBgmBlocked(false);
        setIsBgmUnlocked(true);
      })
      .catch(() => {
        audio.muted = false;
      });
  };

  const showFeedback = (feedback: Omit<BetFeedback, "atMs">) => {
    setBetFeedback({ ...feedback, atMs: Date.now() });
  };

  const handleSelectBetType = (nextBetType: RacingBetType) => {
    setSelectedBetType(nextBetType);
    setSelectedBetNumbers([]);
    setBetFeedback(null);
  };

  const handleToggleBetEntry = (entryNumber: number) => {
    setSelectedBetNumbers((current) => {
      if (current.includes(entryNumber)) {
        return current.filter((selected) => selected !== entryNumber);
      }

      if (current.length >= activeBetTypeConfig.requiredSelections) {
        return [...current.slice(1), entryNumber];
      }

      return [...current, entryNumber];
    });
    setBetFeedback(null);
  };

  const handleClearSelections = () => {
    setSelectedBetNumbers([]);
    setBetFeedback(null);
  };

  const handleSetStake = (amount: number) => {
    setBetAmount(amount.toString());
    setBetFeedback(null);
  };

  const handleAddStake = (amount: number) => {
    setBetAmount((currentAmount) => {
      const currentPointAmount = parsePointAmountText(currentAmount) ?? 0;
      const maxBet = parsePointAmountText(config?.bettingLimits.maxBet);
      const nextAmount = currentPointAmount + amount;

      return Math.min(nextAmount, maxBet ?? nextAmount).toString();
    });
    setBetFeedback(null);
  };

  const handleBetAmountChange = (nextAmount: string) => {
    setBetAmount(nextAmount.replace(/[^\d]/g, ""));
    setBetFeedback(null);
  };

  const handleAddTicket = () => {
    const amount = parsePointAmountText(betAmount);

    if (addTicketValidationReason || amount === null) {
      return;
    }

    setSlip((current) => [
      ...current.filter((ticket) => ticket.raceNo === slipRaceNo),
      {
        amount,
        betType: effectiveBetType,
        entryNumbers: activeSelectedNumbers,
        id: createRandomHex(8),
        raceNo: slipRaceNo,
      },
    ]);
    setSelectedBetNumbers([]);
    showFeedback({
      detail: `${activeBetTypeConfig.label} ${formatEntryNumbers(
        activeSelectedNumbers,
        activeBetTypeConfig.ordered,
      )} · ${formatCompactPoints(amount)}P`,
      title: "마권 추가",
      tone: "success",
    });
  };

  const handleRemoveTicket = (ticketId: string) => {
    setSlip((current) =>
      current.filter(
        (ticket) => ticket.id !== ticketId && ticket.raceNo === slipRaceNo,
      ),
    );
    setBetFeedback(null);
  };

  const handleClearSlip = () => {
    setSlip([]);
    setBetFeedback(null);
  };

  const handleBuyTip = async (tipsterId: RacingTipsterId) => {
    const tipster = solo.tipsters.find((entry) => entry.id === tipsterId);

    if (!tipster || !solo.card || solo.pendingTipsterId) {
      return;
    }

    showFeedback({
      detail: `${tipster.name}에게 ${formatPointText(tipster.price)}P를 내는 중입니다.`,
      title: "픽 구매",
      tone: "pending",
    });

    const outcome = await solo.buyTip(tipsterId, solo.card.raceNo);

    if (!outcome.ok) {
      showFeedback({
        detail: outcome.message,
        title:
          outcome.code === "INSUFFICIENT_BALANCE"
            ? "포인트 부족"
            : "픽 구매 실패",
        tone: "error",
      });
      return;
    }

    showFeedback({
      detail: outcome.replayed
        ? "이미 산 픽입니다. 포인트는 다시 나가지 않았습니다."
        : `${tipster.epithet} ${tipster.name}의 예상 1·2·3등이 열렸습니다.`,
      title: "픽 도착",
      tone: "success",
    });
  };

  const handleApplyTip = (entryNumbers: number[]) => {
    const selection = getRacingTipSelection(
      entryNumbers,
      effectiveBetType,
    ).filter((entryNumber) => lineupNumbers.has(entryNumber));

    if (selection.length === 0) {
      return;
    }

    setSelectedBetNumbers(selection);
    showFeedback({
      detail: `${activeBetTypeConfig.label} ${formatEntryNumbers(
        selection,
        activeBetTypeConfig.ordered,
      )} · 금액을 정하고 마권에 담아 주세요.`,
      title: "픽대로 골랐습니다",
      tone: "success",
    });
  };

  const handleClaimDailyReward = async () => {
    const outcome = await solo.claimDailyReward();

    if (!outcome.ok) {
      showFeedback({
        detail: "잠시 후 다시 시도해 주세요.",
        title: "포인트 받기 실패",
        tone: "error",
      });
      return;
    }

    showFeedback(
      outcome.claimed
        ? {
            detail: `+${formatPointText(outcome.amount)}P가 지갑에 들어왔습니다.`,
            title: "오늘의 포인트",
            tone: "success",
          }
        : {
            detail: "내일 다시 받을 수 있습니다.",
            title: "오늘은 이미 받았습니다",
            tone: "pending",
          },
    );
  };

  // On a phone the track sits above the ticket window: once a race is set to
  // go, bring the track into view so its countdown and start can be seen.
  const revealTrack = () => {
    const track = trackRef.current;

    if (!track) {
      return;
    }

    const box = track.getBoundingClientRect();

    if (box.top < 0 || box.bottom > window.innerHeight) {
      track.scrollIntoView({
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "auto"
          : "smooth",
        block: "start",
      });
    }
  };

  const handleStartRace = async () => {
    if (startValidationReason) {
      return;
    }

    primeRaceBgm();

    if (countdown === "quick") {
      primeStartBeeps();
    }

    if (!hasWallet || activeSlip.length === 0) {
      const outcome = solo.startPracticeRace(countdown);

      if (outcome.ok) {
        setBetFeedback(null);
        revealTrack();
      } else {
        showFeedback({
          detail: outcome.message,
          title: "연습 경주",
          tone: "error",
        });
      }

      return;
    }

    showFeedback({
      detail: `${activeSlip.length}장 · ${formatCompactPoints(slipTotal)}P 발권 중입니다.`,
      title: "출발 준비",
      tone: "pending",
    });

    const outcome = await solo.startPointsRace(
      activeSlip,
      slipRaceNo,
      countdown,
    );

    if (!outcome.ok) {
      showFeedback({
        detail: outcome.message,
        title: getStartErrorTitle(outcome.code),
        tone: "error",
      });
      return;
    }

    if (outcome.kind === "cancelled") {
      showFeedback({
        detail: "경주가 성립하지 않아 마권 금액을 모두 돌려드렸습니다.",
        title: "경주 취소",
        tone: "error",
      });
      return;
    }

    setSlip([]);
    setSelectedBetNumbers([]);
    setBetFeedback(null);
    revealTrack();
  };

  return (
    <main className={styles.page}>
      <section className={styles.shell} aria-labelledby="derby-title">
        <header className={styles.header}>
          <div className={styles.brand}>
            <span className={styles.brandMark}>BK</span>
            <div>
              <h1 id="derby-title">BK Derby</h1>
              <p>원할 때 출발하는 싱글 레이스와 마권 발권</p>
            </div>
          </div>
          <nav className={styles.headerActions} aria-label="BK Derby navigation">
            <button
              aria-label="Go back"
              className={styles.navButton}
              onClick={() => router.back()}
              type="button"
            >
              <ArrowLeft aria-hidden="true" size={16} />
              Back
            </button>
            <Link className={styles.navButton} href="/" aria-label="Go home">
              <Home aria-hidden="true" size={16} />
              Home
            </Link>
          </nav>
        </header>

        {solo.loadStatus !== "ready" ? (
          <div
            aria-busy={solo.loadStatus === "loading"}
            className={styles.connectionLoader}
            role="status"
          >
            {solo.loadStatus === "loading" ? (
              <span aria-hidden="true" className={styles.connectionSpinner} />
            ) : null}
            <div className={styles.connectionLoaderCopy}>
              <strong>
                {solo.loadStatus === "loading"
                  ? "경주 정보를 불러오는 중"
                  : "경주 정보를 불러오지 못했습니다"}
              </strong>
              <span>
                {solo.loadStatus === "loading"
                  ? "트랙과 출전마를 준비하고 있습니다."
                  : "이 기기의 저장 공간을 읽지 못했습니다. 다시 시도해 주세요."}
              </span>
              {solo.loadStatus === "error" ? (
                <button
                  className={styles.connectionRetry}
                  onClick={() => {
                    void solo.reload();
                  }}
                  type="button"
                >
                  다시 시도
                </button>
              ) : null}
            </div>
          </div>
        ) : null}

        <div
          aria-hidden={solo.loadStatus !== "ready"}
          className={styles.raceFrame}
          hidden={solo.loadStatus !== "ready"}
        >
          <div className={`${styles.track} ${styles.trackWithBetting}`}>
            <div className={styles.raceColumn}>
              <div
                className={styles.raceViewport}
                aria-label="BK Derby race track"
                ref={trackRef}
              >
                <div
                  className={worldLayerClassName}
                  style={
                    {
                      "--camera-duration": leaderHorse?.duration ?? "4.2s",
                      "--camera-offset": leaderHorse?.offset ?? "-2.7s",
                      "--camera-x": `-${cameraTranslatePercent}%`,
                    } as CSSProperties
                  }
                >
                  <div className={styles.cameraTrack} aria-hidden="true">
                    <div className={styles.cameraFinishPost} />
                  </div>
                  <div
                    className={styles.straightLaneOverlay}
                    aria-hidden="true"
                  />
                  <div className={styles.runnerLayer}>
                    {displayHorses.map((horse) => (
                      <Runner
                        horse={horse}
                        isLeader={
                          leaderHorse?.raceEntryId === horse.raceEntryId
                        }
                        isRaceRunning={isRaceRunning}
                        key={horse.raceEntryId}
                        trackWidthPx={trackWidthPx}
                      />
                    ))}
                  </div>
                </div>
                <audio preload="auto" ref={bgmRef} src={raceBgmSrc} />

                <div className={styles.gameHud} aria-label="Race state">
                  <div className={styles.gameStatus}>
                    <span>{statusLabel}</span>
                    <strong>{statusDetail}</strong>
                    <small>{raceTimerLabel}</small>
                    <em>{raceTimerText}</em>
                    <button
                      aria-label={bgmButtonLabel}
                      aria-pressed={isBgmUnlocked && !isBgmBlocked}
                      className={`${styles.bgmButton} ${
                        isBgmPlaying ? styles.bgmButtonActive : ""
                      } ${isBgmBlocked ? styles.bgmButtonBlocked : ""}`}
                      onClick={() => {
                        void handleBgmEnable();
                      }}
                      type="button"
                    >
                      BGM
                    </button>
                  </div>
                  <div
                    className={styles.raceProgressBoard}
                    aria-label="Race progress"
                  >
                    <div className={styles.progressLabels} aria-hidden="true">
                      <span>START</span>
                      <span>FINISH</span>
                    </div>
                    <div className={styles.progressRail}>
                      {progressHorses.map((horse, index) => (
                        <span
                          aria-label={`${horse.number}번 말 ${formatRank(
                            horse.rank,
                          )} ${Math.round(getRaceProgressPercent(horse.progress))}% 지점`}
                          className={`${styles.progressHorse} ${
                            styles[horse.color]
                          }`}
                          key={horse.raceEntryId}
                          style={getProgressHorseStyle(horse.progress, index)}
                        >
                          {horse.number}
                        </span>
                      ))}
                    </div>
                  </div>
                  {trackNotice ? (
                    <p className={styles.socketError}>{trackNotice}</p>
                  ) : null}
                </div>

                {startCountdownOverlay ? (
                  <div
                    aria-label={`${startCountdownOverlay.label} ${startCountdownOverlay.value}`}
                    aria-live="polite"
                    className={`${styles.startCountdown} ${
                      startCountdownOverlay.isStartCue
                        ? styles.startCountdownGo
                        : ""
                    }`}
                    key={startCountdownOverlay.value}
                  >
                    <span>{startCountdownOverlay.label}</span>
                    <strong>{startCountdownOverlay.value}</strong>
                  </div>
                ) : null}

                {visibleResultBoard ? (
                  <aside
                    className={`${styles.resultBoard} ${
                      visibleResultBoard.isComplete
                        ? ""
                        : styles.resultBoardLive
                    }`}
                    aria-label="Race result"
                  >
                    <div className={styles.resultHeader}>
                      <span>{getRaceLabel(visibleResultBoard)}</span>
                      <strong>
                        {visibleResultBoard.isComplete ? "Result" : "Finishing"}
                      </strong>
                    </div>
                    <ol>
                      {visibleResultBoard.entries.map((entry) => (
                        <li key={entry.raceEntryId}>
                          <span
                            className={`${styles.badge} ${styles[entry.color]}`}
                          >
                            {entry.number}
                          </span>
                          <strong>{formatKoreanRank(entry.rank)}</strong>
                          <time>{formatFinishTime(entry.finishedAtMs)}</time>
                        </li>
                      ))}
                    </ol>
                  </aside>
                ) : null}
              </div>

              <div className={styles.raceHistoryDeck}>
                <RaceCardPanel card={shownCard} />
                <RaceHistoryList
                  emptyText={
                    hasWallet
                      ? "아직 끝난 경주가 없습니다"
                      : "연습 경주 결과가 여기에 표시됩니다"
                  }
                  history={displayedRaceHistory}
                  title={hasWallet ? "My races" : "Practice"}
                />
              </div>
            </div>

            <div className={styles.betColumn}>
              <RacingBettingPanel
                addTicketValidationReason={addTicketValidationReason}
                canClaimDailyReward={canClaimDailyReward}
                dailyRewardAmount={solo.dailyReward?.amount ?? null}
                amount={betAmount}
                availableBetTypes={availableBetTypeConfigs}
                countdown={countdown}
                droppedSlipCount={droppedSlipCount}
                entries={bettingHorses}
                feedback={visibleFeedback}
                feedbackHint={feedbackHint}
                hasWallet={hasWallet}
                isRaceActive={isRaceActive}
                isStartPending={solo.isStartPending}
                limits={config?.bettingLimits ?? null}
                maxTickets={config?.maxTicketsPerRace ?? 0}
                onAddStake={handleAddStake}
                onAddTicket={handleAddTicket}
                onAmountChange={handleBetAmountChange}
                onClearSelections={handleClearSelections}
                onClearSlip={handleClearSlip}
                onCountdownChange={saveCountdownPreference}
                onRemoveTicket={handleRemoveTicket}
                onClaimDailyReward={() => {
                  void handleClaimDailyReward();
                }}
                onSelectBetType={handleSelectBetType}
                onSetStake={handleSetStake}
                onStartRace={() => {
                  void handleStartRace();
                }}
                onToggleEntry={handleToggleBetEntry}
                oddsBoard={solo.oddsBoard}
                phaseLabel={getBettingPhaseLabel(trackView)}
                playerNickname={viewer?.nickname ?? null}
                raceLabel={getRaceLabel({
                  isPractice: nextIsPractice,
                  raceNo: nextRaceNo,
                })}
                selectedBetType={effectiveBetType}
                selectedNumbers={activeSelectedNumbers}
                slip={activeSlip}
                slipTotal={slipTotal}
                startValidationReason={startValidationReason}
                timerText={racePhaseValue}
                walletBalance={displayedWalletBalance}
              />
              <TipsterPanel
                applyLabel={activeBetTypeConfig.label}
                boughtTips={boughtTips}
                canApply={hasWallet && !solo.isStartPending}
                canBuy={hasWallet && solo.isStateFresh}
                horseNames={horseNames}
                onApply={handleApplyTip}
                onBuy={(tipsterId) => {
                  void handleBuyTip(tipsterId);
                }}
                pendingTipsterId={solo.pendingTipsterId}
                raceNo={solo.card?.raceNo ?? null}
                tipsters={solo.tipsters}
                walletBalance={displayedWalletBalance}
              />
              <TicketHistoryPanel
                emptyText={getTicketHistoryEmptyText(
                  hasWallet,
                  betHistory.status,
                  betHistory.errorMessage,
                )}
                ticketHistory={ticketHistory}
              />
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}

const Runner = memo(function Runner({
  horse,
  isLeader,
  isRaceRunning,
  trackWidthPx,
}: {
  horse: DisplayHorse;
  isLeader: boolean;
  isRaceRunning: boolean;
  trackWidthPx: number;
}) {
  const runnerPosition = getRunnerPositionStyle(horse.progress, trackWidthPx);

  return (
    <div
      className={`${styles.runner} ${getRunnerLaneClassName(horse.lane)} ${
        styles.liveRunner
      } ${horse.isCoasting ? styles.coastingRunner : ""} ${
        isLeader ? styles.leaderRunner : ""
      }`}
      style={
        {
          "--duration": horse.duration,
          "--offset": horse.offset,
          "--runner-left": runnerPosition.left,
          "--runner-x": runnerPosition.x,
          zIndex: 30 + horse.lane,
        } as CSSProperties
      }
    >
      <div
        aria-label={`${horse.number}번 말 ${
          horse.isCoasting ? "감속" : isRaceRunning ? "달리기" : "출발 대기"
        } 애니메이션`}
        className={`${styles.sprite} ${
          isRaceRunning
            ? styles.runningSprite
            : horse.isCoasting
              ? styles.coastingSprite
              : styles.pausedSprite
        }`}
        style={
          {
            "--sprite": `url("${horse.file}")`,
          } as CSSProperties
        }
      />
    </div>
  );
});

function RacingBettingPanel({
  addTicketValidationReason,
  amount,
  canClaimDailyReward,
  dailyRewardAmount,
  availableBetTypes,
  countdown,
  droppedSlipCount,
  entries,
  feedback,
  feedbackHint,
  hasWallet,
  isRaceActive,
  isStartPending,
  limits,
  maxTickets,
  onAddStake,
  onAddTicket,
  onAmountChange,
  onClearSelections,
  onClearSlip,
  onCountdownChange,
  onRemoveTicket,
  onClaimDailyReward,
  onSelectBetType,
  onSetStake,
  onStartRace,
  onToggleEntry,
  oddsBoard,
  phaseLabel,
  playerNickname,
  raceLabel,
  selectedBetType,
  selectedNumbers,
  slip,
  slipTotal,
  startValidationReason,
  timerText,
  walletBalance,
}: {
  addTicketValidationReason: string | null;
  amount: string;
  canClaimDailyReward: boolean;
  dailyRewardAmount: string | null;
  availableBetTypes: RacingBetTypeConfig[];
  countdown: RacingLocalCountdown;
  droppedSlipCount: number;
  entries: BetHorseOption[];
  feedback: BetFeedback | null;
  feedbackHint: string;
  hasWallet: boolean;
  isRaceActive: boolean;
  isStartPending: boolean;
  limits: RacingSoloConfig["bettingLimits"] | null;
  maxTickets: number;
  onAddStake: (amount: number) => void;
  onAddTicket: () => void;
  onAmountChange: (amount: string) => void;
  onClearSelections: () => void;
  onClearSlip: () => void;
  onCountdownChange: (countdown: RacingLocalCountdown) => void;
  onRemoveTicket: (ticketId: string) => void;
  onClaimDailyReward: () => void;
  onSelectBetType: (betType: RacingBetType) => void;
  onSetStake: (amount: number) => void;
  onStartRace: () => void;
  onToggleEntry: (entryNumber: number) => void;
  // The next race's odds; null until the card is loaded.
  oddsBoard: RacingCardOddsBoard | null;
  phaseLabel: string;
  playerNickname: string | null;
  raceLabel: string;
  selectedBetType: RacingBetType;
  selectedNumbers: number[];
  slip: SoloSlipTicket[];
  slipTotal: number;
  startValidationReason: string | null;
  timerText: string;
  walletBalance: number | null;
}) {
  const countdownLabelId = useId();
  const activeConfig = getRacingBetTypeConfig(selectedBetType);
  const canEditSlip = hasWallet && !isStartPending;
  const amountValue = parsePointAmountText(amount);
  // Going all in stakes whatever the slip has not taken yet.
  const minBetAmount = parsePointAmountText(limits?.minBet) ?? 100;
  const allInAmount = Math.max(0, (walletBalance ?? 0) - slipTotal);
  // The exact odds once the selection is complete; the card's range before.
  const selectionOdds =
    oddsBoard && selectedNumbers.length === activeConfig.requiredSelections
      ? getRacingCardOddsNumerator(oddsBoard, selectedBetType, selectedNumbers)
      : null;
  const estimatedReturn =
    amountValue === null || selectionOdds === null
      ? null
      : Number(calculateRacingPayoutAmount(BigInt(amountValue), selectionOdds));
  const entryByNumber = new Map(entries.map((entry) => [entry.number, entry]));
  const selectedOrderByNumber = new Map(
    selectedNumbers.map((entryNumber, index) => [entryNumber, index + 1]),
  );
  const selectionSlots = Array.from(
    { length: activeConfig.requiredSelections },
    (_, index) => selectedNumbers[index] ?? null,
  );
  const startLabel = isStartPending
    ? "STARTING"
    : slip.length > 0
      ? "출발"
      : "연습 출발";
  const startDetail =
    slip.length > 0
      ? `${slip.length}장 · ${formatCompactPoints(slipTotal)}P`
      : "포인트 없이 진행";

  return (
    <aside
      aria-label="Racing betting terminal"
      className={styles.bettingPanel}
    >
      <div className={styles.betPanelHeader}>
        <div>
          <span>{isRaceActive ? "Next race" : "Ticket window"}</span>
          <strong>{raceLabel}</strong>
        </div>
        <div className={styles.betPanelMeta}>
          <span>{phaseLabel}</span>
          <strong>{timerText}</strong>
        </div>
      </div>

      <div className={styles.betAccountStrip}>
        <div>
          <span>{playerNickname ?? "Guest"}</span>
          <strong
            title={
              hasWallet && walletBalance !== null
                ? `${formatPoints(walletBalance)}P`
                : undefined
            }
          >
            {hasWallet
              ? walletBalance === null
                ? "Wallet"
                : `${formatCompactPoints(walletBalance)}P`
              : "Practice only"}
          </strong>
        </div>
        {hasWallet ? (
          <button
            className={`${styles.betRewardButton} ${
              canClaimDailyReward ? styles.betRewardButtonReady : ""
            }`}
            disabled={!canClaimDailyReward}
            onClick={onClaimDailyReward}
            type="button"
          >
            {canClaimDailyReward
              ? `오늘 +${formatPointText(dailyRewardAmount)}P`
              : "오늘 받음"}
          </button>
        ) : null}
      </div>

      <div className={styles.betControls}>
        <div className={styles.betTypeGrid} aria-label="Bet type">
          {availableBetTypes.map((config) => (
            <button
              aria-pressed={config.type === selectedBetType}
              className={`${styles.betTypeButton} ${
                config.type === selectedBetType
                  ? styles.betTypeButtonActive
                  : ""
              }`}
              disabled={!canEditSlip}
              key={config.type}
              onClick={() => onSelectBetType(config.type)}
              type="button"
            >
              <span>{config.shortLabel}</span>
              <strong>{config.label}</strong>
              <em>{formatOddsRange(oddsBoard?.[config.type])}</em>
            </button>
          ))}
        </div>

        <div className={styles.betSlip}>
          <div className={styles.betSlipTopline}>
            <span>{activeConfig.ordered ? "ORDER" : "BOX"}</span>
            <strong>{activeConfig.description}</strong>
          </div>
          <div className={styles.betSlots}>
            {selectionSlots.map((entryNumber, index) => {
              const entry =
                entryNumber === null ? null : entryByNumber.get(entryNumber);

              return (
                <button
                  className={`${styles.betSlot} ${
                    entry ? styles.betSlotFilled : ""
                  }`}
                  disabled={!canEditSlip}
                  key={`${selectedBetType}-${index}`}
                  onClick={() => {
                    if (entry) {
                      onToggleEntry(entry.number);
                    }
                  }}
                  type="button"
                >
                  <span>{getSelectionSlotLabel(activeConfig, index)}</span>
                  <strong>{entry ? entry.number : "-"}</strong>
                </button>
              );
            })}
          </div>
        </div>

        <div className={styles.betHorseGrid} aria-label="Race entries">
          {entries.map((entry) => {
            const selectedOrder = selectedOrderByNumber.get(entry.number);

            return (
              <button
                aria-pressed={Boolean(selectedOrder)}
                className={`${styles.betHorseButton} ${styles[entry.color]} ${
                  selectedOrder ? styles.betHorseSelected : ""
                }`}
                disabled={!canEditSlip}
                key={entry.number}
                onClick={() => onToggleEntry(entry.number)}
                type="button"
              >
                <span className={styles.betHorseNumber}>{entry.number}</span>
                <span className={styles.betHorseText}>
                  <span className={styles.betHorseName}>{entry.name}</span>
                  <span className={styles.betHorseOdds}>
                    {getHorseOddsText(oddsBoard, selectedBetType, entry.number)}
                  </span>
                </span>
                {selectedOrder ? (
                  <span className={styles.betHorseMark}>{selectedOrder}</span>
                ) : null}
              </button>
            );
          })}
        </div>

        <form
          className={styles.betStakeForm}
          onSubmit={(event) => {
            event.preventDefault();
            onAddTicket();
          }}
        >
          <label className={styles.betStakeInput}>
            <span>Stake</span>
            <input
              disabled={!canEditSlip}
              inputMode="numeric"
              onChange={(event) => onAmountChange(event.target.value)}
              value={amount}
            />
          </label>
          <div className={styles.betChipRack}>
            {quickStakeAmounts.map((quickAmount) => (
              <button
                disabled={!canEditSlip}
                key={quickAmount}
                onClick={() => onAddStake(quickAmount)}
                type="button"
              >
                +{formatPoints(quickAmount)}
              </button>
            ))}
            <button
              disabled={!canEditSlip}
              onClick={() =>
                onSetStake(parsePointAmountText(limits?.minBet) ?? 100)
              }
              type="button"
            >
              MIN
            </button>
            <button
              disabled={!canEditSlip || allInAmount < minBetAmount}
              onClick={() => onSetStake(allInAmount)}
              title="남은 포인트를 이 마권에 전부 겁니다."
              type="button"
            >
              올인
            </button>
          </div>
          <div className={styles.betSlipFooter}>
            <span>
              {limits?.maxBet
                ? `${formatPointText(limits.minBet)}P-${formatPointText(limits.maxBet)}P`
                : `최소 ${formatPointText(limits?.minBet)}P`}
            </span>
            <strong>
              {selectionOdds === null
                ? formatOddsRange(oddsBoard?.[selectedBetType])
                : `x${formatOdds(selectionOdds)}`}{" "}
              /{" "}
              {estimatedReturn === null
                ? "-"
                : `${formatCompactPoints(estimatedReturn)}P`}
            </strong>
          </div>
          <div className={styles.betActions}>
            <button
              disabled={!canEditSlip || selectedNumbers.length === 0}
              onClick={onClearSelections}
              type="button"
            >
              Clear
            </button>
            <button
              className={styles.betSubmitButton}
              disabled={Boolean(addTicketValidationReason)}
              type="submit"
            >
              ADD TICKET
            </button>
          </div>
        </form>

        <section className={styles.betSlipList} aria-label="Bet slip">
          <div className={styles.betSlipListHeader}>
            <span>Bet slip</span>
            <strong>
              {slip.length}/{maxTickets}
            </strong>
            {slip.length > 0 ? (
              <button
                disabled={!canEditSlip}
                onClick={onClearSlip}
                type="button"
              >
                Clear all
              </button>
            ) : null}
          </div>
          {droppedSlipCount > 0 ? (
            <p className={styles.betSlipNotice}>
              출전표가 바뀌어 담아 둔 마권 {droppedSlipCount}장을 뺐습니다.
            </p>
          ) : null}
          {slip.length > 0 ? (
            <ol>
              {slip.map((ticket) => {
                const ticketConfig = getRacingBetTypeConfig(ticket.betType);
                const ticketOdds = oddsBoard
                  ? getRacingCardOddsNumerator(
                      oddsBoard,
                      ticket.betType,
                      ticket.entryNumbers,
                    )
                  : null;

                return (
                  <li className={styles.betSlipItem} key={ticket.id}>
                    <strong>{ticketConfig.shortLabel}</strong>
                    <span className={styles.betSlipNumbers}>
                      {ticket.entryNumbers.map((entryNumber, index) => (
                        <span
                          className={`${styles.ticketSelection} ${
                            styles[getHistoryHorseColor(entryNumber)]
                          }`}
                          key={`${ticket.id}-${entryNumber}`}
                        >
                          {ticketConfig.ordered && ticket.entryNumbers.length > 1
                            ? `${index + 1}.`
                            : ""}
                          {entryNumber}
                        </span>
                      ))}
                    </span>
                    <em>
                      {formatCompactPoints(ticket.amount)}P
                      {ticketOdds === null
                        ? ""
                        : ` · x${formatOdds(ticketOdds)}`}
                    </em>
                    <button
                      aria-label={`${ticketConfig.label} 마권 빼기`}
                      disabled={!canEditSlip}
                      onClick={() => onRemoveTicket(ticket.id)}
                      type="button"
                    >
                      ×
                    </button>
                  </li>
                );
              })}
            </ol>
          ) : (
            <p className={styles.betSlipEmpty}>
              담은 마권은 다음 경주를 출발할 때 한 번에 발권됩니다.
            </p>
          )}
        </section>

      </div>

      <div className={styles.countdownToggle}>
        <span id={countdownLabelId}>Countdown</span>
        <div aria-labelledby={countdownLabelId} role="group">
          {countdownOptions.map((option) => (
            <button
              aria-pressed={option.countdown === countdown}
              className={
                option.countdown === countdown
                  ? styles.countdownOptionActive
                  : undefined
              }
              key={option.countdown}
              onClick={() => onCountdownChange(option.countdown)}
              type="button"
            >
              <strong>{option.label}</strong>{" "}
              <span>{option.detail}</span>
            </button>
          ))}
        </div>
      </div>

      <button
        className={`${styles.raceStartButton} ${
          slip.length === 0 ? styles.raceStartButtonPractice : ""
        }`}
        disabled={Boolean(startValidationReason)}
        onClick={onStartRace}
        title={startValidationReason ?? undefined}
        type="button"
      >
        <strong>{startLabel}</strong>
        <span>{startDetail}</span>
      </button>

      <div
        aria-live="polite"
        className={`${styles.betFeedback} ${
          feedback?.tone === "success"
            ? styles.betFeedbackSuccess
            : feedback?.tone === "error"
              ? styles.betFeedbackError
              : feedback?.tone === "pending"
                ? styles.betFeedbackPending
                : ""
        }`}
      >
        <strong>{feedback?.title ?? "Ticket status"}</strong>
        <span>{feedback?.detail ?? feedbackHint}</span>
      </div>
    </aside>
  );
}

function TicketHistoryPanel({
  emptyText,
  ticketHistory,
}: {
  emptyText: string;
  ticketHistory: RacingTicketHistoryItem[];
}) {
  return (
    <section
      className={`${styles.ticketList} ${styles.ticketHistoryPanel}`}
      aria-label="My ticket history"
    >
      <div className={styles.ticketListHeader}>
        <span>내 티켓 히스토리</span>
        <strong>{ticketHistory.length}</strong>
      </div>
      {ticketHistory.length > 0 ? (
        <ol>
          {ticketHistory.map((ticket) => {
            const ticketConfig = getRacingBetTypeConfig(ticket.betType);

            return (
              <li
                className={`${styles.ticketItem} ${getTicketHistoryClassName(
                  ticket.outcomeStatus,
                )}`}
                key={ticket.betId}
              >
                <div className={styles.ticketItemTopline}>
                  <span>Race {ticket.raceNo}</span>
                  <strong>
                    {getTicketHistoryStatusLabel(ticket.outcomeStatus)}
                  </strong>
                </div>
                <div className={styles.ticketItemMain}>
                  <strong>{ticketConfig.shortLabel}</strong>
                  <span>
                    {ticket.amount === null
                      ? "Stake -"
                      : `${formatCompactPoints(ticket.amount)}P`}
                    {ticket.oddsNumerator === null
                      ? ""
                      : ` · x${formatOdds(ticket.oddsNumerator)}`}
                  </span>
                  <time>{formatTicketTime(ticket.createdAt)}</time>
                </div>
                <div
                  className={styles.ticketSelections}
                  aria-label="Ticket selections"
                >
                  {ticket.selections.length > 0 ? (
                    ticket.selections.map((selection, index) => (
                      <span
                        className={`${styles.ticketSelection} ${
                          styles[selection.color]
                        }`}
                        key={`${ticket.betId}-${selection.raceEntryId}-${index}`}
                      >
                        {ticketConfig.ordered && ticket.selections.length > 1
                          ? `${index + 1}.`
                          : ""}
                        {selection.number}
                      </span>
                    ))
                  ) : (
                    <span className={styles.ticketSelection}>-</span>
                  )}
                </div>
                <div className={styles.ticketResultLine}>
                  <span>{ticket.outcomeDetail}</span>
                  {ticket.projectedReturn !== null ? (
                    <strong>
                      {ticket.outcomeStatus === "won" ? "지급" : "반환"}{" "}
                      {formatCompactPoints(ticket.projectedReturn)}P
                    </strong>
                  ) : null}
                </div>
                {ticket.resultOrder.length > 0 ? (
                  <div
                    className={styles.ticketResultOrder}
                    aria-label="Race result order"
                  >
                    <span>Result</span>
                    {ticket.resultOrder.map((entry) => (
                      <strong
                        className={`${styles.ticketResultChip} ${
                          styles[entry.color]
                        }`}
                        key={`${ticket.betId}-result-${entry.raceEntryId}`}
                        title={`${formatKoreanRank(entry.finalRank)} ${entry.number}번`}
                      >
                        {entry.number}
                        <em>{entry.finalRank}</em>
                      </strong>
                    ))}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ol>
      ) : (
        <p className={styles.ticketEmpty}>{emptyText}</p>
      )}
    </section>
  );
}

// The paid tipsters. A bought pick shows the tipster's first three for the
// next race, and the bet picker takes it for any bet type. The picks bought
// for the last points race show what they hit once its horses cross the line.
function TipsterPanel({
  applyLabel,
  boughtTips,
  canApply,
  canBuy,
  horseNames,
  onApply,
  onBuy,
  pendingTipsterId,
  raceNo,
  tipsters,
  walletBalance,
}: {
  applyLabel: string;
  boughtTips: BoughtTipsView | null;
  canApply: boolean;
  canBuy: boolean;
  horseNames: Map<number, string>;
  onApply: (entryNumbers: number[]) => void;
  onBuy: (tipsterId: RacingTipsterId) => void;
  pendingTipsterId: RacingTipsterId | null;
  raceNo: number | null;
  tipsters: RacingLocalTipsterView[];
  walletBalance: number | null;
}) {
  if (raceNo === null || tipsters.length === 0) {
    return null;
  }

  return (
    <section className={styles.tipsterPanel} aria-label="Tipsters">
      <div className={styles.ticketListHeader}>
        <span>픽스터 · Race {raceNo} 예상 1·2·3등</span>
        <strong title="이번 경주에 산 픽">
          {tipsters.filter((tipster) => tipster.tip).length}
        </strong>
      </div>

      <ul className={styles.tipsterList}>
        {tipsters.map((tipster) => {
          const canAfford =
            walletBalance !== null && walletBalance >= Number(tipster.price);
          const { tip } = tipster;

          return (
            <li className={styles.tipsterItem} key={tipster.id}>
              <div className={styles.tipsterProfile}>
                <TipsterAvatar
                  className={styles.tipsterAvatar}
                  tipsterId={tipster.id}
                />
                <div className={styles.tipsterIdentity}>
                  <small className={styles.tipsterEpithet}>
                    {tipster.epithet}
                  </small>
                  <div className={styles.tipsterTopline}>
                    <strong>{tipster.name}</strong>
                    <em>{formatPointText(tipster.price)}P</em>
                  </div>
                  <p className={styles.tipsterBio}>
                    <b>{tipster.realName}</b> · {tipster.profile}
                  </p>
                  <p className={styles.tipsterMotto}>{tipster.motto}</p>
                </div>
              </div>
              {tip ? (
                <>
                  <ol className={styles.tipsterPick} aria-label="예상 1·2·3등">
                    {tip.entryNumbers.map((entryNumber, index) => (
                      <li key={entryNumber}>
                        <small>{index + 1}등</small>
                        <span
                          className={`${styles.raceCardNumber} ${
                            styles[getHistoryHorseColor(entryNumber)]
                          }`}
                        >
                          {entryNumber}
                        </span>
                        <em>{horseNames.get(entryNumber) ?? ""}</em>
                      </li>
                    ))}
                  </ol>
                  <p className={styles.tipsterLine}>“{tip.line}”</p>
                  <button
                    className={styles.tipsterApplyButton}
                    disabled={!canApply}
                    onClick={() => onApply(tip.entryNumbers)}
                    type="button"
                  >
                    {applyLabel} 픽대로 고르기
                  </button>
                </>
              ) : (
                <button
                  className={styles.tipsterBuyButton}
                  disabled={!canBuy || !canAfford || pendingTipsterId !== null}
                  onClick={() => onBuy(tipster.id)}
                  title={canAfford ? undefined : "포인트가 부족합니다."}
                  type="button"
                >
                  {pendingTipsterId === tipster.id
                    ? "픽 받는 중"
                    : `${formatPointText(tipster.price)}P 내고 픽 받기`}
                </button>
              )}
            </li>
          );
        })}
      </ul>

      {boughtTips ? (
        <div className={styles.tipsterResults}>
          <div className={styles.ticketListHeader}>
            <span>Race {boughtTips.raceNo}에서 산 픽</span>
          </div>
          <ul>
            {boughtTips.tips.map((tip) => {
              const hits = boughtTips.finishOrder
                ? getTipHitLabels(tip.entryNumbers, boughtTips.finishOrder)
                : null;

              return (
                <li key={tip.tipsterId}>
                  <strong>
                    <TipsterAvatar
                      className={styles.tipsterMiniAvatar}
                      tipsterId={tip.tipsterId}
                    />
                    {getRacingTipster(tip.tipsterId)?.name ?? tip.tipsterId}
                  </strong>
                  <span
                    title={tip.entryNumbers
                      .map(
                        (entryNumber) =>
                          `${entryNumber}번 ${boughtTips.names.get(entryNumber) ?? ""}`,
                      )
                      .join(" / ")}
                  >
                    {tip.entryNumbers.join("-")}
                  </span>
                  <em
                    className={
                      hits === null
                        ? styles.tipsterWaiting
                        : hits.length > 0
                          ? styles.tipsterHit
                          : styles.tipsterMiss
                    }
                  >
                    {hits === null
                      ? "결과 대기중"
                      : hits.length > 0
                        ? `적중 ${hits.join(" · ")}`
                        : "모두 빗나감"}
                  </em>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

// The race card: each horse's odds, how it runs and its record before the
// race. The crowd sets the odds from the same record; how good a horse really
// is, and how it is on the day, stay hidden.
function RaceCardPanel({ card }: { card: SoloRaceCard | null }) {
  if (!card) {
    return null;
  }

  const pace = paceLabels[card.pace];
  const bandLabel = distanceBandLabels[getRacingDistanceBand(card.distanceM)];
  const popularity = getPopularityRanks(card.entries);

  return (
    <section className={styles.raceCardPanel} aria-label="Race card">
      <div className={styles.raceCardHeader}>
        <div>
          <span>Race card</span>
          <strong>Race {card.raceNo} 출전표</strong>
        </div>
        <div className={styles.raceCardMeta}>
          <em title="거리마다 강한 말이 다릅니다. 거리별 평균 등수를 참고하세요.">
            {formatPoints(card.distanceM)}m {bandLabel}
          </em>
          <em title={pace.detail}>{pace.label}</em>
        </div>
      </div>

      <ol className={styles.raceCardList}>
        {card.entries.map((entry) => {
          const style = runningStyleLabels[entry.style];
          const { form } = entry;

          return (
            <li className={styles.raceCardItem} key={entry.number}>
              <div className={styles.raceCardTopline}>
                <span
                  className={`${styles.raceCardNumber} ${
                    styles[getHistoryHorseColor(entry.number)]
                  }`}
                >
                  {entry.number}
                </span>
                <strong>{entry.name}</strong>
                <em title="단승 배당">x{formatOdds(entry.winOddsNumerator)}</em>
              </div>
              <div className={styles.raceCardTags}>
                <span className={styles.raceCardStyle} title={style.detail}>
                  {style.label}
                </span>
                <span
                  className={styles.raceCardPopularity}
                  title="단승 배당이 낮을수록 인기가 많습니다."
                >
                  인기 {popularity.get(entry.number) ?? "-"}위
                </span>
                <span
                  className={styles.raceCardForm}
                  title="최근 5경주, 왼쪽이 가장 최근입니다."
                >
                  <small>최근</small>
                  {form && form.recent.length > 0 ? (
                    form.recent.map((run, index) => (
                      <HorseRecordRankBadge
                        key={`${entry.horseId}-${index}`}
                        rank={run.rank}
                        title={`${formatPoints(run.distanceM)}m ${formatKoreanRank(run.rank)}`}
                      />
                    ))
                  ) : (
                    <b>-</b>
                  )}
                </span>
              </div>
              {form ? (
                <dl className={styles.raceCardRecord}>
                  <div title="통산 출전과 우승">
                    <dt>통산</dt>
                    <dd>
                      {form.starts}전 {form.wins}승
                    </dd>
                  </div>
                  <div title="통산 평균 등수">
                    <dt>평균</dt>
                    <dd>{formatAverageRank(form.rankTotal, form.starts)}</dd>
                  </div>
                  <div title={`${bandLabel} ${form.bandStarts}전 평균 등수`}>
                    <dt>{bandLabel}</dt>
                    <dd>
                      {formatAverageRank(form.bandRankTotal, form.bandStarts)}
                    </dd>
                  </div>
                </dl>
              ) : (
                <p className={styles.raceCardNoRecord}>
                  전적 기록이 없는 경주입니다.
                </p>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function HorseRecordRankBadge({
  rank,
  title,
}: {
  rank: number;
  title?: string;
}) {
  return (
    <span className={getHorseRecordRankClassName(rank)} title={title}>
      {rank}
    </span>
  );
}

function RaceHistoryList({
  emptyText,
  history,
  title,
}: {
  emptyText: string;
  history: RaceHistoryViewState;
  title: string;
}) {
  const [selectedRaceId, setSelectedRaceId] = useState<string | null>(null);
  const selectedRace =
    history.races.find((race) => race.raceId === selectedRaceId) ?? null;

  return (
    <section className={styles.raceHistoryList} aria-label="Race history">
      <div className={styles.raceHistoryHeader}>
        <div>
          <span>Race history</span>
          <strong>{title}</strong>
        </div>
        <em>{history.races.length}</em>
      </div>

      {history.races.length > 0 ? (
        <ol>
          {history.races.map((race) => {
            const orderedEntries = [...race.entries].sort(
              (left, right) => left.finalRank - right.finalRank,
            );
            const raceLabel = getRaceLabel({
              isPractice: isPracticeRaceId(race.raceId),
              raceNo: race.raceNo,
            });

            return (
              <li key={race.raceId}>
                <button
                  aria-haspopup="dialog"
                  aria-label={`${raceLabel} 결과 자세히 보기: ${orderedEntries
                    .map(
                      (entry) =>
                        `${formatKoreanRank(entry.finalRank)} ${entry.number}번 ${entry.name}`,
                    )
                    .join(", ")}`}
                  className={styles.raceHistoryItem}
                  onClick={() => setSelectedRaceId(race.raceId)}
                  type="button"
                >
                  <span className={styles.raceHistoryRaceNo}>{raceLabel}</span>
                  <span className={styles.raceHistoryResultChips}>
                    {orderedEntries.map((entry) => (
                      <span
                        className={`${styles.raceHistoryHorseChip} ${
                          styles[getHistoryHorseColor(entry.number)]
                        }`}
                        key={entry.raceEntryId}
                        title={`${formatKoreanRank(entry.finalRank)} ${entry.number}번 ${entry.name}`}
                      >
                        {entry.number}
                      </span>
                    ))}
                  </span>
                  <ChevronRight
                    aria-hidden="true"
                    className={styles.raceHistoryOpen}
                  />
                </button>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className={styles.raceHistoryEmpty}>
          {history.status === "loading"
            ? "Loading results"
            : (history.errorMessage ?? emptyText)}
        </p>
      )}

      <RaceDetailDialog
        onClose={() => setSelectedRaceId(null)}
        race={selectedRace}
      />
    </section>
  );
}

// One past race's finish: each horse's time and how far it was behind the
// horse just ahead. Opened from the race history; Escape, the close button,
// and a click outside the panel close it.
function RaceDetailDialog({
  onClose,
  race,
}: {
  onClose: () => void;
  race: RacingSettledRaceSnapshot | null;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;

    if (!dialog) {
      return;
    }

    if (race && !dialog.open) {
      dialog.showModal();
    } else if (!race && dialog.open) {
      dialog.close();
    }
  }, [race]);

  const rows = race ? buildRaceDetailRows(race) : [];

  return (
    <dialog
      aria-labelledby={titleId}
      className={styles.raceDetailDialog}
      onClick={(event) => {
        // The panel fills the dialog, so a click on the dialog itself landed
        // on the backdrop.
        if (event.target === event.currentTarget) {
          event.currentTarget.close();
        }
      }}
      onClose={onClose}
      ref={dialogRef}
    >
      {race ? (
        <div className={styles.raceDetailPanel}>
          <div className={styles.raceDetailHeader}>
            <div>
              <span>Race result</span>
              <strong id={titleId}>
                {getRaceLabel({
                  isPractice: isPracticeRaceId(race.raceId),
                  raceNo: race.raceNo,
                })}
              </strong>
              {race.startedAt ? (
                <small>출발 {formatTicketTime(race.startedAt)}</small>
              ) : null}
            </div>
            <button
              aria-label="닫기"
              className={styles.raceDetailClose}
              onClick={() => dialogRef.current?.close()}
              type="button"
            >
              <X aria-hidden="true" />
            </button>
          </div>

          <div aria-hidden="true" className={styles.raceDetailColumns}>
            <span>순위</span>
            <span>말</span>
            <span>기록</span>
            <span>차이</span>
          </div>
          <ol className={styles.raceDetailRows}>
            {rows.map((row) => (
              <li key={row.raceEntryId}>
                <HorseRecordRankBadge rank={row.rank} />
                <span className={styles.raceDetailHorse}>
                  <span className={`${styles.badge} ${styles[row.color]}`}>
                    {row.number}
                  </span>
                  <span>{row.name}</span>
                </span>
                <span>{row.timeLabel}</span>
                <span className={styles.raceDetailGap}>{row.gapLabel}</span>
              </li>
            ))}
          </ol>
          <p className={styles.raceDetailNote}>
            차이는 바로 앞에 들어온 말과의 간격입니다.
          </p>
        </div>
      ) : null}
    </dialog>
  );
}

// The player's state, the race on screen and starting races. Everything runs
// in this browser: points races settle against the on-device wallet, and
// practice races spend nothing.
function useSoloRacing() {
  const [config, setConfig] = useState<RacingSoloConfig | null>(null);
  const [viewer, setViewer] = useState<RacingSoloViewer | null>(null);
  const [walletBalance, setWalletBalance] = useState<string | null>(null);
  const [dailyReward, setDailyReward] = useState<LocalDerbyDailyReward | null>(
    null,
  );
  const [nextRaceNo, setNextRaceNo] = useState(1);
  const [loadedCard, setLoadedCard] = useState<LoadedRaceCard | null>(null);
  const [nextPracticeNo, setNextPracticeNo] = useState(1);
  const [runs, setRuns] = useState<SoloRuns>({ current: null });
  const [practiceRuns, setPracticeRuns] = useState<SoloRaceRun[]>([]);
  const [pointsRuns, setPointsRuns] = useState<SoloPointsRuns>({
    last: null,
    previousRaceId: null,
  });
  const [historyVersion, setHistoryVersion] = useState(0);
  const [clockMs, setClockMs] = useState(0);
  const [loadStatus, setLoadStatus] = useState<LoadStatus>("loading");
  const [isStartPending, setIsStartPending] = useState(false);
  const [pendingTipsterId, setPendingTipsterId] =
    useState<RacingTipsterId | null>(null);
  const runsRef = useRef(runs);
  const pendingStartRef = useRef<{
    commandId: string;
    fingerprint: string;
  } | null>(null);
  const pendingTipRef = useRef<{ commandId: string; key: string } | null>(null);
  const isClockFast =
    runs.current !== null && clockMs < runs.current.timeline.roundEndMs;
  // The next race's card as the device keeps it: the horses' records, the
  // crowd's odds and the tipsters. Shown only while it is the next race's.
  const nextCard = loadedCard?.card.raceNo === nextRaceNo ? loadedCard : null;
  const card = nextCard?.card ?? null;
  const horses = nextCard?.horses ?? noHorses;
  const tipsters = nextCard?.tipsters ?? noTipsters;
  const payoutRateBps = config?.payoutRateBps ?? null;
  const oddsBoard = useMemo(
    () =>
      card && payoutRateBps !== null
        ? buildRacingLocalOddsBoard(card, payoutRateBps)
        : null,
    [card, payoutRateBps],
  );
  const cardView = useMemo(
    () => (card && oddsBoard ? createRaceCardView(card, oddsBoard) : null),
    [card, oddsBoard],
  );
  const lastPointsRun = pointsRuns.last;
  const finishedPointsRaceId =
    lastPointsRun && clockMs >= lastPointsRun.timeline.finishMs
      ? lastPointsRun.raceId
      : null;

  useEffect(() => {
    runsRef.current = runs;
  }, [runs]);

  const applyState = useCallback(
    (state: RacingLocalStateResponse, receivedAtMs: number) => {
      setConfig(state.config);
      setViewer(state.viewer);
      setWalletBalance(state.viewer?.walletBalance ?? null);
      setDailyReward(getLocalDerbyDailyReward());
      // Starts name the race whose card they were picked from, so this follows
      // the device exactly, even when another tab ran a race.
      setNextRaceNo(state.nextRaceNo);
      setLoadedCard({
        card: state.card,
        horses: state.horses,
        tipsters: state.tipsters,
      });
      setLoadStatus("ready");
      setClockMs(receivedAtMs);

      if (!state.currentRace || runsRef.current.current) {
        return;
      }

      // A reload in the middle of a race picks it up where it is.
      const run = createPointsRun(state.currentRace, {
        clockOffsetMs: state.serverNowMs - receivedAtMs,
        nowMs: receivedAtMs,
        startsNow: false,
      });

      if (!run || receivedAtMs >= run.timeline.roundEndMs) {
        return;
      }

      const nextRuns = { current: run };

      runsRef.current = nextRuns;
      setRuns(nextRuns);
      setPointsRuns({ last: run, previousRaceId: null });
    },
    [],
  );

  const loadState = useCallback(async () => {
    const state = await Promise.resolve().then(loadLocalDerbyState);

    applyState(state, Date.now());
  }, [applyState]);

  const reload = useCallback(async () => {
    setLoadStatus((current) => (current === "ready" ? current : "loading"));

    try {
      await loadState();
    } catch {
      setLoadStatus((current) => (current === "ready" ? current : "error"));
    }
  }, [loadState]);

  // Browser storage can only be read once mounted. Another tab playing on this
  // device updates the wallet and the history here as well.
  useEffect(() => {
    let isActive = true;
    const load = (changedElsewhere: boolean) => {
      Promise.resolve()
        .then(loadLocalDerbyState)
        .then((state) => {
          if (!isActive) {
            return;
          }

          applyState(state, Date.now());

          if (changedElsewhere) {
            setHistoryVersion((current) => current + 1);
          }
        })
        .catch(() => {
          if (isActive) {
            setLoadStatus((current) =>
              current === "ready" ? current : "error",
            );
          }
        });
    };

    load(false);

    const unsubscribe = subscribeToLocalDerbyChanges(() => {
      load(true);
    });

    return () => {
      isActive = false;
      unsubscribe();
    };
  }, [applyState]);

  useEffect(() => {
    const timer = window.setInterval(
      () => {
        setClockMs(Date.now());
      },
      isClockFast ? activeClockMs : idleClockMs,
    );

    return () => {
      window.clearInterval(timer);
    };
  }, [isClockFast]);

  // The tipsters' records count a race once its horses have crossed the line.
  useEffect(() => {
    if (!finishedPointsRaceId) {
      return;
    }

    let isActive = true;

    Promise.resolve()
      .then(loadLocalDerbyState)
      .then((state) => {
        if (isActive) {
          applyState(state, Date.now());
        }
      })
      .catch(() => undefined);

    return () => {
      isActive = false;
    };
  }, [applyState, finishedPointsRaceId]);

  const showRun = useCallback((run: SoloRaceRun, nowMs: number) => {
    const nextRuns = { current: run };

    runsRef.current = nextRuns;
    setRuns(nextRuns);
    setClockMs(nowMs);
  }, []);

  const startPracticeRace = useCallback(
    (countdown: RacingLocalCountdown): StartRaceOutcome => {
      if (!config || !card || !cardView) {
        return {
          ok: false,
          code: "RACING_UNAVAILABLE",
          message: "경주 정보를 아직 불러오지 못했습니다.",
        };
      }

      const nowMs = Date.now();
      const run = createPracticeRun({
        card,
        cardView,
        createSeed: () => createRandomHex(32),
        nowMs,
        raceNo: nextPracticeNo,
        simulation: {
          ...config.simulation,
          prestartMs: RACING_LOCAL_COUNTDOWN_MS[countdown],
        },
      });

      if (!run) {
        return {
          ok: false,
          code: "UNKNOWN_ERROR",
          message: "연습 경주를 준비하지 못했습니다. 다시 시도해 주세요.",
        };
      }

      showRun(run, nowMs);
      setPracticeRuns((current) => [...current, run].slice(-raceHistoryLimit));
      setNextPracticeNo((current) => current + 1);

      return { ok: true, kind: "practice" };
    },
    [card, cardView, config, nextPracticeNo, showRun],
  );

  const startPointsRace = useCallback(
    async (
      slip: SoloSlipTicket[],
      raceNo: number,
      countdown: RacingLocalCountdown,
    ): Promise<StartRaceOutcome> => {
      const fingerprint = getSlipFingerprint(slip, raceNo);
      const pendingStart = pendingStartRef.current;
      // Retrying the same slip reuses its command id, so a start that already
      // went through is returned instead of charged twice.
      const commandId =
        pendingStart?.fingerprint === fingerprint
          ? pendingStart.commandId
          : `solo-start:${createRandomHex(16)}`;

      pendingStartRef.current = { commandId, fingerprint };
      setIsStartPending(true);

      try {
        const response = await startLocalDerbyRace(
          { commandId, raceNo, tickets: toStartTicketRequests(slip) },
          { countdown },
        );
        const receivedAtMs = Date.now();

        pendingStartRef.current = null;
        setWalletBalance(response.walletBalance);
        setNextRaceNo(response.nextRaceNo);

        if (response.race.status === "CANCELLED") {
          setHistoryVersion((current) => current + 1);
          void loadState().catch(() => undefined);

          return { ok: true, kind: "cancelled" };
        }

        const run = createPointsRun(response.race, {
          clockOffsetMs: response.serverNowMs - receivedAtMs,
          nowMs: receivedAtMs,
          startsNow: !response.replayed,
        });

        if (!run) {
          setHistoryVersion((current) => current + 1);
          void loadState().catch(() => undefined);

          return {
            ok: false,
            code: "UNKNOWN_ERROR",
            message: "경주를 표시하지 못했습니다. 결과는 기록에서 확인해 주세요.",
          };
        }

        showRun(run, receivedAtMs);
        setPointsRuns((current) => ({
          last: run,
          previousRaceId: current.last?.raceId ?? current.previousRaceId,
        }));
        // The next race's card, now that this one has run. The race is on
        // screen already, so reading the device does not pick it up again.
        void loadState().catch(() => undefined);

        return { ok: true, kind: "points", replayed: response.replayed };
      } catch (error) {
        const code =
          error instanceof RacingLocalError ? error.code : "UNKNOWN_ERROR";

        if (code === "IDEMPOTENCY_CONFLICT" || code === "RACE_CARD_CHANGED") {
          pendingStartRef.current = null;
        }

        // Show the wallet, or the card, as the device has it now.
        if (code === "INSUFFICIENT_BALANCE" || code === "RACE_CARD_CHANGED") {
          void loadState().catch(() => undefined);
        }

        return { ok: false, code, message: getRequestErrorMessage(code) };
      } finally {
        setIsStartPending(false);
      }
    },
    [loadState, showRun],
  );

  const claimDailyReward = useCallback(async (): Promise<DailyRewardOutcome> => {
    try {
      const result = await claimLocalDerbyDailyReward();

      setWalletBalance(result.balance);
      setDailyReward(result.reward);

      return { ok: true, claimed: result.claimed, amount: result.reward.amount };
    } catch {
      return { ok: false };
    }
  }, []);

  const buyTip = useCallback(
    async (
      tipsterId: RacingTipsterId,
      raceNo: number,
    ): Promise<BuyTipOutcome> => {
      const key = `${raceNo}:${tipsterId}`;
      const pendingTip = pendingTipRef.current;
      // Retrying the same purchase reuses its command id, so a pick that was
      // already paid for is returned instead of charged twice.
      const commandId =
        pendingTip?.key === key
          ? pendingTip.commandId
          : `solo-tip:${createRandomHex(16)}`;

      pendingTipRef.current = { commandId, key };
      setPendingTipsterId(tipsterId);

      try {
        const response = await buyLocalDerbyTip({
          commandId,
          raceNo,
          tipsterId,
        });

        pendingTipRef.current = null;
        setWalletBalance(response.walletBalance);
        setLoadedCard((current) =>
          current?.card.raceNo === raceNo
            ? {
                ...current,
                tipsters: current.tipsters.map((tipster) =>
                  tipster.id === tipsterId
                    ? { ...tipster, tip: response.tip }
                    : tipster,
                ),
              }
            : current,
        );

        return {
          ok: true,
          replayed: response.replayed,
          walletBalance: response.walletBalance,
        };
      } catch (error) {
        const code =
          error instanceof RacingLocalError ? error.code : "UNKNOWN_ERROR";

        if (code === "IDEMPOTENCY_CONFLICT" || code === "RACE_CARD_CHANGED") {
          pendingTipRef.current = null;
        }

        // Show the wallet, or the card, as the device has it now.
        if (code === "INSUFFICIENT_BALANCE" || code === "RACE_CARD_CHANGED") {
          void loadState().catch(() => undefined);
        }

        return { ok: false, code, message: getTipErrorMessage(code) };
      } finally {
        setPendingTipsterId(null);
      }
    },
    [loadState],
  );

  return {
    buyTip,
    card,
    cardView,
    claimDailyReward,
    clockMs,
    config,
    dailyReward,
    historyVersion,
    horses,
    isStartPending,
    isStateFresh: loadStatus === "ready",
    loadStatus,
    nextPracticeNo,
    nextRaceNo,
    oddsBoard,
    pendingTipsterId,
    pointsRuns,
    practiceRuns,
    reload,
    runs,
    startPointsRace,
    startPracticeRace,
    tipsters,
    viewer,
    walletBalance,
  };
}

// Waits for `ready` so a race still on screen is on the track first, and its
// settled tickets stay hidden until the finish.
function useSoloRaceHistory(
  enabled: boolean,
  ready: boolean,
  refreshKey: string,
): RaceHistoryViewState {
  const [history, setHistory] = useState<RaceHistoryViewState>({
    errorMessage: null,
    races: [],
    status: "loading",
  });

  useEffect(() => {
    if (!enabled || !ready) {
      return;
    }

    let isActive = true;

    Promise.resolve()
      .then(() => listLocalDerbyRaces(raceHistoryLimit))
      .then((body) => {
        if (isActive) {
          setHistory({ errorMessage: null, races: body.races, status: "ready" });
        }
      })
      .catch(() => {
        if (isActive) {
          setHistory((current) => ({
            ...current,
            errorMessage: "경주 기록을 불러오지 못했습니다",
            status: "error",
          }));
        }
      });

    return () => {
      isActive = false;
    };
  }, [enabled, ready, refreshKey]);

  return enabled ? history : idleRaceHistory;
}

function useSoloBetHistory(
  enabled: boolean,
  ready: boolean,
  refreshKey: string,
): BetHistoryViewState {
  const [history, setHistory] = useState<BetHistoryViewState>({
    bets: [],
    errorMessage: null,
    status: "loading",
  });

  useEffect(() => {
    if (!enabled || !ready) {
      return;
    }

    let isActive = true;

    Promise.resolve()
      .then(() => listLocalDerbyBets(betHistoryLimit))
      .then((body) => {
        if (isActive) {
          setHistory({ bets: body.bets, errorMessage: null, status: "ready" });
        }
      })
      .catch(() => {
        if (isActive) {
          setHistory((current) => ({
            ...current,
            errorMessage: "티켓 히스토리를 불러오지 못했습니다",
            status: "error",
          }));
        }
      });

    return () => {
      isActive = false;
    };
  }, [enabled, ready, refreshKey]);

  return enabled ? history : idleBetHistory;
}

// The device's races and this session's practice races, newest first. A race
// joins only once its last horse crosses the line on screen.
function useDisplayedRaceHistory(input: {
  currentRun: SoloRaceRun | null;
  isRunFinished: boolean;
  practiceRuns: SoloRaceRun[];
  serverHistory: RaceHistoryViewState;
}): RaceHistoryViewState {
  const { currentRun, isRunFinished, practiceRuns, serverHistory } = input;
  const finishedPracticeCount =
    practiceRuns.length -
    (currentRun?.kind === "practice" && !isRunFinished ? 1 : 0);

  return useMemo(() => {
    const practiceRaces = practiceRuns
      .slice(0, finishedPracticeCount)
      .map(toSettledRaceSnapshot);

    return {
      ...serverHistory,
      races: [...practiceRaces, ...serverHistory.races]
        .sort(
          (left, right) =>
            getTimestampMs(right.finishedAt) - getTimestampMs(left.finishedAt),
        )
        .slice(0, raceHistoryLimit),
    };
  }, [finishedPracticeCount, practiceRuns, serverHistory]);
}

function getRequestErrorMessage(code: RacingLocalErrorCode) {
  switch (code) {
    case "RACE_CARD_CHANGED":
      return "출전표가 바뀌었습니다. 새 출전표를 보고 마권을 다시 담아 주세요.";
    case "INVALID_REQUEST":
      return "마권 내용을 다시 확인해 주세요.";
    case "BET_TOO_LOW":
      return "최소 금액보다 적은 마권이 있습니다.";
    case "BET_TOO_HIGH":
      return "마권 한 장의 최대 금액을 넘었습니다.";
    case "INSUFFICIENT_BALANCE":
      return "포인트가 부족합니다. 마권을 줄이거나 오늘의 포인트를 받아 주세요.";
    case "IDEMPOTENCY_CONFLICT":
      return "이전 출발 요청과 내용이 달라졌습니다. 다시 출발해 주세요.";
    default:
      return "경주를 시작하지 못했습니다. 다시 시도해 주세요.";
  }
}

function getTipErrorMessage(code: RacingLocalErrorCode) {
  switch (code) {
    case "RACE_CARD_CHANGED":
      return "출전표가 바뀌었습니다. 새 출전표의 픽을 받아 주세요.";
    case "INSUFFICIENT_BALANCE":
      return "포인트가 부족합니다. 오늘의 포인트를 받아 주세요.";
    case "IDEMPOTENCY_CONFLICT":
      return "이전 구매 요청과 내용이 달라졌습니다. 다시 시도해 주세요.";
    default:
      return "픽을 받지 못했습니다. 다시 시도해 주세요.";
  }
}

// The bet types a pick would have won, by the ticket rules.
function getTipHitLabels(entryNumbers: number[], finishOrder: number[]) {
  return RACING_TIP_BET_TYPES.filter((betType) =>
    isRacingTipHit(entryNumbers, betType, finishOrder),
  ).map((betType) => getRacingBetTypeConfig(betType).label);
}

function getStartErrorTitle(code: RacingLocalErrorCode) {
  if (code === "INSUFFICIENT_BALANCE") {
    return "포인트 부족";
  }

  return code === "RACE_CARD_CHANGED" ? "출전표 변경" : "출발 실패";
}

function buildTrackView(input: {
  lineup: RacingRaceEntrySnapshot[];
  nextIsPractice: boolean;
  nextRaceNo: number;
  run: SoloRaceRun | null;
  runPhase: RacingSoloRacePhase | null;
  visibleRunEntries: RacingRaceEntrySnapshot[] | null;
}): DerbyTrackView {
  const { run, runPhase } = input;

  if (!run || !runPhase || runPhase === "DONE" || !input.visibleRunEntries) {
    return {
      countdownMs: null,
      phase: "BETTING",
      race: {
        entries: input.lineup,
        isPractice: input.nextIsPractice,
        raceId: "lineup",
        raceNo: input.nextRaceNo,
      },
      startMs: null,
    };
  }

  return {
    countdownMs: run.timeline.startMs - run.timeline.countdownStartMs,
    phase:
      runPhase === "COUNTDOWN"
        ? "LOCKING_BETS"
        : runPhase === "RUNNING"
          ? "RUNNING"
          : "SETTLED",
    race: {
      entries: input.visibleRunEntries,
      isPractice: run.kind === "practice",
      raceId: run.raceId,
      raceNo: run.raceNo,
    },
    startMs: run.timeline.startMs,
  };
}

function getRunFeedback(
  run: SoloRaceRun | null,
  runPhase: RacingSoloRacePhase | null,
): BetFeedback | null {
  if (!run || !runPhase || runPhase === "DONE") {
    return null;
  }

  const isRunning = runPhase === "COUNTDOWN" || runPhase === "RUNNING";
  const atMs = isRunning ? run.timeline.countdownStartMs : run.timeline.finishMs;

  if (run.kind === "practice") {
    if (isRunning) {
      return {
        atMs,
        detail: "포인트와 기록 없이 진행되는 연습 경주입니다.",
        title: "연습 경주",
        tone: "pending",
      };
    }

    const winner = run.entries.find((entry) => entry.finalRank === 1);

    return {
      atMs,
      detail: winner ? `1등 ${winner.number}번 ${winner.name}` : "경주 종료",
      title: "연습 결과",
      tone: "success",
    };
  }

  if (isRunning) {
    const stake = run.tickets.reduce(
      (total, ticket) => total + Number(ticket.amount),
      0,
    );

    return {
      atMs,
      detail: `${run.tickets.length}장 · ${formatCompactPoints(stake)}P 발권 완료. 결과는 결승선에서 공개됩니다.`,
      title: "출발",
      tone: "pending",
    };
  }

  if (run.payoutTotal > 0) {
    return {
      atMs,
      detail: `${formatCompactPoints(run.payoutTotal)}P가 지급되었습니다.`,
      title: "적중",
      tone: "success",
    };
  }

  return {
    atMs,
    detail: "이번 경주에서 적중한 마권이 없습니다.",
    title: "미적중",
    tone: "error",
  };
}

function buildSoloTicketHistory(input: {
  bets: RacingLocalBetHistorySnapshot[];
  isRunFinished: boolean;
  races: RacingSettledRaceSnapshot[];
  run: SoloRaceRun | null;
}): RacingTicketHistoryItem[] {
  const { run } = input;
  const tickets = input.bets.map(buildTicketFromServerBet);
  const knownBetIds = new Set(tickets.map((ticket) => ticket.betId));

  if (run?.kind === "points") {
    for (const ticket of run.tickets) {
      if (!knownBetIds.has(ticket.betId)) {
        tickets.push(
          buildTicketFromServerBet({
            ...ticket,
            raceId: run.raceId,
            raceNo: run.raceNo,
            tableId: "solo",
          }),
        );
      }
    }
  }

  const settledRaceById = new Map(
    input.races.map((race) => [race.raceId, race]),
  );

  if (run?.kind === "points" && input.isRunFinished) {
    settledRaceById.set(run.raceId, toSettledRaceSnapshot(run));
  }

  return tickets
    .sort((left, right) => getTicketTimestamp(right) - getTicketTimestamp(left))
    .map((ticket) => {
      // The race on screen has not reached the line yet: no spoilers.
      if (run?.raceId === ticket.raceId && !input.isRunFinished) {
        return {
          ...ticket,
          outcomeDetail: "결과 대기중",
          outcomeStatus: "pending",
          projectedReturn: null,
          resultOrder: [],
        };
      }

      const settledRace = settledRaceById.get(ticket.raceId);

      return {
        ...ticket,
        ...getServerTicketOutcome(ticket),
        resultOrder: settledRace ? buildTicketResultOrder(settledRace) : [],
      };
    });
}

function buildTicketFromServerBet(
  serverBet: RacingLocalBetHistorySnapshot,
): RacingTicketItem {
  return {
    amount: parseNonNegativePointAmountText(serverBet.amount),
    betId: serverBet.betId,
    betType: serverBet.betType,
    createdAt: serverBet.createdAt,
    oddsNumerator: serverBet.oddsNumerator ?? null,
    payoutAmount: parseNonNegativePointAmountText(serverBet.payoutAmount),
    raceId: serverBet.raceId,
    raceNo: serverBet.raceNo,
    selections: serverBet.selections.map((selection) => ({
      color: getHistoryHorseColor(selection.entryNo),
      name: selection.displayName,
      number: selection.entryNo,
      raceEntryId: selection.raceEntryId,
    })),
    serverStatus: serverBet.status,
  };
}

function getServerTicketOutcome(ticket: RacingTicketItem): {
  outcomeDetail: string;
  outcomeStatus: RacingTicketOutcomeStatus;
  projectedReturn: number | null;
} {
  const selectionText =
    ticket.selections.map((selection) => `${selection.number}번`).join(" / ") ||
    "선택 없음";

  if (ticket.serverStatus === "WON") {
    return {
      outcomeDetail: `적중: ${selectionText}`,
      outcomeStatus: "won",
      projectedReturn: ticket.payoutAmount,
    };
  }

  if (ticket.serverStatus === "LOST") {
    return {
      outcomeDetail: `미적중: ${selectionText}`,
      outcomeStatus: "lost",
      projectedReturn: null,
    };
  }

  if (ticket.serverStatus === "CANCELLED") {
    return {
      outcomeDetail: "취소/환불 처리됨",
      outcomeStatus: "rejected",
      projectedReturn: ticket.payoutAmount,
    };
  }

  return {
    outcomeDetail: "결과 대기중",
    outcomeStatus: "pending",
    projectedReturn: null,
  };
}

function buildTicketResultOrder(
  settledRace: RacingSettledRaceSnapshot,
): RacingTicketResultEntry[] {
  return [...settledRace.entries]
    .sort((left, right) => left.finalRank - right.finalRank)
    .map((entry) => ({
      color: getHistoryHorseColor(entry.number),
      finalRank: entry.finalRank,
      number: entry.number,
      raceEntryId: entry.raceEntryId,
    }));
}

function getTicketTimestamp(ticket: RacingTicketItem) {
  return getTimestampMs(ticket.createdAt);
}

function getTimestampMs(value: string | null) {
  const timestamp = value ? Date.parse(value) : Number.NaN;

  return Number.isNaN(timestamp) ? 0 : timestamp;
}

function getTicketHistoryClassName(status: RacingTicketOutcomeStatus) {
  if (status === "won") {
    return styles.ticketItemWon;
  }

  if (status === "lost") {
    return styles.ticketItemLost;
  }

  if (status === "rejected") {
    return styles.ticketItemRejected;
  }

  return styles.ticketItemAwaiting;
}

function getTicketHistoryStatusLabel(status: RacingTicketOutcomeStatus) {
  if (status === "won") {
    return "적중";
  }

  if (status === "lost") {
    return "미적중";
  }

  if (status === "rejected") {
    return "취소";
  }

  return "대기중";
}

function getTicketHistoryEmptyText(
  hasWallet: boolean,
  status: HistoryStatus,
  errorMessage: string | null,
) {
  if (!hasWallet) {
    return "티켓 히스토리를 불러오는 중";
  }

  if (status === "loading") {
    return "티켓 히스토리를 불러오는 중";
  }

  if (status === "error") {
    return errorMessage ?? "티켓 히스토리를 불러오지 못했습니다";
  }

  return "아직 티켓 히스토리가 없습니다";
}

function formatTicketTime(value: string) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "--:--";
  }

  return date.toLocaleTimeString("ko-KR", {
    hour: "2-digit",
    hour12: false,
    minute: "2-digit",
    second: "2-digit",
  });
}

function getHistoryHorseColor(number: number): AssetHorse["color"] {
  const normalizedNumber = Math.max(1, Math.trunc(number));

  return (
    assetHorses[(normalizedNumber - 1) % assetHorses.length]?.color ?? "red"
  );
}

function getAvailableBetTypeConfigs(betTypes: RacingBetType[] | null) {
  const availableTypes = betTypes?.length
    ? new Set(betTypes)
    : new Set(racingBetTypeConfigs.map((config) => config.type));
  const availableConfigs = racingBetTypeConfigs.filter((config) =>
    availableTypes.has(config.type),
  );

  return availableConfigs.length > 0 ? availableConfigs : racingBetTypeConfigs;
}

function getRacingBetTypeConfig(betType: RacingBetType) {
  return (
    racingBetTypeConfigs.find((config) => config.type === betType) ??
    racingBetTypeConfigs[0]
  );
}

function getAddTicketValidation(input: {
  amountText: string;
  hasWallet: boolean;
  isStartPending: boolean;
  limits: RacingSoloConfig["bettingLimits"] | null;
  maxTickets: number;
  selectedCount: number;
  slipLength: number;
  typeConfig: RacingBetTypeConfig;
}) {
  const amount = parsePointAmountText(input.amountText);
  const minBet = parsePointAmountText(input.limits?.minBet);
  const maxBet = parsePointAmountText(input.limits?.maxBet);

  if (!input.hasWallet) {
    return "경주 정보를 불러오는 중입니다.";
  }

  if (input.isStartPending) {
    return "출발 요청을 처리하는 중입니다.";
  }

  if (input.maxTickets > 0 && input.slipLength >= input.maxTickets) {
    return `한 경주에 마권은 최대 ${input.maxTickets}장입니다.`;
  }

  if (input.selectedCount !== input.typeConfig.requiredSelections) {
    return `${input.typeConfig.label}: 말 ${input.typeConfig.requiredSelections}마리를 고르세요.`;
  }

  if (amount === null) {
    return "베팅 금액을 입력하세요.";
  }

  if (minBet !== null && amount < minBet) {
    return `최소 ${formatPoints(minBet)}P부터 베팅할 수 있습니다.`;
  }

  if (maxBet !== null && amount > maxBet) {
    return `마권 한 장은 최대 ${formatPoints(maxBet)}P입니다.`;
  }

  return null;
}

function getStartValidation(input: {
  isRaceActive: boolean;
  isReady: boolean;
  isStartPending: boolean;
  slipTotal: number;
  walletBalance: number | null;
}) {
  if (!input.isReady) {
    return "경주 정보를 불러오는 중입니다.";
  }

  if (input.isStartPending) {
    return "출발 요청을 처리하는 중입니다.";
  }

  if (input.isRaceActive) {
    return "경주가 끝나면 다음 경주를 출발할 수 있습니다.";
  }

  if (
    input.slipTotal > 0 &&
    input.walletBalance !== null &&
    input.slipTotal > input.walletBalance
  ) {
    return "포인트가 부족합니다.";
  }

  return null;
}

function parsePointAmountText(value: string | null | undefined) {
  if (!value || !/^[1-9]\d*$/.test(value.trim())) {
    return null;
  }

  const amount = Number(value);

  return Number.isSafeInteger(amount) ? amount : null;
}

function parseNonNegativePointAmountText(value: string | null | undefined) {
  if (!value || !/^\d+$/.test(value.trim())) {
    return null;
  }

  const amount = Number(value);

  return Number.isSafeInteger(amount) ? amount : null;
}

function formatPointText(value: string | null | undefined) {
  const amount = parsePointAmountText(value);

  return amount === null ? "-" : formatPoints(amount);
}

function formatPoints(value: number) {
  return new Intl.NumberFormat("en-US").format(value);
}

function formatEntryNumbers(entryNumbers: number[], ordered: boolean) {
  return entryNumbers
    .map((entryNumber) => `${entryNumber}번`)
    .join(ordered ? " → " : " · ");
}

function formatOdds(oddsNumerator: number) {
  return (oddsNumerator / RACING_ODDS_DENOMINATOR).toFixed(1);
}

// A bet type's shortest and longest odds on the card.
function formatOddsRange(odds: Map<string, number> | undefined) {
  const values = odds ? [...odds.values()] : [];

  if (values.length === 0) {
    return "x-";
  }

  return `x${formatShortOdds(Math.min(...values))}~${formatShortOdds(
    Math.max(...values),
  )}`;
}

function formatShortOdds(oddsNumerator: number) {
  const odds = oddsNumerator / RACING_ODDS_DENOMINATOR;

  return odds >= 100 ? Math.floor(odds).toString() : odds.toFixed(1);
}

// A horse button shows its own odds for a one-horse ticket, and its win odds
// as a guide for a combination.
function getHorseOddsText(
  oddsBoard: RacingCardOddsBoard | null,
  betType: RacingBetType,
  entryNumber: number,
) {
  if (!oddsBoard) {
    return "";
  }

  const isSingle = betType === "WIN" || betType === "PLACE";
  const odds = getRacingCardOddsNumerator(
    oddsBoard,
    isSingle ? betType : "WIN",
    [entryNumber],
  );

  if (odds === null) {
    return "";
  }

  return `${isSingle ? "" : "단승 "}x${formatOdds(odds)}`;
}

function getSelectionSlotLabel(config: RacingBetTypeConfig, index: number) {
  if (!config.ordered) {
    return `선택 ${index + 1}`;
  }

  return `${index + 1}등`;
}

function getBettingPhaseLabel(view: DerbyTrackView) {
  if (view.phase === "BETTING") {
    return "OPEN";
  }

  if (view.phase === "LOCKING_BETS") {
    return "LOCKED";
  }

  if (view.phase === "RUNNING") {
    return "RUNNING";
  }

  return "RESULT";
}

function getRaceLabel(race: { isPractice: boolean; raceNo: number }) {
  return race.isPractice ? `연습 ${race.raceNo}` : `Race ${race.raceNo}`;
}

function isPracticeRaceId(raceId: string) {
  return raceId.startsWith("practice-");
}

function createRandomHex(byteLength: number) {
  const bytes = new Uint8Array(byteLength);

  crypto.getRandomValues(bytes);

  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join(
    "",
  );
}

function buildDisplayHorses(
  view: DerbyTrackView,
  latestTick: SoloRaceTick | null,
  nowMs: number,
  finishMarks: SoloRaceFinishMark[],
): DisplayHorse[] {
  const race = view.race;
  const positionByEntryId = new Map(
    latestTick?.raceId === race.raceId
      ? latestTick.positions.map((position) => [position.raceEntryId, position])
      : [],
  );
  const finishMarkByEntryId = new Map(
    finishMarks
      .filter((mark) => mark.raceId === race.raceId)
      .map((mark) => [mark.raceEntryId, mark]),
  );

  return race.entries.map((entry, index) => {
    const asset = assetHorses[index % assetHorses.length];
    const position = positionByEntryId.get(entry.raceEntryId);
    const finishMark = finishMarkByEntryId.get(entry.raceEntryId);
    const rank = finishMark?.rank ?? position?.rank ?? entry.finalRank ?? null;
    const postFinishProgress = finishMark
      ? getPostFinishCoastProgress(finishMark.observedAtMs, nowMs)
      : null;
    const progress = Math.max(
      position?.progress ?? (finishMark ? 1 : 0),
      postFinishProgress ?? 0,
    );
    const isCoasting =
      postFinishProgress !== null && postFinishProgress < maxVisualRaceProgress;
    const laneIndex = Math.max(0, entry.lane - 1);

    return {
      ...asset,
      isCoasting,
      lane: entry.lane,
      name: entry.name,
      number: entry.number,
      progress: clamp(progress, 0, maxVisualRaceProgress),
      raceEntryId: entry.raceEntryId,
      rank,
      startLaneTop:
        startLaneTops[laneIndex] ?? startLaneTops[startLaneTops.length - 1],
      startX: "10.5%",
    };
  });
}

function buildRaceResultBoard(
  view: DerbyTrackView,
  finishMarks: SoloRaceFinishMark[],
): RaceResultBoard | null {
  const race = view.race;

  if (race.entries.length === 0) {
    return null;
  }

  const finishMarkByEntryId = new Map(
    finishMarks
      .filter((mark) => mark.raceId === race.raceId)
      .map((mark) => [mark.raceEntryId, mark]),
  );
  const entries = race.entries
    .map((entry, index) => {
      const finishMark = finishMarkByEntryId.get(entry.raceEntryId);
      const asset = assetHorses[index % assetHorses.length];

      return {
        color: asset.color,
        finishedAtMs: entry.finishedAtMs ?? finishMark?.finishedAtMs ?? null,
        name: entry.name,
        number: entry.number,
        raceEntryId: entry.raceEntryId,
        rank: entry.finalRank ?? finishMark?.rank ?? null,
      } satisfies RaceResultEntry;
    })
    .sort(
      (left, right) =>
        (left.rank ?? Number.MAX_SAFE_INTEGER) -
          (right.rank ?? Number.MAX_SAFE_INTEGER) ||
        (left.finishedAtMs ?? Number.MAX_SAFE_INTEGER) -
          (right.finishedAtMs ?? Number.MAX_SAFE_INTEGER) ||
        left.number - right.number,
    );
  const hasAnyResult = entries.some(
    (entry) => entry.rank !== null || entry.finishedAtMs !== null,
  );

  if (!hasAnyResult) {
    return null;
  }

  return {
    entries,
    isComplete: entries.every((entry) => entry.finishedAtMs !== null),
    isPractice: race.isPractice,
    raceId: race.raceId,
    raceNo: race.raceNo,
  };
}

function getRaceProgressPercent(progress: number) {
  return clamp(progress, 0, 1) * 100;
}

function getPostFinishCoastProgress(startedAtMs: number, nowMs: number) {
  const ratio = clamp((nowMs - startedAtMs) / postFinishCoastDurationMs, 0, 1);
  const easedRatio = 1 - Math.pow(1 - ratio, 3);

  return 1 + postFinishTrackOvershootRatio * easedRatio;
}

function getProgressHorseStyle(progress: number, index: number) {
  const rowOffsetPx = (index - 2.5) * 9;

  return {
    "--horse-progress": `${getRaceProgressPercent(progress).toFixed(2)}%`,
    "--horse-row-y": `${rowOffsetPx}px`,
  } as CSSProperties;
}

function getRunnerLaneClassName(lane: number) {
  if (lane === 1) {
    return styles.runnerLane1;
  }

  if (lane === 2) {
    return styles.runnerLane2;
  }

  if (lane === 3) {
    return styles.runnerLane3;
  }

  if (lane === 4) {
    return styles.runnerLane4;
  }

  if (lane === 5) {
    return styles.runnerLane5;
  }

  if (lane === 6) {
    return styles.runnerLane6;
  }

  if (lane === 7) {
    return styles.runnerLane7;
  }

  return styles.runnerLane8;
}

function getLeaderHorse(horses: DisplayHorse[]) {
  return [...horses].sort(
    (left, right) =>
      right.progress - left.progress ||
      (left.rank ?? Number.MAX_SAFE_INTEGER) -
        (right.rank ?? Number.MAX_SAFE_INTEGER) ||
      left.number - right.number,
  )[0];
}

function getRunnerLeftPercent(progress: number) {
  return (
    trackStartPercent +
    clamp(progress, 0, maxVisualRaceProgress) *
      (trackFinishPercent - trackStartPercent)
  );
}

function getRunnerLeftStyle(progress: number) {
  const progressValue = clamp(progress, 0, maxVisualRaceProgress);
  const leftPercent = getRunnerLeftPercent(progressValue);
  const noseOffsetPx = runnerFinishNoseOffsetPx * progressValue;

  return `calc(${leftPercent}% - ${noseOffsetPx}px)`;
}

function getRunnerPositionStyle(progress: number, trackWidthPx: number) {
  const progressValue = clamp(progress, 0, maxVisualRaceProgress);

  if (trackWidthPx <= 0) {
    return {
      left: getRunnerLeftStyle(progressValue),
      x: "0px",
    };
  }

  const leftPercent = getRunnerLeftPercent(progressValue);
  const worldWidthPx = trackWidthPx * worldScale;
  const noseOffsetPx = runnerFinishNoseOffsetPx * progressValue;
  const xPx = worldWidthPx * (leftPercent / 100) - noseOffsetPx;

  return {
    left: "0px",
    x: `${xPx.toFixed(2)}px`,
  };
}

function getCameraTranslatePercent(leaderProgress: number) {
  const leaderTrackPercent = getRunnerLeftPercent(leaderProgress);

  return clamp(
    leaderTrackPercent - leaderViewportAnchorPercent,
    0,
    maxCameraTranslatePercent,
  );
}

function getStatusLabel(view: DerbyTrackView) {
  if (view.phase === "BETTING") {
    return "READY";
  }

  if (view.phase === "LOCKING_BETS") {
    return "LOCKED";
  }

  if (view.phase === "RUNNING") {
    return "RUNNING";
  }

  return "RESULT";
}

function getStatusDetail(view: DerbyTrackView, latestTick: SoloRaceTick | null) {
  if (view.phase === "BETTING") {
    return "At the gate";
  }

  if (view.phase === "RUNNING") {
    return latestTick?.raceId === view.race.raceId
      ? `${formatLiveElapsedMs(latestTick.elapsedMs)}s live`
      : "Starting";
  }

  return getRaceLabel(view.race);
}

// The first three across the line while the others still run, for the status
// bar. A phone has only this until the last horse is in: its board would
// cover the finish.
function getFinishOrderText(board: RaceResultBoard | null) {
  const finished =
    board?.entries.filter((entry) => entry.rank !== null).slice(0, 3) ?? [];

  if (finished.length === 0) {
    return null;
  }

  return finished
    .map((entry) => `${formatKoreanRank(entry.rank)} ${entry.number}번`)
    .join(" · ");
}

function formatLiveElapsedMs(elapsedMs: number) {
  return (Math.floor(elapsedMs / 100) / 10).toFixed(1);
}

function getTimerText(view: DerbyTrackView, nowMs: number) {
  return view.phase === "BETTING"
    ? getRaceLabel(view.race)
    : getRacePhaseValue(view, nowMs);
}

// The race on the track in a word: waiting, the countdown, running, or the
// winner.
function getRacePhaseValue(view: DerbyTrackView, nowMs: number) {
  if (view.phase === "BETTING") {
    return "READY";
  }

  if (view.phase === "LOCKING_BETS") {
    const remainingMs = view.startMs === null ? 0 : view.startMs - nowMs;

    return `${Math.max(0, Math.ceil(remainingMs / 1_000))}s`;
  }

  if (view.phase === "RUNNING") {
    return "LIVE";
  }

  const winner = view.race.entries.find((entry) => entry.finalRank === 1);

  return winner ? `#${winner.number}` : "FINISH";
}

function getTimerLabel(view: DerbyTrackView) {
  if (view.phase === "BETTING") {
    return "Next race";
  }

  if (view.phase === "LOCKING_BETS") {
    return "Starts in";
  }

  if (view.phase === "RUNNING") {
    return "Track";
  }

  return "Winner";
}

function getStartCountdownOverlay(
  view: DerbyTrackView,
  nowMs: number,
): StartCountdownOverlay | null {
  if (
    view.startMs === null ||
    view.countdownMs === null ||
    (view.phase !== "LOCKING_BETS" && view.phase !== "RUNNING")
  ) {
    return null;
  }

  const remainingMs = view.startMs - nowMs;

  if (remainingMs > view.countdownMs || remainingMs < -startCountdownHoldMs) {
    return null;
  }

  const seconds = Math.max(0, Math.ceil(remainingMs / 1000));

  if (seconds === 0) {
    return {
      isStartCue: true,
      label: "Race start",
      value: "START",
    };
  }

  return {
    isStartCue: false,
    label: "Race starts in",
    value: seconds.toString(),
  };
}

function shouldPlayRaceBgm(view: DerbyTrackView, nowMs: number) {
  if (view.startMs === null) {
    return false;
  }

  if (view.phase === "RUNNING") {
    return true;
  }

  // The quick countdown has start beeps instead of the intro.
  if (view.phase !== "LOCKING_BETS" || isQuickCountdown(view)) {
    return false;
  }

  const remainingMs = view.startMs - nowMs;

  return remainingMs <= RACING_LOCAL_COUNTDOWN_MS.standard && remainingMs >= 0;
}

// A countdown shorter than the standard one, with start beeps.
function isQuickCountdown(view: DerbyTrackView) {
  return (
    view.countdownMs !== null &&
    view.countdownMs < RACING_LOCAL_COUNTDOWN_MS.standard
  );
}

// Where the soundtrack should be: the race theme lands on the start, after
// the intro at raceBgmIntroRate, and the race plays at raceBgmRaceRate.
function getRaceBgmTargetSeconds(
  view: DerbyTrackView,
  nowMs: number,
  shouldPlay: boolean,
) {
  if (!shouldPlay || view.startMs === null) {
    return null;
  }

  const sinceStartMs = nowMs - view.startMs;
  const rate = sinceStartMs < 0 ? raceBgmIntroRate : raceBgmRaceRate;

  return Math.max(0, (raceBgmLeadMs + sinceStartMs * rate) / 1_000);
}

function getRaceBgmRate(view: DerbyTrackView, nowMs: number) {
  return view.startMs !== null && nowMs < view.startMs
    ? raceBgmIntroRate
    : raceBgmRaceRate;
}

function syncRaceBgmPlaybackTime(
  audio: HTMLAudioElement,
  targetSeconds: number,
  force: boolean,
) {
  const nextTime = getNormalizedRaceBgmTimeSeconds(audio, targetSeconds);

  if (
    !force &&
    Math.abs(audio.currentTime - nextTime) <= raceBgmSyncDriftSeconds
  ) {
    return;
  }

  try {
    audio.currentTime = nextTime;
  } catch {
    return;
  }
}

function getNormalizedRaceBgmTimeSeconds(
  audio: HTMLAudioElement,
  targetSeconds: number,
) {
  const safeTargetSeconds = Math.max(0, targetSeconds);

  if (Number.isFinite(audio.duration) && audio.duration > 0) {
    return safeTargetSeconds % audio.duration;
  }

  return safeTargetSeconds;
}

function formatRank(rank: number | null) {
  if (rank === null) {
    return "-";
  }

  if (rank === 1) {
    return "1st";
  }

  if (rank === 2) {
    return "2nd";
  }

  if (rank === 3) {
    return "3rd";
  }

  return `${rank}th`;
}

function formatAverageRank(rankTotal: number, starts: number) {
  return starts > 0 ? `${(rankTotal / starts).toFixed(1)}등` : "-";
}

// The crowd's favorite first: the lower the win odds, the more popular.
function getPopularityRanks(entries: SoloRaceCard["entries"]) {
  return new Map(
    entries.map((entry) => [
      entry.number,
      1 +
        entries.filter(
          (other) => other.winOddsNumerator < entry.winOddsNumerator,
        ).length,
    ]),
  );
}

function formatKoreanRank(rank: number | null) {
  if (rank === null) {
    return "-";
  }

  return `${rank}등`;
}

function getHorseRecordRankClassName(rank: number) {
  if (rank === 1) {
    return `${styles.horseRecordRank} ${styles.horseRecordGold}`;
  }

  if (rank === 2) {
    return `${styles.horseRecordRank} ${styles.horseRecordSilver}`;
  }

  if (rank === 3) {
    return `${styles.horseRecordRank} ${styles.horseRecordBronze}`;
  }

  return styles.horseRecordRank;
}

function formatFinishTime(finishedAtMs: number | null) {
  if (finishedAtMs === null) {
    return "--.--s";
  }

  return formatCentiseconds(toCentiseconds(finishedAtMs));
}

type RaceDetailRow = {
  color: AssetHorse["color"];
  gapLabel: string;
  name: string;
  number: number;
  raceEntryId: string;
  rank: number;
  timeLabel: string;
};

// The finish order with each horse's time and its gap to the horse just
// ahead. Gaps are taken between the rounded times, so they always match the
// times shown beside them.
function buildRaceDetailRows(race: RacingSettledRaceSnapshot): RaceDetailRow[] {
  const ordered = [...race.entries].sort(
    (left, right) =>
      left.finalRank - right.finalRank ||
      left.finishedAtMs - right.finishedAtMs,
  );

  return ordered.map((entry, index) => {
    const previous = ordered[index - 1];
    const centiseconds = toCentiseconds(entry.finishedAtMs);

    return {
      color: getHistoryHorseColor(entry.number),
      gapLabel: previous
        ? `+${formatCentiseconds(
            centiseconds - toCentiseconds(previous.finishedAtMs),
          )}`
        : "—",
      name: entry.name,
      number: entry.number,
      raceEntryId: entry.raceEntryId,
      rank: entry.finalRank,
      timeLabel: formatCentiseconds(centiseconds),
    };
  });
}

function toCentiseconds(ms: number) {
  return Math.round(ms / 10);
}

function formatCentiseconds(centiseconds: number) {
  return `${(centiseconds / 100).toFixed(2)}s`;
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}
