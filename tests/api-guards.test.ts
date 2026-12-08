import { beforeEach, describe, expect, it, vi } from "vitest";
import { ConflictError, NotFoundError, ReadOnlyTripError, ValidationError } from "@/lib/db/trips";
import { SEED_TRIPS } from "@/lib/seed";

const { mockIsEditorRequest, mockTripsRepo, mockChatRepo } = vi.hoisted(() => ({
  mockIsEditorRequest: vi.fn(),
  mockTripsRepo: {
    listTrips: vi.fn(),
    getTrip: vi.fn(),
    createTrip: vi.fn(),
    importTrips: vi.fn(),
    updateTripMeta: vi.fn(),
    deleteTrip: vi.fn(),
    applyTripOps: vi.fn(),
    undoTrip: vi.fn(),
    updateVisited: vi.fn(),
    createShareLink: vi.fn(),
    listShareLinks: vi.fn(),
    revokeShareLink: vi.fn(),
    getTripByShareToken: vi.fn(),
  },
  mockChatRepo: {
    listThreads: vi.fn(),
    getThread: vi.fn(),
    renameThread: vi.fn(),
    deleteThread: vi.fn(),
    listMessages: vi.fn(),
    updateProposalStatus: vi.fn(),
  },
}));

vi.mock("@/lib/auth", () => ({
  isEditorRequest: mockIsEditorRequest,
}));

vi.mock("@/lib/db/trips", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/trips")>();
  return {
    ...actual,
    defaultTripsRepo: () => mockTripsRepo,
  };
});

vi.mock("@/lib/db/chat", () => ({
  defaultChatRepo: () => mockChatRepo,
}));

import { GET as getTrips, POST as createTrip } from "@/app/api/trips/route";
import { PATCH as updateTrip, DELETE as deleteTrip } from "@/app/api/trips/[id]/route";
import { POST as applyPatch } from "@/app/api/trips/[id]/apply/route";
import { POST as undoTrip } from "@/app/api/trips/[id]/undo/route";
import { PATCH as saveVisited } from "@/app/api/trips/[id]/visited/route";
import {
  GET as listShareLinks,
  POST as createShareLink,
  DELETE as revokeShareLink,
} from "@/app/api/trips/[id]/share/route";
import {
  GET as getChat,
  PATCH as patchChat,
} from "@/app/api/trips/[id]/chat/route";
import {
  GET as getChatThread,
  PATCH as renameChatThread,
  DELETE as deleteChatThread,
} from "@/app/api/trips/[id]/chat/[threadId]/route";
import { GET as getSharedTrip } from "@/app/api/share/[token]/route";

const ctx = { params: Promise.resolve({ id: "trip-sapporo" }) };
const threadCtx = { params: Promise.resolve({ id: "trip-sapporo", threadId: "thr-1" }) };

function makeJsonReq(
  method: string,
  rawBody?: string,
  url = "http://localhost/api/trips/trip-sapporo",
) {
  return new Request(url, {
    method,
    headers: rawBody !== undefined ? { "content-type": "application/json" } : undefined,
    body: method === "GET" || method === "HEAD" ? undefined : rawBody,
  });
}

describe("Mode 1 API auth guards and validation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("accepts an empty streamed body for ordinary Undo", async () => {
    mockIsEditorRequest.mockResolvedValue(true);
    const result = { trip: SEED_TRIPS[0], label: "장소 수정" };
    mockTripsRepo.undoTrip.mockResolvedValueOnce(result);

    const req = new Request("http://localhost/api/trips/trip-sapporo/undo", {
      method: "POST",
      headers: { "Content-Length": "0" },
      body: "",
    });
    const response = await undoTrip(req, ctx);

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ label: "장소 수정" });
    expect(mockTripsRepo.undoTrip).toHaveBeenCalledWith("trip-sapporo", undefined);
  });

  it("rejects an invalid proposal Undo version and forwards a valid version", async () => {
    mockIsEditorRequest.mockResolvedValue(true);
    expect((await undoTrip(makeJsonReq("POST", '{"expectedVersion":"2"}'), ctx)).status).toBe(400);
    expect((await undoTrip(makeJsonReq("POST", '{"expectedVersion":2147483648}'), ctx)).status).toBe(400);
    expect(mockTripsRepo.undoTrip).not.toHaveBeenCalled();

    mockTripsRepo.undoTrip.mockRejectedValueOnce(new ConflictError());
    expect((await undoTrip(makeJsonReq("POST", '{"expectedVersion":2}'), ctx)).status).toBe(409);
    expect(mockTripsRepo.undoTrip).toHaveBeenCalledWith("trip-sapporo", 2);
  });

  it("returns 401 when unauthenticated for all protected endpoints", async () => {
    mockIsEditorRequest.mockResolvedValue(false);
    const req = makeJsonReq("POST", JSON.stringify({}));

    expect((await createTrip(req)).status).toBe(401);
    expect((await updateTrip(req, ctx)).status).toBe(401);
    expect((await deleteTrip(req, ctx)).status).toBe(401);
    expect((await applyPatch(req, ctx)).status).toBe(401);
    expect((await undoTrip(req, ctx)).status).toBe(401);
    expect((await saveVisited(req, ctx)).status).toBe(401);
    expect((await listShareLinks(req, ctx)).status).toBe(401);
    expect((await createShareLink(req, ctx)).status).toBe(401);
    expect((await revokeShareLink(req, ctx)).status).toBe(401);
    expect((await getChat(req, ctx)).status).toBe(401);
    expect((await patchChat(req, ctx)).status).toBe(401);
    expect((await getChatThread(req, threadCtx)).status).toBe(401);
    expect((await renameChatThread(req, threadCtx)).status).toBe(401);
    expect((await deleteChatThread(req, threadCtx)).status).toBe(401);
  });

  it("returns 400 on null, array, primitive, or invalid JSON bodies across all POST/PATCH/DELETE JSON routes", async () => {
    mockIsEditorRequest.mockResolvedValue(true);
    const badPayloads = ["null", "[]", '"string"', "123", "{invalid-json"];

    for (const payload of badPayloads) {
      expect((await createTrip(makeJsonReq("POST", payload))).status).toBe(400);
      expect((await updateTrip(makeJsonReq("PATCH", payload), ctx)).status).toBe(400);
      expect((await applyPatch(makeJsonReq("POST", payload), ctx)).status).toBe(400);
      expect((await saveVisited(makeJsonReq("PATCH", payload), ctx)).status).toBe(400);
      expect((await revokeShareLink(makeJsonReq("DELETE", payload), ctx)).status).toBe(400);
      expect((await patchChat(makeJsonReq("PATCH", payload), ctx)).status).toBe(400);
      expect((await renameChatThread(makeJsonReq("PATCH", payload), threadCtx)).status).toBe(400);
    }
    expect(
      (await renameChatThread(makeJsonReq("PATCH", JSON.stringify({ title: "   " })), threadCtx)).status,
    ).toBe(400);
  });

  it("returns 409 on version conflicts and 404 when trip/revision/share token is missing", async () => {
    mockIsEditorRequest.mockResolvedValue(true);
    const sampleTrip = structuredClone(SEED_TRIPS[0]);
    const dayId = sampleTrip.days[0].id;

    mockTripsRepo.updateTripMeta.mockRejectedValueOnce(new ConflictError());
    expect(
      (await updateTrip(makeJsonReq("PATCH", JSON.stringify({ expectedVersion: 1, title: "X" })), ctx)).status,
    ).toBe(409);

    mockTripsRepo.updateTripMeta.mockRejectedValueOnce(new NotFoundError("not found"));
    expect(
      (await updateTrip(makeJsonReq("PATCH", JSON.stringify({ expectedVersion: 1, title: "X" })), ctx)).status,
    ).toBe(404);

    mockTripsRepo.deleteTrip.mockRejectedValueOnce(new ConflictError("last trip"));
    expect((await deleteTrip(makeJsonReq("DELETE", "{}"), ctx)).status).toBe(409);

    mockTripsRepo.applyTripOps.mockRejectedValueOnce(new NotFoundError("여행을 찾을 수 없습니다."));
    expect(
      (
        await applyPatch(
          makeJsonReq(
            "POST",
            JSON.stringify({ expectedVersion: 1, ops: [{ op: "set_theme", theme: "airbnb" }] }),
          ),
          ctx,
        )
      ).status,
    ).toBe(404);

    mockTripsRepo.applyTripOps.mockRejectedValueOnce(new ValidationError("적용할 변경이 없습니다."));
    const emptyOpsRes = await applyPatch(
      makeJsonReq("POST", JSON.stringify({ expectedVersion: 1, ops: [] })),
      ctx,
    );
    expect(emptyOpsRes.status).toBe(400);
    expect(await emptyOpsRes.json()).toEqual({ error: "적용할 변경이 없습니다." });

    expect(
      (
        await applyPatch(
          makeJsonReq(
            "POST",
            JSON.stringify({
              expectedVersion: 1.5,
              ops: [{ op: "set_theme", theme: "airbnb" }],
            }),
          ),
          ctx,
        )
      ).status,
    ).toBe(400);

    expect(
      (
        await updateTrip(
          makeJsonReq("PATCH", JSON.stringify({ expectedVersion: 1.5, title: "X" })),
          ctx,
        )
      ).status,
    ).toBe(400);

    mockTripsRepo.applyTripOps.mockRejectedValueOnce(new ConflictError());
    expect(
      (
        await applyPatch(
          makeJsonReq(
            "POST",
            JSON.stringify({
              expectedVersion: 1,
              ops: [{ op: "update_day", dayId, patch: { title: "Updated" } }],
            }),
          ),
          ctx,
        )
      ).status,
    ).toBe(409);
    expect(mockTripsRepo.getTrip).not.toHaveBeenCalled();

    mockTripsRepo.undoTrip.mockRejectedValueOnce(new ConflictError());
    expect((await undoTrip(makeJsonReq("POST", "{}"), ctx)).status).toBe(409);

    mockTripsRepo.undoTrip.mockRejectedValueOnce(new NotFoundError("no revision"));
    expect((await undoTrip(makeJsonReq("POST", "{}"), ctx)).status).toBe(404);

    mockTripsRepo.updateVisited.mockRejectedValueOnce(new NotFoundError("missing"));
    expect((await saveVisited(makeJsonReq("PATCH", JSON.stringify({ visited: ["a"] })), ctx)).status).toBe(404);

    mockTripsRepo.getTripByShareToken.mockResolvedValueOnce(null);
    expect((await getSharedTrip(makeJsonReq("GET"), { params: Promise.resolve({ token: "bad" }) })).status).toBe(
      404,
    );
  });

  it("handles public GET trips, public share token, and authenticated mutations cleanly", async () => {
    const sampleTrip = structuredClone(SEED_TRIPS[0]);
    mockTripsRepo.listTrips.mockResolvedValueOnce([sampleTrip]);
    const listRes = await getTrips();
    expect(listRes.status).toBe(200);
    expect(await listRes.json()).toEqual({ trips: [sampleTrip] });

    mockTripsRepo.getTripByShareToken.mockResolvedValueOnce(sampleTrip);
    const shareGetRes = await getSharedTrip(makeJsonReq("GET"), {
      params: Promise.resolve({ token: "valid-token" }),
    });
    expect(shareGetRes.status).toBe(200);
    expect(await shareGetRes.json()).toEqual({ trip: sampleTrip });

    mockIsEditorRequest.mockResolvedValue(true);
    mockTripsRepo.createTrip.mockResolvedValueOnce(sampleTrip);
    const createRes = await createTrip(
      makeJsonReq("POST", JSON.stringify({ title: "Sapporo", startDate: "2026-12-01", endDate: "2026-12-03" })),
    );
    expect(createRes.status).toBe(201);

    mockTripsRepo.applyTripOps.mockResolvedValueOnce({ trip: sampleTrip, applied: 1, warnings: [] });
    const applyRes = await applyPatch(
      makeJsonReq(
        "POST",
        JSON.stringify({
          expectedVersion: sampleTrip.version,
          ops: [{ op: "set_theme", theme: "airbnb" }],
          proposalMessageId: "msg-1",
        }),
      ),
      ctx,
    );
    expect(applyRes.status).toBe(200);
    expect(mockTripsRepo.getTrip).not.toHaveBeenCalled();
    expect(mockTripsRepo.applyTripOps).toHaveBeenCalledWith(
      "trip-sapporo",
      sampleTrip.version,
      [{ op: "set_theme", theme: "airbnb" }],
      "일정 변경",
      { skipUnchanged: true },
    );
    expect(mockChatRepo.updateProposalStatus).toHaveBeenCalledWith("trip-sapporo", "msg-1", "applied");

    mockTripsRepo.listShareLinks.mockResolvedValueOnce([]);
    expect((await listShareLinks(makeJsonReq("GET"), ctx)).status).toBe(200);
    mockTripsRepo.createShareLink.mockResolvedValueOnce({
      token: "tok-1",
      tripId: "trip-sapporo",
      createdAt: "2026-11-29T00:00:00Z",
    });
    expect((await createShareLink(makeJsonReq("POST"), ctx)).status).toBe(201);
    mockTripsRepo.revokeShareLink.mockResolvedValueOnce(undefined);
    expect((await revokeShareLink(makeJsonReq("DELETE", JSON.stringify({ token: "tok-1" })), ctx)).status).toBe(200);

    mockChatRepo.listThreads.mockResolvedValueOnce([]);
    expect((await getChat(makeJsonReq("GET"), ctx)).status).toBe(200);

    const thr2 = {
      id: "thr-2",
      tripId: "trip-sapporo",
      title: "둘째",
      messageCount: 2,
      createdAt: "2026-12-07T01:00:00Z",
      updatedAt: "2026-12-07T01:00:00Z",
    };
    const thr1 = {
      id: "thr-1",
      tripId: "trip-sapporo",
      title: "첫째",
      messageCount: 2,
      createdAt: "2026-12-07T00:00:00Z",
      updatedAt: "2026-12-07T00:00:00Z",
    };
    mockChatRepo.listThreads.mockResolvedValueOnce([thr2, thr1]);
    mockChatRepo.listMessages.mockResolvedValueOnce([]);
    const latestChatRes = await getChat(makeJsonReq("GET"), ctx);
    expect(latestChatRes.status).toBe(200);
    expect(await latestChatRes.json()).toEqual({
      threads: [thr2, thr1],
      activeThreadId: "thr-2",
      messages: [],
    });
    expect(mockChatRepo.listMessages).toHaveBeenCalledWith("trip-sapporo", "thr-2");

    mockChatRepo.listThreads.mockResolvedValueOnce([thr2, thr1]);
    mockChatRepo.listMessages.mockResolvedValueOnce([]);
    const legacyQuery = await getChat(
      makeJsonReq("GET", undefined, "http://localhost/api/trips/trip-sapporo/chat?threadId=thr-1"),
      ctx,
    );
    expect((await legacyQuery.json()).activeThreadId).toBe("thr-2");
    mockChatRepo.updateProposalStatus.mockResolvedValueOnce(undefined);
    expect(
      (await patchChat(makeJsonReq("PATCH", JSON.stringify({ messageId: "msg-2", status: "dismissed" })), ctx)).status,
    ).toBe(200);
    mockChatRepo.getThread.mockResolvedValueOnce({
      id: "thr-1",
      tripId: "trip-sapporo",
      title: "기존",
      messageCount: 0,
      createdAt: "2026-12-07T00:00:00Z",
      updatedAt: "2026-12-07T00:00:00Z",
    });
    mockChatRepo.listMessages.mockResolvedValueOnce([]);
    expect((await getChatThread(makeJsonReq("GET"), threadCtx)).status).toBe(200);
    mockChatRepo.renameThread.mockResolvedValueOnce({
      id: "thr-1",
      tripId: "trip-sapporo",
      title: "새 이름",
      messageCount: 0,
      createdAt: "2026-12-07T00:00:00Z",
      updatedAt: "2026-12-07T00:00:00Z",
    });
    expect(
      (await renameChatThread(makeJsonReq("PATCH", JSON.stringify({ title: "새 이름" })), threadCtx)).status,
    ).toBe(200);
    mockChatRepo.deleteThread.mockResolvedValueOnce(undefined);
    expect((await deleteChatThread(makeJsonReq("DELETE"), threadCtx)).status).toBe(200);
  });

  it("returns 404 when chat thread is missing or chat message has no stored proposal", async () => {
    mockIsEditorRequest.mockResolvedValue(true);
    mockChatRepo.getThread.mockResolvedValueOnce(null);
    expect((await getChatThread(makeJsonReq("GET"), threadCtx)).status).toBe(404);

    mockChatRepo.renameThread.mockRejectedValueOnce(new NotFoundError("대화 기록을 찾을 수 없습니다."));
    expect(
      (await renameChatThread(makeJsonReq("PATCH", JSON.stringify({ title: "새 이름" })), threadCtx)).status,
    ).toBe(404);

    mockChatRepo.deleteThread.mockRejectedValueOnce(new NotFoundError("대화 기록을 찾을 수 없습니다."));
    expect((await deleteChatThread(makeJsonReq("DELETE"), threadCtx)).status).toBe(404);

    mockChatRepo.updateProposalStatus.mockRejectedValueOnce(
      new NotFoundError("제안 메시지를 찾을 수 없습니다."),
    );

    const res = await patchChat(
      makeJsonReq("PATCH", JSON.stringify({ messageId: "missing", status: "dismissed" })),
      ctx,
    );
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "제안 메시지를 찾을 수 없습니다." });
  });

  it("returns generic 500 error on GET /api/trips failure and keeps apply 200 with warning if proposal status update fails", async () => {
    mockTripsRepo.listTrips.mockRejectedValueOnce(new Error("postgres://secret:leak@db.internal"));
    const listErrRes = await getTrips();
    expect(listErrRes.status).toBe(500);
    expect(await listErrRes.json()).toEqual({ error: "여행 목록을 불러오지 못했습니다." });

    mockIsEditorRequest.mockResolvedValue(true);
    const sampleTrip = structuredClone(SEED_TRIPS[0]);
    mockTripsRepo.applyTripOps.mockResolvedValueOnce({ trip: sampleTrip, applied: 1, warnings: [] });
    mockChatRepo.updateProposalStatus.mockRejectedValueOnce(new Error("chat update failed"));

    const applyRes = await applyPatch(
      makeJsonReq(
        "POST",
        JSON.stringify({
          expectedVersion: sampleTrip.version,
          ops: [{ op: "set_theme", theme: "airbnb" }],
          proposalMessageId: "msg-1",
        }),
      ),
      ctx,
    );
    expect(applyRes.status).toBe(200);
    const applyBody = await applyRes.json();
    expect(applyBody.applied).toBe(1);
    expect(applyBody.warnings).toContain("제안 카드 상태를 업데이트하지 못했습니다.");
  });

  it("returns 403 when mutating, undoing, or deleting a past read-only trip", async () => {
    mockIsEditorRequest.mockResolvedValue(true);
    const pastTrip = structuredClone(SEED_TRIPS[1]); // Sydney 2026-04-30 ~ 2026-05-05
    const sydneyCtx = { params: Promise.resolve({ id: pastTrip.id }) };

    mockTripsRepo.updateTripMeta.mockRejectedValueOnce(new ReadOnlyTripError());
    expect(
      (
        await updateTrip(
          makeJsonReq("PATCH", JSON.stringify({ expectedVersion: 1, title: "수정" })),
          sydneyCtx,
        )
      ).status,
    ).toBe(403);

    mockTripsRepo.deleteTrip.mockRejectedValueOnce(new ReadOnlyTripError());
    expect((await deleteTrip(makeJsonReq("DELETE", "{}"), sydneyCtx)).status).toBe(403);

    mockTripsRepo.undoTrip.mockRejectedValueOnce(new ReadOnlyTripError());
    expect((await undoTrip(makeJsonReq("POST", "{}"), sydneyCtx)).status).toBe(403);

    mockTripsRepo.applyTripOps.mockRejectedValueOnce(new ReadOnlyTripError());
    const applyRes = await applyPatch(
      makeJsonReq(
        "POST",
        JSON.stringify({
          expectedVersion: pastTrip.version,
          ops: [{ op: "set_theme", theme: "ocean" }],
        }),
      ),
      sydneyCtx,
    );
    expect(applyRes.status).toBe(403);
    expect(mockTripsRepo.getTrip).not.toHaveBeenCalled();
  });
});
