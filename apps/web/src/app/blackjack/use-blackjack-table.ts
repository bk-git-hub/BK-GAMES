"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  BLACKJACK_LOCAL_PLAYER,
  BLACKJACK_LOCAL_TABLE_ID,
  BlackjackLocalError,
  type BlackjackLocalStep,
} from "@bk-games/shared/src/blackjack-local";
import {
  BLACKJACK_CLIENT_EVENTS,
  type BlackjackClientEvent,
  type BlackjackPlayerAction,
  type BlackjackSocketErrorPayload,
  type BlackjackTableEventPayload,
  type BlackjackTableState,
  type BlackjackWalletUpdatedPayload,
} from "@bk-games/shared/src/socket-events";

import {
  actLocalBlackjack,
  dealLocalBlackjackRound,
  leaveLocalBlackjackSeat,
  loadLocalBlackjackTable,
  placeLocalBlackjackBet,
  takeLocalBlackjackSeat,
  type LocalBlackjackCommandResult,
} from "@/lib/blackjack-local";
import { subscribeToDeviceChanges } from "@/lib/device-store";
import { createStepPlayer, type StepPlayer } from "@/lib/step-player";
import { useDeviceDailyReward } from "@/lib/use-device-daily-reward";

const eventLimit = 14;
const roundResultReviewMs = 6500;
const player = {
  id: BLACKJACK_LOCAL_PLAYER.userId,
  nickname: BLACKJACK_LOCAL_PLAYER.nickname,
} as const;

type RoundResultReview = {
  endsAt: string;
  event: BlackjackTableEventPayload;
  state: BlackjackTableState;
};

// The blackjack table on this device, in the shapes the game server's socket
// sends: table snapshots, table events and wallet updates. Commands run on the
// device engine and their steps replay at the server's pace, so the table
// plays as it did online. Another tab's changes load once nothing is playing.
export function useBlackjackTable() {
  const latestTableStateRef = useRef<BlackjackTableState | null>(null);
  const lastResultStateRef = useRef<BlackjackTableState | null>(null);
  const roundResultReviewRef = useRef<RoundResultReview | null>(null);
  const stepPlayerRef = useRef<StepPlayer<BlackjackLocalStep> | null>(null);
  const reloadRef = useRef<() => void>(() => undefined);
  const isCommandRunningRef = useRef(false);
  const hasMissedChangeRef = useRef(false);
  const [commandError, setCommandError] =
    useState<BlackjackSocketErrorPayload | null>(null);
  const [events, setEvents] = useState<BlackjackTableEventPayload[]>([]);
  const [lastWalletUpdate, setLastWalletUpdate] =
    useState<BlackjackWalletUpdatedPayload | null>(null);
  const [roundNotice, setRoundNotice] = useState<string | null>(null);
  const [roundResultReview, setRoundResultReview] =
    useState<RoundResultReview | null>(null);
  const [tableState, setTableState] = useState<BlackjackTableState | null>(
    null,
  );
  const [walletBalance, setWalletBalance] = useState<string | null>(null);
  const dailyReward = useDeviceDailyReward(setWalletBalance);

  useEffect(() => {
    let isActive = true;

    const applyTableState = (state: BlackjackTableState) => {
      latestTableStateRef.current = state;

      if (hasRoundResult(state)) {
        lastResultStateRef.current = state;
      }

      setTableState(state);
    };

    const applyEvent = (event: BlackjackTableEventPayload) => {
      setEvents((currentEvents) =>
        [event, ...currentEvents].slice(0, eventLimit),
      );

      if (event.type === "ROUND_SETTLED") {
        const resultState =
          lastResultStateRef.current ?? latestTableStateRef.current;

        if (resultState) {
          const nextReview = {
            endsAt: new Date(Date.now() + roundResultReviewMs).toISOString(),
            event,
            state: resultState,
          };

          roundResultReviewRef.current = nextReview;
          setRoundResultReview(nextReview);
        }

        setRoundNotice("Round settled. Review the result before reset.");
      }

      if (event.type === "ROUND_RESET") {
        setRoundNotice(
          roundResultReviewRef.current
            ? "Next round is ready after result review."
            : "Round reset.",
        );
      }
    };

    const reload = () => {
      hasMissedChangeRef.current = false;

      const table = loadLocalBlackjackTable();

      applyTableState(table.tableState);
      setWalletBalance(table.balance);
    };

    const stepPlayer = createStepPlayer<BlackjackLocalStep>(
      (step) => {
        applyTableState(step.state);

        if (step.event) {
          applyEvent(step.event);
        }

        for (const update of step.walletUpdates) {
          setWalletBalance(update.balance);
          setLastWalletUpdate(update);
        }
      },
      // The stored table already holds where the steps end; reading it back
      // also picks up a daily reward or another tab's change made meanwhile.
      reload,
    );

    stepPlayerRef.current = stepPlayer;
    reloadRef.current = reload;

    Promise.resolve()
      .then(() => {
        if (isActive) {
          reload();
        }
      })
      .catch(() => undefined);

    const unsubscribe = subscribeToDeviceChanges(() => {
      if (stepPlayer.isPlaying() || isCommandRunningRef.current) {
        hasMissedChangeRef.current = true;
        return;
      }

      reload();
    });

    return () => {
      isActive = false;
      unsubscribe();
      stepPlayer.stop();
      stepPlayerRef.current = null;
      reloadRef.current = () => undefined;
    };
  }, []);

  useEffect(() => {
    if (!roundResultReview) {
      return;
    }

    const timeout = window.setTimeout(() => {
      setRoundResultReview((currentReview) => {
        if (currentReview?.event.createdAt !== roundResultReview.event.createdAt) {
          return currentReview;
        }

        roundResultReviewRef.current = null;
        return null;
      });
    }, Math.max(0, new Date(roundResultReview.endsAt).getTime() - Date.now()));

    return () => window.clearTimeout(timeout);
  }, [roundResultReview]);

  // One command at a time, as the server handles a socket's commands in
  // order. A click while one runs, or while its steps still play, acted on a
  // table that is already out of date, so it is dropped. Returns whether the
  // command started.
  const runCommand = useCallback(
    (
      event: BlackjackClientEvent,
      command: () => Promise<LocalBlackjackCommandResult>,
    ) => {
      if (isCommandRunningRef.current || stepPlayerRef.current?.isPlaying()) {
        return false;
      }

      isCommandRunningRef.current = true;
      setCommandError(null);

      command()
        .then((result) => {
          stepPlayerRef.current?.play(result.steps);
        })
        .catch((error: unknown) => {
          setCommandError(toCommandError(event, error));
        })
        .finally(() => {
          isCommandRunningRef.current = false;

          if (
            hasMissedChangeRef.current &&
            !stepPlayerRef.current?.isPlaying()
          ) {
            reloadRef.current();
          }
        });

      return true;
    },
    [],
  );

  const takeSeat = useCallback(
    (seatNo: number) => {
      runCommand(BLACKJACK_CLIENT_EVENTS.SEAT_TAKE, () =>
        takeLocalBlackjackSeat(seatNo),
      );
    },
    [runCommand],
  );

  const leaveSeat = useCallback(
    (seatNo: number) => {
      runCommand(BLACKJACK_CLIENT_EVENTS.SEAT_LEAVE, () =>
        leaveLocalBlackjackSeat(seatNo),
      );
    },
    [runCommand],
  );

  // Returns whether the bet was sent.
  const placeBet = useCallback(
    (seatNo: number, amount: string) =>
      runCommand(BLACKJACK_CLIENT_EVENTS.BET_PLACE, () =>
        placeLocalBlackjackBet({
          amount,
          commandId: createCommandId("bet"),
          seatNo,
        }),
      ),
    [runCommand],
  );

  // Closes betting and deals. The server's betting timer did this online.
  const deal = useCallback(() => {
    runCommand(BLACKJACK_CLIENT_EVENTS.PLAYER_ACTION, () =>
      dealLocalBlackjackRound(createCommandId("deal")),
    );
  }, [runCommand]);

  const sendPlayerAction = useCallback(
    (input: {
      action: BlackjackPlayerAction;
      handNo?: number;
      seatNo: number;
    }) => {
      runCommand(BLACKJACK_CLIENT_EVENTS.PLAYER_ACTION, () =>
        actLocalBlackjack({
          action: input.action,
          commandId: createCommandId(input.action.toLowerCase()),
          handNo: input.handNo,
          seatNo: input.seatNo,
        }),
      );
    },
    [runCommand],
  );

  return {
    commandError,
    dailyReward,
    deal,
    events,
    lastWalletUpdate,
    leaveSeat,
    placeBet,
    player,
    roundNotice,
    roundResultReview,
    sendPlayerAction,
    tableId: BLACKJACK_LOCAL_TABLE_ID,
    tableState,
    takeSeat,
    walletBalance,
  };
}

function toCommandError(
  event: BlackjackClientEvent,
  error: unknown,
): BlackjackSocketErrorPayload {
  if (error instanceof BlackjackLocalError) {
    return { code: error.code, event, message: error.message };
  }

  return {
    code: "UNKNOWN_ERROR",
    event,
    message: "The table could not be saved on this device. Try again.",
  };
}

function createCommandId(prefix: string) {
  if (globalThis.crypto?.randomUUID) {
    return `${prefix}:${globalThis.crypto.randomUUID()}`;
  }

  return `${prefix}:${Date.now()}:${Math.random().toString(36).slice(2)}`;
}

function hasRoundResult(state: BlackjackTableState) {
  return state.seats.some(
    (seat) =>
      seat.outcome !== null ||
      seat.netAmount !== null ||
      seat.payoutAmount !== null ||
      seat.hands.some(
        (hand) =>
          hand.outcome !== null ||
          hand.netAmount !== null ||
          hand.payoutAmount !== null,
      ),
  );
}
