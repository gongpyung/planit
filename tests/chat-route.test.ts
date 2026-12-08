import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseSseBuffer } from "@/lib/ai/protocol";
import { SEED_TRIPS } from "@/lib/seed";

const { mockIsEditorRequest, mockTripsRepo, mockChatRepo, mockRunAgentTurn } = vi.hoisted(() => ({
  mockIsEditorRequest: vi.fn(),
  mockTripsRepo: { getTrip: vi.fn() },
  mockChatRepo: {
    getThread: vi.fn(),
    listMessages: vi.fn(),
    commitTurn: vi.fn(),
  },
  mockRunAgentTurn: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ isEditorRequest: mockIsEditorRequest }));
vi.mock("@/lib/db/trips", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/trips")>();
  return { ...actual, defaultTripsRepo: () => mockTripsRepo };
});
vi.mock("@/lib/db/chat", () => ({ defaultChatRepo: () => mockChatRepo }));
vi.mock("@/lib/ai/agent", () => ({ runAgentTurn: mockRunAgentTurn }));

import { POST } from "@/app/api/chat/route";

const sampleTrip = SEED_TRIPS[0];

function makeChatReq(body: string | ReadableStream<Uint8Array>) {
  const init: RequestInit & { duplex: "half" } = {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
    duplex: "half",
  };
  return new Request("http://localhost/api/chat", init);
}

describe("POST /api/chat route guards and SSE streaming", () => {
  const prevEnv = { ...process.env };

  beforeEach(() => {
    vi.resetAllMocks();
  });

  afterEach(() => {
    process.env = { ...prevEnv };
  });

  it("returns 401 when unauthenticated", async () => {
    mockIsEditorRequest.mockResolvedValue(false);
    const res = await POST(makeChatReq(JSON.stringify({ tripId: "trip-sapporo", message: "안녕" })));
    expect(res.status).toBe(401);
  });

  it("returns 413 and cancels reading when the streamed UTF-8 body exceeds 64KB", async () => {
    mockIsEditorRequest.mockResolvedValue(true);
    const encode = new TextEncoder();
    const chunks = [
      encode.encode('{"tripId":"trip-sapporo","message":"'),
      encode.encode("한".repeat(22 * 1024)),
      encode.encode('"}'),
    ];
    const cancel = vi.fn();
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        const chunk = chunks.shift();
        if (chunk) controller.enqueue(chunk);
        else controller.close();
      },
      cancel,
    }, { highWaterMark: 0 });

    const res = await POST(makeChatReq(stream));
    expect(res.status).toBe(413);
    expect(await res.json()).toEqual({ error: "요청 크기가 64KB 제한을 초과했습니다." });
    expect(cancel).toHaveBeenCalledOnce();
    expect(chunks).toHaveLength(1);
  });

  it("accepts exactly 64KB and decodes UTF-8 characters split between chunks", async () => {
    mockIsEditorRequest.mockResolvedValue(true);
    process.env.GEMINI_API_KEY = "test-key";
    mockTripsRepo.getTrip.mockResolvedValueOnce(null);

    const encode = new TextEncoder();
    const json = encode.encode('{"tripId":"한","message":"추천해줘"}');
    const split = encode.encode('{"tripId":"').length + 1;
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(json.subarray(0, split));
        controller.enqueue(json.subarray(split));
        controller.enqueue(new Uint8Array(64 * 1024 - json.length).fill(32));
        controller.close();
      },
    });

    const res = await POST(makeChatReq(stream));
    expect(res.status).toBe(404);
    expect(mockTripsRepo.getTrip).toHaveBeenCalledWith("한");
  });

  it("returns 400 on null, array, primitive, or invalid JSON body", async () => {
    mockIsEditorRequest.mockResolvedValue(true);
    for (const payload of ["null", "[]", '"hello"', "123", "{bad"]) {
      const res = await POST(makeChatReq(payload));
      expect(res.status).toBe(400);
    }
  });

  it("returns 400 when tripId or message is missing", async () => {
    mockIsEditorRequest.mockResolvedValue(true);
    for (const payload of [{ tripId: "trip-sapporo" }, { message: "안녕" }, { tripId: " ", message: " " }]) {
      const res = await POST(makeChatReq(JSON.stringify(payload)));
      expect(res.status).toBe(400);
    }
  });

  it("returns 503 when GEMINI_API_KEY is missing", async () => {
    mockIsEditorRequest.mockResolvedValue(true);
    delete process.env.GEMINI_API_KEY;
    const res = await POST(makeChatReq(JSON.stringify({ tripId: "trip-sapporo", message: "추천해줘" })));
    expect(res.status).toBe(503);
  });

  it("returns 404 when trip is not found", async () => {
    mockIsEditorRequest.mockResolvedValue(true);
    process.env.GEMINI_API_KEY = "test-key";
    mockTripsRepo.getTrip.mockResolvedValueOnce(null);

    const res = await POST(makeChatReq(JSON.stringify({ tripId: "missing-trip", message: "추천해줘" })));
    expect(res.status).toBe(404);
  });

  it("returns a generic 500 before streaming if history cannot be loaded", async () => {
    mockIsEditorRequest.mockResolvedValue(true);
    process.env.GEMINI_API_KEY = "test-key";
    mockTripsRepo.getTrip.mockResolvedValueOnce(sampleTrip);
    mockChatRepo.getThread.mockResolvedValueOnce({
      id: "thr-1",
      tripId: "trip-sapporo",
      title: "기존 대화",
      messageCount: 0,
      createdAt: "2026-12-06T00:00:00.000Z",
      updatedAt: "2026-12-06T00:00:00.000Z",
    });
    mockChatRepo.listMessages.mockRejectedValueOnce(new Error("database unavailable"));

    const res = await POST(
      makeChatReq(JSON.stringify({ tripId: "trip-sapporo", threadId: "thr-1", message: "추천해줘" })),
    );
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "대화 준비 중 오류가 발생했습니다." });
    expect(mockRunAgentTurn).not.toHaveBeenCalled();
  });

  it("frames delta and done including the committed thread as SSE", async () => {
    mockIsEditorRequest.mockResolvedValue(true);
    process.env.GEMINI_API_KEY = "test-key";
    mockTripsRepo.getTrip.mockResolvedValueOnce(sampleTrip);
    const thread = {
      id: "thr-1", tripId: sampleTrip.id, title: "추천해줘", messageCount: 2,
      createdAt: "2026-12-07T00:00:00Z", updatedAt: "2026-12-07T00:00:00Z",
    };
    mockChatRepo.commitTurn.mockResolvedValueOnce(thread);
    mockRunAgentTurn.mockImplementationOnce(async ({ emit }) => {
      emit("delta", { text: "답변" });
      return {
        messageId: "msg-a1", content: "답변", steps: [], sources: [], places: [], warnings: [],
      };
    });

    const res = await POST(makeChatReq(JSON.stringify({ tripId: sampleTrip.id, message: "추천해줘" })));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/event-stream");
    expect(parseSseBuffer(await res.text()).events).toEqual([
      { event: "delta", data: { text: "답변" } },
      { event: "done", data: { messageId: "msg-a1", content: "답변", steps: [], warnings: [], thread } },
    ]);
  });

  it("frames a failed commit as an SSE error with no done frame", async () => {
    mockIsEditorRequest.mockResolvedValue(true);
    process.env.GEMINI_API_KEY = "test-key";
    mockTripsRepo.getTrip.mockResolvedValueOnce(sampleTrip);
    mockRunAgentTurn.mockResolvedValueOnce({
      messageId: "msg-a1", content: "답변", steps: [], sources: [], places: [], warnings: [],
    });
    mockChatRepo.commitTurn.mockRejectedValueOnce(new Error("commit failed"));

    const res = await POST(makeChatReq(JSON.stringify({ tripId: sampleTrip.id, message: "추천해줘" })));
    expect(res.status).toBe(200);
    expect(parseSseBuffer(await res.text()).events).toEqual([
      { event: "error", data: { message: "commit failed" } },
    ]);
  });

  it("aborts runAgentTurn and skips commitTurn when the SSE stream is cancelled", async () => {
    mockIsEditorRequest.mockResolvedValue(true);
    process.env.GEMINI_API_KEY = "test-key";
    mockTripsRepo.getTrip.mockResolvedValueOnce(sampleTrip);

    let receivedSignal: AbortSignal | undefined;
    let resolveTurn!: () => void;
    const turnDone = new Promise<void>((resolve) => {
      resolveTurn = resolve;
    });

    mockRunAgentTurn.mockImplementationOnce(async ({ emit, signal }) => {
      receivedSignal = signal;
      emit("delta", { text: "진행 중..." });
      await new Promise<void>((resolve) => {
        if (signal?.aborted) return resolve();
        signal?.addEventListener("abort", () => resolve(), { once: true });
      });
      resolveTurn();
      return {
        messageId: "msg-cancelled",
        content: "진행 중...",
        steps: [],
        sources: [],
        places: [],
        warnings: [],
      };
    });

    const res = await POST(
      makeChatReq(JSON.stringify({ tripId: "trip-sapporo", message: "추천해줘" })),
    );
    expect(res.status).toBe(200);

    const reader = res.body!.getReader();
    await reader.read();
    await reader.cancel();
    await turnDone;
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(receivedSignal?.aborted).toBe(true);
    expect(mockChatRepo.commitTurn).not.toHaveBeenCalled();
  });
});
