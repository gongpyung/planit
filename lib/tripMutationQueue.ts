type VisitedSyncState = {
  inFlight: boolean;
  dirty: boolean;
  latestVisited: string[];
  lastConfirmed: string[];
  send: (visited: string[]) => Promise<string[]>;
  onConfirmed: (visited: string[]) => void;
  onRollback: (visited: string[]) => void;
  activePromise: Promise<void> | null;
};

export type SyncVisitedParams = {
  tripId: string;
  optimisticVisited: string[];
  confirmedBaseline: string[];
  send: (visited: string[]) => Promise<string[]>;
  onConfirmed: (visited: string[]) => void;
  onRollback: (visited: string[]) => void;
};

/**
 * Coordinates per-trip serial mutations and coalesced visited-state syncs so
 * overlapping client requests cannot race on stale trip versions or clobber edits.
 */
export function createTripMutationCoordinator() {
  const queues = new Map<string, Promise<unknown>>();
  const visitedStates = new Map<string, VisitedSyncState>();

  function enqueueMutation<T>(tripId: string, task: () => Promise<T>): Promise<T> {
    const prev = queues.get(tripId) ?? Promise.resolve();
    const run = prev.then(
      () => task(),
      () => task(),
    );
    const tail = run.then(
      () => undefined,
      () => undefined,
    );
    queues.set(tripId, tail);
    void tail.finally(() => {
      if (queues.get(tripId) === tail) {
        queues.delete(tripId);
      }
    });
    return run;
  }

  function syncVisited(params: SyncVisitedParams): Promise<void> {
    const { tripId, optimisticVisited, confirmedBaseline, send, onConfirmed, onRollback } = params;
    let state = visitedStates.get(tripId);
    if (!state) {
      state = {
        inFlight: false,
        dirty: false,
        latestVisited: optimisticVisited,
        lastConfirmed: confirmedBaseline,
        send,
        onConfirmed,
        onRollback,
        activePromise: null,
      };
      visitedStates.set(tripId, state);
    } else if (!state.inFlight) {
      state.lastConfirmed = confirmedBaseline;
    }

    state.latestVisited = optimisticVisited;
    state.send = send;
    state.onConfirmed = onConfirmed;
    state.onRollback = onRollback;
    state.dirty = true;

    if (state.inFlight && state.activePromise) {
      return state.activePromise;
    }

    const flush = async () => {
      state!.inFlight = true;
      try {
        while (state!.dirty && visitedStates.get(tripId) === state) {
          state!.dirty = false;
          const payload = state!.latestVisited;
          try {
            const confirmed = await state!.send(payload);
            state!.lastConfirmed = confirmed;
            if (!state!.dirty && visitedStates.get(tripId) === state) {
              state!.onConfirmed(confirmed);
            }
          } catch (err) {
            if (visitedStates.get(tripId) !== state) {
              throw err;
            }
            if (state!.dirty) {
              continue;
            }
            state!.onRollback(state!.lastConfirmed);
            throw err;
          }
        }
      } finally {
        state!.inFlight = false;
        state!.activePromise = null;
        if (visitedStates.get(tripId) === state) {
          visitedStates.delete(tripId);
        }
      }
    };

    state.activePromise = flush();
    return state.activePromise;
  }

  function getPendingVisited(tripId: string): string[] | null {
    const state = visitedStates.get(tripId);
    if (!state || (!state.inFlight && !state.dirty)) return null;
    return state.latestVisited;
  }

  function reset(tripId?: string): void {
    if (tripId) {
      queues.delete(tripId);
      visitedStates.delete(tripId);
      return;
    }
    queues.clear();
    visitedStates.clear();
  }

  return {
    enqueueMutation,
    syncVisited,
    getPendingVisited,
    reset,
  };
}
