"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  BACCARAT_LOCAL_PLAYER,
  BACCARAT_LOCAL_TABLE_ID,
  BaccaratLocalError,
  type BaccaratLocalStep,
} from "@bk-games/shared/src/baccarat-local";
import {
  BACCARAT_CLIENT_EVENTS,
  type BaccaratBetAcceptedPayload,
  type BaccaratBetRejectedPayload,
  type BaccaratBetType,
  type BaccaratRoundSettledPayload,
  type BaccaratSocketErrorPayload,
  type BaccaratTableState,
  type BaccaratWalletUpdatedPayload,
} from "@bk-games/shared/src/socket-events";

import {
  loadLocalBaccaratTable,
  playLocalBaccaratRound,
} from "@/lib/baccarat-local";
import { subscribeToDeviceChanges } from "@/lib/device-store";
import { createStepPlayer, type StepPlayer } from "@/lib/step-player";
import { useDeviceDailyReward } from "@/lib/use-device-daily-reward";

const player = {
  id: BACCARAT_LOCAL_PLAYER.userId,
  nickname: BACCARAT_LOCAL_PLAYER.nickname,
} as const;

// The baccarat table on this device, in the shapes the game server's socket
// sends. Placing a bet plays the round on the device engine; its deal, reveals
// and payout replay at the server's pace, so the table plays as it did online.
// Another tab's rounds load once nothing is playing.
export function useBaccaratTable() {
  const latestRoundIdRef = useRef<string | null>(null);
  const stepPlayerRef = useRef<StepPlayer<BaccaratLocalStep> | null>(null);
  const reloadRef = useRef<() => void>(() => undefined);
  const isCommandRunningRef = useRef(false);
  const hasMissedChangeRef = useRef(false);
  const [commandError, setCommandError] =
    useState<BaccaratSocketErrorPayload | null>(null);
  const [lastBetAccepted, setLastBetAccepted] =
    useState<BaccaratBetAcceptedPayload | null>(null);
  const [lastBetRejected, setLastBetRejected] =
    useState<BaccaratBetRejectedPayload | null>(null);
  const [lastRoundSettled, setLastRoundSettled] =
    useState<BaccaratRoundSettledPayload | null>(null);
  const [lastWalletUpdate, setLastWalletUpdate] =
    useState<BaccaratWalletUpdatedPayload | null>(null);
  const [tableState, setTableState] = useState<BaccaratTableState | null>(null);
  const [walletBalance, setWalletBalance] = useState<string | null>(null);
  const dailyReward = useDeviceDailyReward(setWalletBalance);

  useEffect(() => {
    let isActive = true;

    const applyTableState = (state: BaccaratTableState) => {
      const nextRoundId = state.round?.roundId ?? null;

      if (latestRoundIdRef.current !== nextRoundId) {
        setLastBetAccepted(null);
        setLastBetRejected(null);
        setLastRoundSettled(null);
      }

      latestRoundIdRef.current = nextRoundId;
      setTableState(state);
    };

    const reload = () => {
      hasMissedChangeRef.current = false;

      const table = loadLocalBaccaratTable();

      applyTableState(table.tableState);
      setWalletBalance(table.balance);
    };

    const stepPlayer = createStepPlayer<BaccaratLocalStep>(
      (step) => {
        applyTableState(step.state);

        if (step.betAccepted) {
          setLastBetAccepted(step.betAccepted);
          setLastBetRejected(null);
        }

        if (step.roundSettled) {
          setLastRoundSettled(step.roundSettled);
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

  // One round at a time: a bet while a round runs or still plays on screen is
  // dropped, as the server closes betting once the deal starts.
  const playRound = useCallback(
    (bet: { betType: BaccaratBetType; amount: string } | null) => {
      if (isCommandRunningRef.current || stepPlayerRef.current?.isPlaying()) {
        return null;
      }

      const commandId = createCommandId(bet ? "baccarat-bet" : "baccarat-deal");
      const roundId = latestRoundIdRef.current;

      isCommandRunningRef.current = true;
      setCommandError(null);
      setLastBetRejected(null);

      playLocalBaccaratRound({ bet, commandId })
        .then((result) => {
          stepPlayerRef.current?.play(result.steps);
        })
        .catch((error: unknown) => {
          const rejection = toCommandError(error);

          setCommandError(rejection);
          setLastBetRejected({
            code: rejection.code,
            commandId,
            createdAt: new Date().toISOString(),
            message: rejection.message,
            roundId,
            tableId: BACCARAT_LOCAL_TABLE_ID,
          });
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

      return commandId;
    },
    [],
  );

  // Returns the bet's command id, or null when a round is already running.
  const placeBet = useCallback(
    (betType: BaccaratBetType, amount: string) =>
      playRound({ amount, betType }),
    [playRound],
  );

  // Deals a round with no bet, to follow the roads before betting.
  const dealWithoutBet = useCallback(() => {
    playRound(null);
  }, [playRound]);

  return {
    commandError,
    dailyReward,
    dealWithoutBet,
    lastBetAccepted,
    lastBetRejected,
    lastRoundSettled,
    lastWalletUpdate,
    myBet: tableState?.betting.myBet ?? null,
    placeBet,
    player,
    tableId: BACCARAT_LOCAL_TABLE_ID,
    tableState,
    walletBalance,
  };
}

function toCommandError(error: unknown): BaccaratSocketErrorPayload {
  if (error instanceof BaccaratLocalError) {
    return {
      code: error.code,
      event: BACCARAT_CLIENT_EVENTS.BET_PLACE,
      message: error.message,
    };
  }

  return {
    code: "UNKNOWN_ERROR",
    event: BACCARAT_CLIENT_EVENTS.BET_PLACE,
    message: "The round could not be saved on this device. Try again.",
  };
}

function createCommandId(prefix: string) {
  if (globalThis.crypto?.randomUUID) {
    return `${prefix}:${globalThis.crypto.randomUUID()}`;
  }

  return `${prefix}:${Date.now()}:${Math.random().toString(36).slice(2)}`;
}
