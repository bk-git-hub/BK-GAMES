// Plays the timed steps a device command returns, in order and at the pace the
// game server would have sent them. Every step that is due is applied at once,
// then a single timer waits for the next, so steps never run out of order
// however timers are throttled. Browser-only.

export type TimedStep = {
  // Epoch milliseconds when the step is due.
  atMs: number;
};

export type StepPlayer<TStep extends TimedStep> = {
  // Queues steps after any still waiting.
  play: (steps: readonly TStep[]) => void;
  // True while steps are waiting to be applied.
  isPlaying: () => boolean;
  // Drops the waiting steps without applying them.
  stop: () => void;
};

export function createStepPlayer<TStep extends TimedStep>(
  apply: (step: TStep) => void,
  // Called after the last waiting step is applied.
  onIdle?: () => void,
): StepPlayer<TStep> {
  let queue: TStep[] = [];
  let timer: ReturnType<typeof setTimeout> | null = null;

  const applyDueSteps = () => {
    timer = null;

    while (queue.length > 0) {
      const [next, ...rest] = queue;

      if (!next || next.atMs > Date.now()) {
        break;
      }

      queue = rest;
      apply(next);
    }

    const next = queue[0];

    if (next) {
      timer = setTimeout(applyDueSteps, Math.max(0, next.atMs - Date.now()));
    } else {
      onIdle?.();
    }
  };

  return {
    play(steps) {
      if (steps.length === 0) {
        return;
      }

      queue = [...queue, ...steps];

      if (timer === null) {
        applyDueSteps();
      }
    },
    isPlaying: () => queue.length > 0,
    stop() {
      if (timer !== null) {
        clearTimeout(timer);
      }

      timer = null;
      queue = [];
    },
  };
}
