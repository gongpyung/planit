"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { TripFormValues } from "@/components/TripDialog";
import { createEditorAccess, UnauthorizedError } from "@/lib/editor-access";
import { addDays, dateRange, isPastTrip, todayKstIso, tripDisplayTitle } from "@/lib/format";
import { newId } from "@/lib/ids";
import { applyOps as applyTripOps } from "@/lib/ops";
import { createTripMutationCoordinator } from "@/lib/tripMutationQueue";
import type { Op, OpInput, PatchProposal, TravelMode, Trip } from "@/lib/types";

export function visitedLocalKey(tripId: string): string {
  return `planit.visited.local.${tripId}`;
}

export function visitedStopKey(dayId: string, stopId: string): string {
  return `${dayId}:${stopId}`;
}

export function checklistCheckedKey(itemId: string): string {
  return `chk:${itemId}`;
}

export function readLocalVisited(tripId: string): string[] | null {
  if (typeof window === "undefined" || !tripId) return null;
  try {
    const raw = window.localStorage.getItem(visitedLocalKey(tripId));
    if (raw === null) return null;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    return parsed.filter((item): item is string => typeof item === "string");
  } catch {
    return null;
  }
}

export function writeLocalVisited(tripId: string, visited: string[]): void {
  if (typeof window === "undefined" || !tripId) return;
  try {
    window.localStorage.setItem(visitedLocalKey(tripId), JSON.stringify(visited));
  } catch {
    // Ignore storage quota or private mode errors.
  }
}

/** Identifies stop IDs created, modified, or reordered between two trip snapshots. */
export function findTouchedStopIds(prevTrip: Trip, nextTrip: Trip): string[] {
  const prevMap = new Map<string, { dayId: string; index: number; sig: string }>();
  for (const day of prevTrip.days) {
    day.stops.forEach((stop, index) => {
      prevMap.set(stop.id, { dayId: day.id, index, sig: JSON.stringify(stop) });
    });
  }

  const touched: string[] = [];
  for (const day of nextTrip.days) {
    day.stops.forEach((stop, index) => {
      const prev = prevMap.get(stop.id);
      if (
        !prev ||
        prev.dayId !== day.id ||
        prev.index !== index ||
        prev.sig !== JSON.stringify(stop)
      ) {
        touched.push(stop.id);
      }
    });
  }
  return touched;
}

/** Updates only the visited array on the matching trip without clobbering other concurrent fields. */
export function mergeVisitedOnly(trips: Trip[], tripId: string, visited: string[]): Trip[] {
  return trips.map((t) => (t.id === tripId ? { ...t, visited } : t));
}

/** Optimistically updates travelMode on a single day within the matching trip. */
export function applyOptimisticTravelMode(
  trips: Trip[],
  tripId: string,
  dayId: string,
  travelMode: TravelMode,
): Trip[] {
  return trips.map((t) => {
    if (t.id !== tripId) return t;
    return {
      ...t,
      days: t.days.map((d) => (d.id === dayId ? { ...d, travelMode } : d)),
    };
  });
}

export type PendingTravelMode = {
  tripId: string;
  dayId: string;
  travelMode: TravelMode;
  seq: number;
};

/** Overlays pending optimistic travel modes newer than afterSeq onto a server trip snapshot. */
export function applyPendingTravelModes(
  trip: Trip,
  pending: Iterable<PendingTravelMode>,
  afterSeq = 0,
): Trip {
  const overrides = new Map<string, TravelMode>();
  for (const entry of pending) {
    if (entry.tripId === trip.id && entry.seq > afterSeq) {
      overrides.set(entry.dayId, entry.travelMode);
    }
  }
  if (overrides.size === 0) return trip;
  return {
    ...trip,
    days: trip.days.map((d) => {
      const mode = overrides.get(d.id);
      return mode !== undefined ? { ...d, travelMode: mode } : d;
    }),
  };
}

type StopMoveOp = Extract<Op, { op: "move_stop" }>;

/** Projects pending client changes without advancing the confirmed trip revision. */
export function applyPendingClientState(
  trip: Trip,
  pendingTravels: Iterable<PendingTravelMode>,
  pendingVisited: string[] | null,
  afterSeq = 0,
  pendingStopMove?: StopMoveOp,
): Trip {
  if (pendingStopMove) {
    const moved = applyTripOps(trip, [pendingStopMove]);
    if (moved.applied) trip = { ...trip, days: moved.trip.days };
  }
  const withTravel = applyPendingTravelModes(trip, pendingTravels, afterSeq);
  if (pendingVisited === null) return withTravel;
  return {
    ...withTravel,
    visited: pendingVisited,
  };
}

/** Visited writes run outside the mutation queue and do not advance the trip version. */
export function reconcileServerSnapshot(
  response: Trip,
  confirmed: Trip,
  visitedAtStart: string[],
  visitedAckAtStart: number | undefined,
  latestVisitedAck: number | undefined,
): Trip {
  if (confirmed.version > response.version) return confirmed;
  const visited = confirmed.visited;
  const visitedChanged = confirmed.version === response.version && visitedAtStart !== visited && (
    visitedAtStart.length !== visited.length || visitedAtStart.some((entry, i) => entry !== visited[i])
  );
  if (visitedAckAtStart !== latestVisitedAck || visitedChanged) return { ...response, visited };
  return response;
}

/** Returns true when a failed optimistic travel-mode update should roll back to baseline. */
export function shouldRollbackPendingTravel(
  activeSeq: number | undefined,
  mySeq: number,
  is409: boolean,
): boolean {
  if (is409) return false;
  return !(activeSeq !== undefined && activeSeq > mySeq);
}

async function readJsonSafe<T>(res: Response): Promise<(T & { error?: string }) | null> {
  return (await res.json().catch(() => null)) as (T & { error?: string }) | null;
}

export type InitialTripsState = {
  trips: Trip[];
  isEditor: boolean;
  authConfigured: boolean;
  error?: string;
};

export function useTrips(initial?: InitialTripsState) {
  const [trips, setTrips] = useState<Trip[]>(() => initial?.trips ?? []);
  const [activeTripId, setActiveTripId] = useState(() => initial?.trips[0]?.id ?? "");
  const [editorLifetime] = useState(() => createEditorAccess(initial?.isEditor ?? false));
  const [editorAccess, setEditorAccess] = useState(() => editorLifetime.signal);
  const isEditor = editorAccess !== null;
  const [authConfigured, setAuthConfigured] = useState(() => initial?.authConfigured ?? true);
  const [loading, setLoading] = useState(() => !initial);
  const [pendingCount, setPendingCount] = useState(0);
  const [error, setError] = useState(() => initial?.error ?? "");
  const [undoCounts, setUndoCounts] = useState<Record<string, number>>({});
  const [localVisitedByTrip, setLocalVisitedByTrip] = useState<Record<string, string[]>>({});

  const tripsRef = useRef<Trip[]>(initial?.trips ?? []);
  const serverTripsRef = useRef<Trip[]>(initial?.trips ?? []);
  const coordinatorRef = useRef<ReturnType<typeof createTripMutationCoordinator> | null>(null);
  const pendingTravelRef = useRef<Map<string, PendingTravelMode>>(new Map());
  const visitedAcksRef = useRef(new Map<string, number>());
  const applyingProposalsRef = useRef(new Set<string>());
  const pendingStopMovesRef = useRef(new Map<string, StopMoveOp>());
  const pendingLockRef = useRef<Promise<void> | null>(null);
  const travelSeqRef = useRef(0);
  const skipInitialFetchRef = useRef(Boolean(initial));

  const getCoordinator = useCallback(() => {
    if (!coordinatorRef.current) {
      coordinatorRef.current = createTripMutationCoordinator();
    }
    return coordinatorRef.current;
  }, []);

  const commitTrips = useCallback((updater: (prev: Trip[]) => Trip[]) => {
    const next = updater(tripsRef.current);
    tripsRef.current = next;
    setTrips(next);
  }, []);

  const activeTrip = trips.find((t) => t.id === activeTripId) ?? trips[0] ?? null;

  const withBusy = useCallback(async <T,>(task: () => Promise<T>): Promise<T> => {
    setPendingCount((count) => count + 1);
    try {
      return await task();
    } finally {
      setPendingCount((count) => Math.max(0, count - 1));
    }
  }, []);

  const projectPendingState = useCallback(
    (trip: Trip, afterSeq = 0) => applyPendingClientState(
      trip,
      pendingTravelRef.current.values(),
      getCoordinator().getPendingVisited(trip.id),
      afterSeq,
      pendingStopMovesRef.current.get(trip.id),
    ),
    [getCoordinator],
  );

  const reconcileResponse = useCallback((
    trip: Trip,
    previous: Trip | undefined,
    visitedAckAtStart: number | undefined,
  ) => {
    if (!pendingStopMovesRef.current.has(trip.id)) return trip;
    const confirmed = serverTripsRef.current.find((t) => t.id === trip.id);
    if (!confirmed) return trip;
    const visitedAtStart = previous?.visited ?? confirmed.visited;
    const latestAck = visitedAcksRef.current.get(trip.id);
    return reconcileServerSnapshot(trip, confirmed, visitedAtStart, visitedAckAtStart, latestAck);
  }, []);

  const commitServerList = useCallback((
    received: Trip[],
    atRequestStart: Trip[],
    visitedAcksAtStart: Map<string, number>,
  ) => {
    const previousById = new Map(atRequestStart.map((t) => [t.id, t]));
    const confirmedById = new Map(serverTripsRef.current.map((t) => [t.id, t]));
    const nextTrips = received.flatMap((trip) => {
      const confirmed = confirmedById.get(trip.id);
      const previous = previousById.get(trip.id);
      if (!confirmed) return previous ? [] : [trip];
      const visitedAtStart = previous?.visited ?? confirmed.visited;
      const visitedAck = visitedAcksAtStart.get(trip.id);
      const latestAck = visitedAcksRef.current.get(trip.id);
      return [reconcileServerSnapshot(trip, confirmed, visitedAtStart, visitedAck, latestAck)];
    });
    serverTripsRef.current = nextTrips;
    commitTrips(() => nextTrips.map((trip) => projectPendingState(trip)));
    setActiveTripId((prev) =>
      prev && nextTrips.some((t) => t.id === prev) ? prev : (nextTrips[0]?.id ?? ""),
    );
    return nextTrips;
  }, [commitTrips, projectPendingState]);

  const grantEditorAccess = useCallback(() => {
    setEditorAccess(editorLifetime.grant());
  }, [editorLifetime]);

  const markUnauthorized = useCallback((expected?: AbortSignal): boolean => {
    if (!editorLifetime.revoke(expected)) return false;
    setEditorAccess(null);
    return true;
  }, [editorLifetime]);

  const refreshTrips = useCallback(async (signal?: AbortSignal): Promise<Trip[]> => {
    signal?.throwIfAborted();
    const atRequestStart = serverTripsRef.current;
    const visitedAcksAtStart = new Map(visitedAcksRef.current);
    const res = await fetch("/api/trips", { cache: "no-store", signal });
    const data = await readJsonSafe<{ trips?: Trip[] }>(res);
    signal?.throwIfAborted();
    if (!res.ok || !Array.isArray(data?.trips)) {
      throw new Error(data?.error || "여행 목록을 불러오지 못했습니다.");
    }
    const nextTrips = commitServerList(data.trips, atRequestStart, visitedAcksAtStart);
    setError("");
    return nextTrips;
  }, [commitServerList]);

  useEffect(() => {
    if (skipInitialFetchRef.current) {
      skipInitialFetchRef.current = false;
      return;
    }

    const atRequestStart = serverTripsRef.current;
    const visitedAcksAtStart = new Map(visitedAcksRef.current);
    let cancelled = false;
    setLoading(true);
    setError("");

    Promise.all([
      fetch("/api/auth/session", { cache: "no-store" }).then((res) =>
        readJsonSafe<{ isEditor?: boolean; configured?: boolean }>(res),
      ),
      fetch("/api/trips", { cache: "no-store" }).then(async (res) => ({
        ok: res.ok,
        data: await readJsonSafe<{ trips?: Trip[] }>(res),
      })),
    ])
      .then(([sessionData, tripsResult]) => {
        if (cancelled) return;
        if (sessionData?.isEditor) grantEditorAccess();
        else markUnauthorized();
        setAuthConfigured(sessionData?.configured !== false);
        if (!tripsResult.ok || !Array.isArray(tripsResult.data?.trips)) {
          throw new Error(tripsResult.data?.error || "여행 목록을 불러오지 못했습니다.");
        }
        commitServerList(tripsResult.data.trips, atRequestStart, visitedAcksAtStart);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "초기 데이터를 불러오지 못했습니다.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [commitServerList, grantEditorAccess, markUnauthorized]);

  useEffect(() => {
    if (isEditor || !activeTrip?.id) return;
    const saved = readLocalVisited(activeTrip.id);
    if (saved !== null) {
      setLocalVisitedByTrip((prev) => ({ ...prev, [activeTrip.id]: saved }));
    }
  }, [isEditor, activeTrip?.id]);

  const handleApiError = useCallback(
    async (
      res: Response,
      fallback: string,
      requestAccess: AbortSignal | null,
      { reportError = true, isProposal = false, abortOnRevoke = false } = {},
    ): Promise<never> => {
      const mutationAccess = isProposal || abortOnRevoke ? requestAccess ?? undefined : undefined;
      const data = await readJsonSafe<Record<string, unknown>>(res);
      mutationAccess?.throwIfAborted();
      const message = typeof data?.error === "string" && data.error ? data.error : fallback;
      if (res.status === 401) {
        if (isProposal) throw new UnauthorizedError(message);
        if (requestAccess) markUnauthorized(requestAccess);
      }
      if (res.status === 409) {
        await refreshTrips(mutationAccess).catch(() => undefined);
        mutationAccess?.throwIfAborted();
      }
      if (reportError) setError(message);
      throw new Error(message);
    },
    [markUnauthorized, refreshTrips],
  );

  const unlock = useCallback(
    async (passcode: string): Promise<{ ok: boolean; error?: string }> => {
      while (pendingLockRef.current) {
        await pendingLockRef.current.catch(() => undefined);
      }
      const res = await fetch("/api/auth/unlock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ passcode }),
      });
      const data = await readJsonSafe<{ isEditor?: boolean }>(res);
      if (!res.ok || !data?.isEditor) {
        return {
          ok: false,
          error: data?.error || "편집 비밀번호가 맞지 않습니다.",
        };
      }
      grantEditorAccess();
      setError("");
      await refreshTrips().catch(() => undefined);
      return { ok: true };
    },
    [grantEditorAccess, refreshTrips],
  );

  const lock = useCallback(async () => {
    if (pendingLockRef.current) return false;

    const pending = withBusy(async () => {
      const res = await fetch("/api/auth/lock", { method: "POST" }).catch(() => null);
      if (!res?.ok) {
        const data = res ? await readJsonSafe(res) : null;
        throw new Error(data?.error || "읽기 전용 모드로 잠그지 못했습니다.");
      }
      markUnauthorized();
    });
    pendingLockRef.current = pending;
    try {
      await pending;
      return true;
    } finally {
      pendingLockRef.current = null;
    }
  }, [markUnauthorized, withBusy]);

  const createTrip = useCallback(
    async (values: TripFormValues): Promise<Trip> => {
      const requestAccess = editorLifetime.signal;
      return withBusy(async () => {
        const res = await fetch("/api/trips", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(values),
        });
        if (!res.ok) return handleApiError(res, "여행을 생성하지 못했습니다.", requestAccess);
        const data = await readJsonSafe<{ trip?: Trip }>(res);
        if (!data?.trip) throw new Error("생성된 여행 응답이 올바르지 않습니다.");
        const created = data.trip;
        serverTripsRef.current = [...serverTripsRef.current, created];
        commitTrips((prev) => [...prev, created]);
        setActiveTripId(created.id);
        setUndoCounts((prev) => ({ ...prev, [created.id]: 0 }));
        setError("");
        return created;
      });
    },
    [commitTrips, editorLifetime, handleApiError, withBusy],
  );

  const assertNoProposal = useCallback((tripId: string) => {
    if (applyingProposalsRef.current.has(tripId)) {
      throw new Error("일정 변경을 처리 중입니다.");
    }
  }, []);

  const updateTripMeta = useCallback(
    async (tripId: string, values: TripFormValues): Promise<Trip> => {
      assertNoProposal(tripId);
      const requestAccess = editorLifetime.signal;
      return withBusy(() =>
        getCoordinator().enqueueMutation(tripId, async () => {
          const visitedAckAtStart = visitedAcksRef.current.get(tripId);
          const current = serverTripsRef.current.find((t) => t.id === tripId);
          if (!current) throw new Error("여행을 찾을 수 없습니다.");

          const res = await fetch(`/api/trips/${encodeURIComponent(tripId)}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              expectedVersion: current.version,
              ...values,
            }),
          });
          if (!res.ok) return handleApiError(res, "여행 정보를 저장하지 못했습니다.", requestAccess);
          const data = await readJsonSafe<{ trip?: Trip }>(res);
          if (!data?.trip) throw new Error("수정된 여행 응답이 올바르지 않습니다.");
          const updated = reconcileResponse(data.trip, current, visitedAckAtStart);
          serverTripsRef.current = serverTripsRef.current.map((t) =>
            t.id === tripId ? updated : t,
          );
          const uiTrip = projectPendingState(updated);
          commitTrips((prev) => prev.map((t) => (t.id === tripId ? uiTrip : t)));
          setUndoCounts((prev) => ({ ...prev, [tripId]: (prev[tripId] ?? 0) + 1 }));
          setError("");
          return updated;
        }),
      );
    },
    [assertNoProposal, commitTrips, editorLifetime, getCoordinator, handleApiError, projectPendingState, reconcileResponse, withBusy],
  );

  const duplicateTrip = useCallback(
    async (tripId: string): Promise<Trip> => {
      const requestAccess = editorLifetime.signal;
      return withBusy(async () => {
        const source = tripsRef.current.find((t) => t.id === tripId);
        if (!source) throw new Error("복제할 여행을 찾을 수 없습니다.");

        const now = new Date().toISOString();
        const past = isPastTrip(source);
        const newStart = past ? todayKstIso() : source.startDate;
        const newEnd = past
          ? addDays(newStart ?? todayKstIso(), Math.max(0, source.days.length - 1))
          : source.endDate;
        const cloned: Trip = {
          ...source,
          id: newId("trip"),
          title: `${tripDisplayTitle(source)} (사본)`,
          startDate: newStart,
          endDate: newEnd,
          eyebrow:
            past && newStart && newEnd ? dateRange(newStart, newEnd) : source.eyebrow,
          visited: [],
          version: 1,
          createdAt: now,
          updatedAt: now,
          days: source.days.map((day, idx) => ({
            ...day,
            id: newId("day"),
            date: past && newStart ? addDays(newStart, idx) : day.date,
            stops: day.stops.map((stop) => ({
              ...stop,
              id: newId("stop"),
              tags: [...stop.tags],
            })),
          })),
        };

        const res = await fetch("/api/trips", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ importTrips: [cloned] }),
        });
        if (!res.ok) return handleApiError(res, "여행을 복제하지 못했습니다.", requestAccess);
        const data = await readJsonSafe<{ trips?: Trip[] }>(res);
        const created = data?.trips?.[0];
        if (!created) throw new Error("복제된 여행 응답이 올바르지 않습니다.");
        serverTripsRef.current = [...serverTripsRef.current, created];
        commitTrips((prev) => [...prev, created]);
        setActiveTripId(created.id);
        setUndoCounts((prev) => ({ ...prev, [created.id]: 0 }));
        setError("");
        return created;
      });
    },
    [commitTrips, editorLifetime, handleApiError, withBusy],
  );

  const deleteTrip = useCallback(
    async (tripId: string): Promise<void> => {
      const requestAccess = editorLifetime.signal;
      return withBusy(async () => {
        const res = await fetch(`/api/trips/${encodeURIComponent(tripId)}`, {
          method: "DELETE",
        });
        if (!res.ok) return handleApiError(res, "여행을 삭제하지 못했습니다.", requestAccess);
        serverTripsRef.current = serverTripsRef.current.filter((t) => t.id !== tripId);
        const remaining = tripsRef.current.filter((t) => t.id !== tripId);
        commitTrips(() => remaining);
        setActiveTripId((curr) =>
          curr === tripId ? (remaining[0]?.id ?? "") : curr,
        );
        setUndoCounts((prev) => {
          const next = { ...prev };
          delete next[tripId];
          return next;
        });
        setError("");
      });
    },
    [commitTrips, editorLifetime, handleApiError, withBusy],
  );

  const importTrips = useCallback(
    async (rawTrips: unknown[]): Promise<Trip[]> => {
      const requestAccess = editorLifetime.signal;
      return withBusy(async () => {
        const res = await fetch("/api/trips", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ importTrips: rawTrips }),
        });
        if (!res.ok) return handleApiError(res, "여행 데이터를 불러오지 못했습니다.", requestAccess);
        const data = await readJsonSafe<{ trips?: Trip[] }>(res);
        const added = data?.trips ?? [];
        if (added.length === 0) throw new Error("가져올 수 있는 여행 데이터가 없습니다.");
        serverTripsRef.current = [...serverTripsRef.current, ...added];
        commitTrips((prev) => [...prev, ...added]);
        setActiveTripId(added[0].id);
        setError("");
        return added;
      });
    },
    [commitTrips, editorLifetime, handleApiError, withBusy],
  );

  const commitOps = useCallback(
    async (
      tripId: string,
      ops: OpInput[],
      options?: { label?: string; optimisticMove?: boolean },
      proposal?: { messageId: string; access: AbortSignal },
    ): Promise<{ trip: Trip; applied: number; warnings: string[]; touchedStopIds: string[] }> => {
      const proposalAccess = proposal?.access;
      const requestAccess = proposalAccess ?? editorLifetime.signal;
      const isProposal = proposal !== undefined;

      // Apply proposals only after confirmation so revocation leaves no optimistic edits behind.
      const stopMove =
        !isProposal && options?.optimisticMove && ops.length === 1 && ops[0].op === "move_stop" ? ops[0] : undefined;
      if (stopMove) {
        if (pendingStopMovesRef.current.has(tripId)) {
          throw new Error("장소 순서를 저장하고 있습니다.");
        }
        pendingStopMovesRef.current.set(tripId, stopMove);
        commitTrips((prev) => prev.map((t) => (t.id === tripId ? projectPendingState(t) : t)));
      }

      const travelOp =
        !isProposal && ops.length === 1 && ops[0].op === "set_travel_mode" ? ops[0] : null;
      const travelKey = travelOp ? `${tripId}:${travelOp.dayId}` : null;
      const mySeq = travelOp ? ++travelSeqRef.current : 0;

      if (travelOp && travelKey) {
        pendingTravelRef.current.set(travelKey, {
          tripId,
          dayId: travelOp.dayId,
          travelMode: travelOp.travelMode,
          seq: mySeq,
        });
        commitTrips((prev) =>
          applyOptimisticTravelMode(prev, tripId, travelOp.dayId, travelOp.travelMode),
        );
      }

      return withBusy(() =>
        getCoordinator().enqueueMutation(tripId, async () => {
          let baselineTravelMode: TravelMode | undefined;
          let is409 = false;

          try {
            proposalAccess?.throwIfAborted();
            const visitedAckAtStart = visitedAcksRef.current.get(tripId);
            const current = serverTripsRef.current.find((t) => t.id === tripId);
            if (!current) throw new Error("여행을 찾을 수 없습니다.");
            baselineTravelMode = travelOp
              ? current.days.find((d) => d.id === travelOp.dayId)?.travelMode
              : undefined;

            const res = await fetch(`/api/trips/${encodeURIComponent(tripId)}/apply`, {
              method: "POST",
              signal: proposalAccess,
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                expectedVersion: current.version,
                ops,
                label: options?.label,
                proposalMessageId: proposal?.messageId,
              }),
            });
            proposalAccess?.throwIfAborted();
            if (!res.ok) {
              is409 = res.status === 409;
              if (travelKey && pendingTravelRef.current.get(travelKey)?.seq === mySeq) {
                pendingTravelRef.current.delete(travelKey);
              }
              // The proposal and drag handlers each report their own errors.
              return await handleApiError(
                res,
                "일정을 반영하지 못했습니다.",
                requestAccess,
                { reportError: !isProposal && !stopMove, isProposal },
              );
            }
            const data = await readJsonSafe<{
              trip?: Trip;
              applied?: number;
              warnings?: string[];
            }>(res);
            proposalAccess?.throwIfAborted();
            if (!data?.trip) throw new Error("반영된 일정 응답이 올바르지 않습니다.");
            const updated = reconcileResponse(data.trip, current, visitedAckAtStart);
            const applied = data.applied ?? 0;
            const touchedStopIds = findTouchedStopIds(current, updated);

            serverTripsRef.current = serverTripsRef.current.map((t) =>
              t.id === tripId ? updated : t,
            );
            if (travelKey && pendingTravelRef.current.get(travelKey)?.seq === mySeq) {
              pendingTravelRef.current.delete(travelKey);
            }
            if (stopMove) pendingStopMovesRef.current.delete(tripId);
            const uiTrip = projectPendingState(updated, mySeq);
            commitTrips((prev) => prev.map((t) => (t.id === tripId ? uiTrip : t)));
            if (applied > 0) {
              setUndoCounts((prev) => ({ ...prev, [tripId]: (prev[tripId] ?? 0) + 1 }));
            }
            setError("");
            return {
              trip: updated,
              applied,
              warnings: data.warnings ?? [],
              touchedStopIds,
            };
          } catch (err) {
            proposalAccess?.throwIfAborted();
            if (stopMove) {
              pendingStopMovesRef.current.delete(tripId);
              const confirmed = serverTripsRef.current.find((t) => t.id === tripId);
              if (confirmed) {
                const restored = projectPendingState(confirmed);
                commitTrips((prev) => prev.map((t) => (t.id === tripId ? restored : t)));
              }
            }
            const activeEntry = travelKey ? pendingTravelRef.current.get(travelKey) : undefined;
            if (travelKey && activeEntry?.seq === mySeq) {
              pendingTravelRef.current.delete(travelKey);
            }
            if (
              travelOp &&
              baselineTravelMode !== undefined &&
              shouldRollbackPendingTravel(activeEntry?.seq, mySeq, is409)
            ) {
              const rollbackTravelMode = baselineTravelMode;
              commitTrips((prev) =>
                applyOptimisticTravelMode(prev, tripId, travelOp.dayId, rollbackTravelMode),
              );
            }
            throw err;
          }
        }),
      );
    },
    [commitTrips, editorLifetime, getCoordinator, handleApiError, projectPendingState, reconcileResponse, withBusy],
  );

  const applyOps = useCallback(
    async (tripId: string, ops: OpInput[], options?: { label?: string; optimisticMove?: boolean }) => {
      assertNoProposal(tripId);
      return commitOps(tripId, ops, options);
    },
    [assertNoProposal, commitOps],
  );

  const applyProposal = useCallback(
    async (
      tripId: string,
      messageId: string,
      proposal: Pick<PatchProposal, "ops" | "summary">,
    ) => {
      const access = editorLifetime.signal;
      if (!access) throw new DOMException("Editor access was revoked.", "AbortError");
      assertNoProposal(tripId);
      applyingProposalsRef.current.add(tripId);
      try {
        return await commitOps(tripId, proposal.ops, { label: proposal.summary }, { messageId, access });
      } finally {
        applyingProposalsRef.current.delete(tripId);
      }
    },
    [assertNoProposal, commitOps, editorLifetime],
  );

  const undo = useCallback(
    async (tripId: string, expectedVersion?: number): Promise<{ trip: Trip; label: string; touchedStopIds: string[] }> => {
      assertNoProposal(tripId);
      const requestAccess = editorLifetime.signal;
      const proposalUndo = expectedVersion !== undefined;
      if (proposalUndo && !requestAccess) throw new DOMException("Editor access was revoked.", "AbortError");
      const undoAccess = proposalUndo ? requestAccess ?? undefined : undefined;
      return withBusy(() =>
        getCoordinator().enqueueMutation(tripId, async () => {
          undoAccess?.throwIfAborted();
          const visitedAckAtStart = visitedAcksRef.current.get(tripId);
          const current = serverTripsRef.current.find((t) => t.id === tripId);
          const res = await fetch(`/api/trips/${encodeURIComponent(tripId)}/undo`, {
            method: "POST",
            signal: undoAccess,
            ...(expectedVersion === undefined ? {} : {
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ expectedVersion }),
            }),
          });
          undoAccess?.throwIfAborted();
          if (res.status === 404) {
            const data = await readJsonSafe<Record<string, unknown>>(res);
            undoAccess?.throwIfAborted();
            setUndoCounts((prev) => ({ ...prev, [tripId]: 0 }));
            const message =
              typeof data?.error === "string" ? data.error : "되돌릴 변경 이력이 없습니다.";
            throw new Error(message);
          }
          if (!res.ok) return handleApiError(res, "되돌리기에 실패했습니다.", requestAccess, {
            reportError: false,
            abortOnRevoke: proposalUndo,
          });
          const data = await readJsonSafe<{ trip?: Trip; label?: string }>(res);
          undoAccess?.throwIfAborted();
          if (!data?.trip) throw new Error("되돌리기 응답이 올바르지 않습니다.");
          const restored = reconcileResponse(data.trip, current, visitedAckAtStart);
          const touchedStopIds = current ? findTouchedStopIds(current, restored) : [];

          serverTripsRef.current = serverTripsRef.current.map((t) =>
            t.id === tripId ? restored : t,
          );
          const uiTrip = projectPendingState(restored);
          commitTrips((prev) => prev.map((t) => (t.id === tripId ? uiTrip : t)));
          setUndoCounts((prev) => ({
            ...prev,
            [tripId]: Math.max(0, (prev[tripId] ?? 1) - 1),
          }));
          setError("");
          return {
            trip: restored,
            label: data.label || "최근 변경",
            touchedStopIds,
          };
        }),
      );
    },
    [assertNoProposal, commitTrips, editorLifetime, getCoordinator, handleApiError, projectPendingState, reconcileResponse, withBusy],
  );

  const getVisited = useCallback(
    (trip: Trip | null): string[] => {
      if (!trip) return [];
      if (isEditor) return trip.visited;
      return localVisitedByTrip[trip.id] ?? trip.visited;
    },
    [isEditor, localVisitedByTrip],
  );

  const toggleVisitedEntry = useCallback(
    async (
      tripId: string,
      key: string,
      errorMessage = "방문 체크를 저장하지 못했습니다.",
    ): Promise<void> => {
      const trip = tripsRef.current.find((t) => t.id === tripId);
      if (!trip) return;

      if (!isEditor) {
        const base = localVisitedByTrip[tripId] ?? readLocalVisited(tripId) ?? trip.visited;
        const next = base.includes(key)
          ? base.filter((item) => item !== key)
          : [...base, key];
        writeLocalVisited(tripId, next);
        setLocalVisitedByTrip((prev) => ({ ...prev, [tripId]: next }));
        return;
      }

      const requestAccess = editorLifetime.signal;
      const prevVisited = trip.visited;
      const nextVisited = prevVisited.includes(key)
        ? prevVisited.filter((item) => item !== key)
        : [...prevVisited, key];

      commitTrips((prev) => mergeVisitedOnly(prev, tripId, nextVisited));

      await getCoordinator().syncVisited({
        tripId,
        optimisticVisited: nextVisited,
        confirmedBaseline: prevVisited,
        send: async (visitedPayload) => {
          const res = await fetch(`/api/trips/${encodeURIComponent(tripId)}/visited`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ visited: visitedPayload }),
          });
          if (!res.ok) {
            return handleApiError(res, errorMessage, requestAccess);
          }
          const data = await readJsonSafe<{ trip?: Trip }>(res);
          const confirmedVisited = data?.trip?.visited ?? visitedPayload;
          const acks = visitedAcksRef.current;
          acks.set(tripId, (acks.get(tripId) ?? 0) + 1);
          serverTripsRef.current = mergeVisitedOnly(serverTripsRef.current, tripId, confirmedVisited);
          return confirmedVisited;
        },
        onConfirmed: (confirmedVisited) => {
          commitTrips((prev) => mergeVisitedOnly(prev, tripId, confirmedVisited));
        },
        onRollback: (baselineVisited) => {
          commitTrips((prev) => mergeVisitedOnly(prev, tripId, baselineVisited));
        },
      });
    },
    [commitTrips, editorLifetime, getCoordinator, handleApiError, isEditor, localVisitedByTrip],
  );

  const toggleVisited = useCallback(
    async (tripId: string, dayId: string, stopId: string): Promise<void> =>
      toggleVisitedEntry(tripId, visitedStopKey(dayId, stopId)),
    [toggleVisitedEntry],
  );

  const toggleChecklistItem = useCallback(
    async (tripId: string, itemId: string): Promise<void> =>
      toggleVisitedEntry(
        tripId,
        checklistCheckedKey(itemId),
        "체크 상태를 저장하지 못했습니다.",
      ),
    [toggleVisitedEntry],
  );

  const canUndo = activeTrip ? (undoCounts[activeTrip.id] ?? 0) > 0 : false;

  return {
    trips,
    activeTripId: activeTrip?.id ?? "",
    activeTrip,
    setActiveTripId,
    isEditor,
    editorAccess,
    authConfigured,
    loading,
    busy: pendingCount > 0,
    error,
    clearError: () => setError(""),
    canUndo,
    refreshTrips,
    unlock,
    lock,
    markUnauthorized,
    createTrip,
    updateTripMeta,
    duplicateTrip,
    deleteTrip,
    importTrips,
    applyOps,
    applyProposal,
    undo,
    getVisited,
    toggleVisited,
    toggleChecklistItem,
  };
}
