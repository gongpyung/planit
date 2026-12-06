import { afterEach, describe, expect, it } from "vitest";
import { parseLocationHash } from "@/lib/format";
import type { ChatMessage, Trip } from "@/lib/types";
import { finalizePendingSteps, parseSseBuffer, resolveUndoableProposalId, upsertStep } from "@/lib/useAgentChat";
import {
  applyOptimisticTravelMode,
  applyPendingClientState,
  applyPendingTravelModes,
  checklistCheckedKey,
  findTouchedStopIds,
  mergeVisitedOnly,
  readLocalVisited,
  reconcileServerSnapshot,
  shouldRollbackPendingTravel,
  visitedLocalKey,
  visitedStopKey,
  writeLocalVisited,
} from "@/lib/useTrips";

const sampleTrip: Trip = {
  id: "trip-1",
  title: "삿포로",
  destination: "삿포로",
  eyebrow: "12월 17일 - 18일",
  startDate: "2026-12-17",
  endDate: "2026-12-18",
  heroImage: "",
  theme: "airbnb",
  visited: [],
  version: 1,
  createdAt: "2026-11-01T00:00:00.000Z",
  updatedAt: "2026-11-01T00:00:00.000Z",
  hotel: { name: "Hotel", displayName: "호텔", query: "Hotel" },
  days: [
    {
      id: "d1",
      date: "2026-12-17",
      title: "1일차",
      summary: "",
      travelMode: "walking",
      stops: [
        {
          id: "s1",
          time: "10:00",
          name: "오도리 공원",
          category: "관광",
          query: "Odori Park",
          note: "",
          tags: [],
        },
        {
          id: "s2",
          time: "12:00",
          name: "스스키노",
          category: "식사",
          query: "Susukino",
          note: "",
          tags: [],
        },
      ],
    },
  ],
};

describe("client helpers", () => {
  afterEach(() => {
    delete (globalThis as { window?: unknown }).window;
  });

  it("offers undo only to the tracked message with an applied proposal", () => {
    const messages: ChatMessage[] = ["m1", "m2", "pending"].map((id) => ({
      id, role: "assistant", content: "", createdAt: "2026-12-06T00:00:00Z",
      proposal: { id: `p-${id}`, summary: id, ops: [], status: id === "pending" ? "pending" : "applied" },
    }));
    expect(resolveUndoableProposalId("m2", messages)).toBe("m2");
    expect(resolveUndoableProposalId("m1", messages)).toBe("m1");
    expect(resolveUndoableProposalId(null, messages)).toBeNull();
    expect(resolveUndoableProposalId("missing", messages)).toBeNull();
    expect(resolveUndoableProposalId("pending", messages)).toBeNull();
  });

  it("parses deep-link hashes and recovers safely from malformed URI encoding", () => {
    expect(parseLocationHash("#/trip-1/d1/s2")).toEqual({
      tripId: "trip-1",
      dayId: "d1",
      stopId: "s2",
    });
    expect(parseLocationHash("#/%EA%B0%80/%EB%82%98")).toEqual({
      tripId: "가",
      dayId: "나",
      stopId: undefined,
    });
    expect(parseLocationHash("#/%E0%A4%A/d1/s1")).toEqual({
      tripId: "%E0%A4%A",
      dayId: "d1",
      stopId: "s1",
    });
    expect(parseLocationHash("")).toEqual({});
  });

  it("parses chunked SSE frames including CRLF and incomplete trailing data", () => {
    const chunk1 =
      'event: step\r\ndata: {"id":"st1","label":"검색 중","status":"running"}\r\n\r\n' +
      'event: delta\ndata: {"text":"안녕';
    const first = parseSseBuffer(chunk1);
    expect(first.events).toEqual([
      { event: "step", data: { id: "st1", label: "검색 중", status: "running" } },
    ]);
    expect(first.rest).toBe('event: delta\ndata: {"text":"안녕');

    const second = parseSseBuffer(
      `${first.rest}하세요"}\n\n: keepalive\n\nevent: done\ndata: {"messageId":"msg-9"}\n\n`,
    );
    expect(second.events).toEqual([
      { event: "delta", data: { text: "안녕하세요" } },
      { event: "done", data: { messageId: "msg-9" } },
    ]);
    expect(second.rest).toBe("");
  });

  it("detects added, updated, and reordered stop IDs between trip snapshots", () => {
    const nextTrip: Trip = {
      ...sampleTrip,
      days: [
        {
          ...sampleTrip.days[0],
          stops: [
            sampleTrip.days[0].stops[1], // moved s2 to index 0
            { ...sampleTrip.days[0].stops[0], note: "수정됨" }, // updated & moved s1
            {
              id: "s3",
              time: "15:00",
              name: "모이와야마",
              category: "전망",
              query: "Mount Moiwa",
              note: "",
              tags: [],
            },
          ],
        },
      ],
    };

    expect(findTouchedStopIds(sampleTrip, nextTrip)).toEqual(["s2", "s1", "s3"]);
    expect(findTouchedStopIds(sampleTrip, sampleTrip)).toEqual([]);
  });

  it("reads and writes read-only visited state in localStorage safely", () => {
    const store = new Map<string, string>();
    (globalThis as { window?: unknown }).window = {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, v),
      },
    };

    expect(visitedLocalKey("trip-1")).toBe("planit.visited.local.trip-1");
    expect(readLocalVisited("trip-1")).toBeNull();
    writeLocalVisited("trip-1", ["d1:s1"]);
    expect(store.get(visitedLocalKey("trip-1"))).toBe('["d1:s1"]');
    expect(readLocalVisited("trip-1")).toEqual(["d1:s1"]);
  });

  it("builds checklist visited keys under chk: prefix without colliding with stop keys", () => {
    expect(checklistCheckedKey("sp-ck-1")).toBe("chk:sp-ck-1");
    expect(checklistCheckedKey("sp-ck-1")).not.toBe(
      visitedStopKey("sp-d1", "sp-d1-s1"),
    );
    expect(checklistCheckedKey("sp-d1:sp-d1-s1")).not.toBe(
      visitedStopKey("sp-d1", "sp-d1-s1"),
    );
  });

  it("marks running steps as skipped on error/abort and drops empty assistant placeholders", () => {
    const withRunningSteps = finalizePendingSteps(
      [
        { id: "u1", role: "user", content: "질문", createdAt: "2026-11-29T00:00:00Z" },
        {
          id: "a1",
          role: "assistant",
          content: "",
          steps: [
            { id: "st1", tool: "search_naver", label: "네이버 검색", status: "done" },
            { id: "st2", tool: "lookup_place", label: "장소 조회", status: "running" },
          ],
          createdAt: "2026-11-29T00:00:01Z",
        },
      ],
      "a1",
    );
    expect(withRunningSteps).toHaveLength(2);
    expect(withRunningSteps[1].steps?.map((s) => s.status)).toEqual(["done", "skipped"]);

    const withEmptyAssistant = finalizePendingSteps(
      [
        { id: "u1", role: "user", content: "질문", createdAt: "2026-11-29T00:00:00Z" },
        { id: "a2", role: "assistant", content: "", createdAt: "2026-11-29T00:00:01Z" },
      ],
      "a2",
    );
    expect(withEmptyAssistant).toHaveLength(1);
    expect(withEmptyAssistant[0].id).toBe("u1");
  });

  it("replaces optimistic client-analyze placeholder once real server steps arrive", () => {
    const initial = [
      {
        id: "client-analyze",
        tool: "analyze" as const,
        label: "질문을 분석하고 있어요",
        status: "running" as const,
      },
    ];
    const afterServer = upsertStep(initial, {
      id: "step-1",
      tool: "google_search",
      label: "Google 웹 검색",
      queries: ["부천 날씨"],
      status: "running",
    });
    expect(afterServer).toHaveLength(1);
    expect(afterServer[0].id).toBe("step-1");
    expect(afterServer[0].queries).toEqual(["부천 날씨"]);
  });

  it("merges only visited entries without clobbering concurrent trip edits", () => {
    const editedSample: Trip = {
      ...sampleTrip,
      title: "수정된 삿포로",
      version: 5,
    };
    const next = mergeVisitedOnly([editedSample], "trip-1", ["d1:s1"]);
    expect(next[0].visited).toEqual(["d1:s1"]);
    expect(next[0].title).toBe("수정된 삿포로");
    expect(next[0].version).toBe(5);
    expect(next[0].days).toBe(editedSample.days);
  });

  it("optimistically updates travelMode only for the targeted trip and day", () => {
    const next = applyOptimisticTravelMode([sampleTrip], "trip-1", "d1", "transit");
    expect(next[0].days[0].travelMode).toBe("transit");
    expect(next[0].version).toBe(1);
    expect(applyOptimisticTravelMode([sampleTrip], "missing", "d1", "driving")).toEqual([sampleTrip]);
  });

  it("overlays only newer pending travel modes for the matching trip onto server snapshots", () => {
    const serverTrip: Trip = {
      ...sampleTrip,
      version: 2,
      days: [
        ...sampleTrip.days,
        {
          id: "d2",
          date: "2026-12-18",
          title: "2일차",
          summary: "",
          travelMode: "walking",
          stops: [],
        },
      ],
    };
    const pending = [
      { tripId: "trip-1", dayId: "d1", travelMode: "transit" as const, seq: 1 },
      { tripId: "trip-1", dayId: "d2", travelMode: "driving" as const, seq: 3 },
      { tripId: "trip-2", dayId: "d1", travelMode: "driving" as const, seq: 5 },
    ];

    const afterSeq1 = applyPendingTravelModes(serverTrip, pending, 1);
    expect(afterSeq1.days[0].travelMode).toBe("walking");
    expect(afterSeq1.days[1].travelMode).toBe("driving");

    const forNonTravelOp = applyPendingTravelModes(serverTrip, pending);
    expect(forNonTravelOp.days[0].travelMode).toBe("transit");
    expect(forNonTravelOp.days[1].travelMode).toBe("driving");

    expect(applyPendingTravelModes(serverTrip, pending, 3)).toBe(serverTrip);
  });

  it("preserves pending visited and travelMode overrides over a stale server snapshot without mutating server fields", () => {
    const serverTrip: Trip = {
      ...sampleTrip,
      title: "서버 삿포로",
      version: 7,
      visited: ["d1:s1"],
    };
    const pendingTravels = [
      { tripId: "trip-1", dayId: "d1", travelMode: "transit" as const, seq: 2 },
      { tripId: "trip-1", dayId: "d1", travelMode: "driving" as const, seq: 1 },
    ];

    // With both pending visited and newer pending travelMode (afterSeq = 1)
    const overlaid = applyPendingClientState(
      serverTrip,
      pendingTravels,
      ["d1:s1", "d1:s2"],
      1,
    );
    expect(overlaid.visited).toEqual(["d1:s1", "d1:s2"]);
    expect(overlaid.days[0].travelMode).toBe("transit");
    expect(overlaid.version).toBe(7);
    expect(overlaid.title).toBe("서버 삿포로");
    expect(overlaid.days[0].stops).toBe(serverTrip.days[0].stops);

    // Server baseline snapshot remains completely unmutated
    expect(serverTrip.visited).toEqual(["d1:s1"]);
    expect(serverTrip.days[0].travelMode).toBe("walking");
    expect(serverTrip.version).toBe(7);

    // When pendingVisited is null and no pending travelModes qualify, returns original snapshot
    expect(applyPendingClientState(serverTrip, pendingTravels, null, 2)).toBe(serverTrip);
  });

  it("replays a pending Stop move and rolls it back independently of visited and travel mode", () => {
    const move = { op: "move_stop", dayId: "d1", stopId: "s1", toIndex: 1 } as const;
    const pendingTravels = [{ tripId: sampleTrip.id, dayId: "d1", travelMode: "transit" as const, seq: 1 }];

    const updated = applyPendingClientState(sampleTrip, pendingTravels, ["d1:s2"], 0, move);
    expect(updated.days[0].stops.map((stop) => [stop.id, stop.time]))
      .toEqual([["s2", "12:00"], ["s1", "10:00"]]);
    expect(updated.visited).toEqual(["d1:s2"]);
    expect(updated.days[0].travelMode).toBe("transit");
    expect(updated.version).toBe(sampleTrip.version);
    expect(updated.updatedAt).toBe(sampleTrip.updatedAt);

    const refreshed = { ...sampleTrip, version: 2, title: "다른 편집이 반영된 여행" };
    const restored = applyPendingClientState(refreshed, pendingTravels, ["d1:s2"]);
    expect(restored.days[0].stops.map((stop) => stop.id)).toEqual(["s1", "s2"]);
    expect(restored.visited).toEqual(["d1:s2"]);
    expect(restored.days[0].travelMode).toBe("transit");
    expect(restored.title).toBe("다른 편집이 반영된 여행");
    expect(restored.version).toBe(2);
    expect(applyPendingClientState(sampleTrip, [], null, 0, { ...move, stopId: "removed" }))
      .toBe(sampleTrip);
  });

  it("keeps visited changes confirmed while a Stop move response was in flight", () => {
    const moveResponse = {
      ...sampleTrip,
      version: 2,
      days: [{ ...sampleTrip.days[0], stops: [...sampleTrip.days[0].stops].reverse() }],
    };
    const confirmed = { ...sampleTrip, visited: ["d1:s2"] };

    expect(reconcileServerSnapshot(moveResponse, confirmed, sampleTrip.visited, 0, 1))
      .toEqual({ ...moveResponse, visited: ["d1:s2"] });
    expect(reconcileServerSnapshot(moveResponse, sampleTrip, sampleTrip.visited, 0, 0)).toBe(moveResponse);
    // A stale list request can resolve after the drag has already been acknowledged.
    expect(reconcileServerSnapshot(sampleTrip, moveResponse, sampleTrip.visited, 0, 0)).toBe(moveResponse);
  });

  it("keeps a confirmed uncheck when a delayed response contains the intermediate check", () => {
    const delayed = { ...sampleTrip, version: 2, visited: ["d1:s1"] };
    const afterUncheck = { ...sampleTrip, visited: [] };
    expect(reconcileServerSnapshot(delayed, afterUncheck, sampleTrip.visited, 0, 2))
      .toEqual({ ...delayed, visited: [] });
  });

  it("keeps another editor's visited change seen by a refresh before a delayed drag response", () => {
    const delayedDrag = {
      ...sampleTrip,
      version: 2,
      days: [{ ...sampleTrip.days[0], stops: [...sampleTrip.days[0].stops].reverse() }],
    };
    const refreshed = { ...delayedDrag, visited: ["d1:s1"] };
    const confirmed = reconcileServerSnapshot(refreshed, sampleTrip, sampleTrip.visited, 1, 1);
    expect(confirmed.visited).toEqual(["d1:s1"]);
    expect(reconcileServerSnapshot(delayedDrag, confirmed, sampleTrip.visited, 1, 1))
      .toEqual({ ...delayedDrag, visited: ["d1:s1"] });
  });

  it("takes the remote uncheck from the newer of two concurrent list refreshes", () => {
    const first = { ...sampleTrip, version: 2, visited: ["d1:s1"] };
    const second = { ...sampleTrip, version: 3, visited: [], title: "새 일정" };
    const confirmed = reconcileServerSnapshot(first, sampleTrip, sampleTrip.visited, 0, 0);
    expect(confirmed.visited).toEqual(["d1:s1"]);
    expect(reconcileServerSnapshot(second, confirmed, sampleTrip.visited, 0, 0)).toBe(second);
  });

  it("accepts server visited changes after a refresh with the original visited entries", () => {
    const refreshed = { ...sampleTrip, visited: [...sampleTrip.visited] };
    const moveResponse = { ...sampleTrip, version: 2, visited: ["d1:s1"] };
    expect(reconcileServerSnapshot(moveResponse, refreshed, sampleTrip.visited, 1, 1)).toBe(moveResponse);
  });

  it("decides optimistic travelMode rollback across 409 refresh, non-409 failure, and newer pending taps", () => {
    // 409 clears mySeq before refreshTrips, so activeSeq is undefined and rollback is skipped
    expect(shouldRollbackPendingTravel(undefined, 1, true)).toBe(false);
    // Non-409 HTTP error clears mySeq before catch, so rollback still runs
    expect(shouldRollbackPendingTravel(undefined, 1, false)).toBe(true);
    // Network throw with mySeq still active rolls back
    expect(shouldRollbackPendingTravel(1, 1, false)).toBe(true);
    // Superseded by a newer tap (activeSeq > mySeq) never rolls back over the newer optimistic state
    expect(shouldRollbackPendingTravel(2, 1, false)).toBe(false);
    expect(shouldRollbackPendingTravel(2, 1, true)).toBe(false);
  });
});
