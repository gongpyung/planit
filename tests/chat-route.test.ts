import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { parseSseBuffer } from "@/lib/ai/protocol";
import { SEED_TRIPS } from "@/lib/seed";
import type { ChatThread, Trip } from "@/lib/types";

const { mockIsEditorRequest, mockTripsRepo, mockChatRepo, mockRunAgentTurn } = vi.hoisted(() => ({
  mockIsEditorRequest: vi.fn(),
  mockTripsRepo: { getTrip: vi.fn() },
  mockChatRepo: {
    getThread: vi.fn(),
    createThread: vi.fn(),
    deleteThread: vi.fn(),
    listMessages: vi.fn(),
    appendTurn: vi.fn(),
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

import { POST as postChat } from "@/app/api/chat/route";

describe("POST /api/chat thread lifecycle", () => {
  const prevApiKey = process.env.GEMINI_API_KEY;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.GEMINI_API_KEY = "test-gemini-key";
    mockIsEditorRequest.mockResolvedValue(true);
    mockTripsRepo.getTrip.mockResolvedValue(structuredClone(SEED_TRIPS[0]));
  });

  afterAll(() => {
    process.env.GEMINI_API_KEY = prevApiKey;
  });

  it("lazily creates a Chat thread on first message and emits it in done", async () => {
    mockRunAgentTurn.mockResolvedValueOnce({
      messageId: "msg-a-1",
      content: "추천 맛집입니다.",
      steps: [],
    });
    mockChatRepo.createThread.mockResolvedValueOnce({
      id: "thr-new",
      tripId: "trip-sapporo",
      title: "삿포로 맛집 추천해줘",
      messageCount: 0,
      createdAt: "2026-12-07T00:00:00.000Z",
      updatedAt: "2026-12-07T00:00:00.000Z",
    });
    mockChatRepo.appendTurn.mockResolvedValueOnce(undefined);

    const res = await postChat(
      new Request("http://localhost/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ tripId: "trip-sapporo", message: "삿포로 맛집 추천해줘" }),
      }),
    );

    expect(res.status).toBe(200);
    const parsed = parseSseBuffer(await res.text());
    const doneEvent = parsed.events.find((e) => e.event === "done");
    expect(mockChatRepo.listMessages).not.toHaveBeenCalled();
    expect(mockChatRepo.createThread).toHaveBeenCalledWith(
      "trip-sapporo",
      "삿포로 맛집 추천해줘",
      expect.any(String),
    );
    expect(mockChatRepo.appendTurn).toHaveBeenCalledWith(
      "trip-sapporo",
      "thr-new",
      expect.objectContaining({ role: "user", content: "삿포로 맛집 추천해줘" }),
      expect.objectContaining({ id: "msg-a-1", role: "assistant" }),
    );
    expect((doneEvent?.data as { thread?: { id: string; messageCount: number } }).thread).toMatchObject({
      id: "thr-new",
      title: "삿포로 맛집 추천해줘",
      messageCount: 2,
    });
  });

  it("returns 404 before calling Gemini when an explicit threadId does not exist", async () => {
    mockChatRepo.getThread.mockResolvedValueOnce(null);

    const res = await postChat(
      new Request("http://localhost/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          tripId: "trip-sapporo",
          threadId: "thr-missing",
          message: "이어서 질문",
        }),
      }),
    );

    expect(res.status).toBe(404);
    expect(mockRunAgentTurn).not.toHaveBeenCalled();
  });

  it("loads thread-scoped history when resuming an existing Chat thread", async () => {
    const tripRead = Promise.withResolvers<Trip>();
    const threadRead = Promise.withResolvers<ChatThread>();
    mockTripsRepo.getTrip.mockReturnValueOnce(tripRead.promise);
    mockChatRepo.getThread.mockReturnValueOnce(threadRead.promise);
    const thread = {
      id: "thr-1",
      tripId: "trip-sapporo",
      title: "기존 대화",
      messageCount: 2,
      createdAt: "2026-12-06T00:00:00.000Z",
      updatedAt: "2026-12-06T00:00:00.000Z",
    };
    mockChatRepo.listMessages.mockResolvedValueOnce([]);
    mockRunAgentTurn.mockResolvedValueOnce({
      messageId: "msg-a-2",
      content: "이어서 답변드립니다.",
      steps: [],
    });
    mockChatRepo.appendTurn.mockResolvedValueOnce(undefined);

    const response = postChat(
      new Request("http://localhost/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          tripId: "trip-sapporo",
          threadId: "thr-1",
          message: "다음 질문",
        }),
      }),
    );

    let parsed;
    try {
      await vi.waitFor(
        () => expect(mockChatRepo.listMessages).toHaveBeenCalledWith("trip-sapporo", "thr-1", 12),
        { timeout: 300 },
      );
      expect(mockRunAgentTurn).not.toHaveBeenCalled();
    } finally {
      tripRead.resolve(structuredClone(SEED_TRIPS[0]));
      threadRead.resolve(thread);
      const res = await response;
      expect(res.status).toBe(200);
      parsed = parseSseBuffer(await res.text());
    }
    const doneEvent = parsed.events.find((e) => e.event === "done");
    expect(mockChatRepo.createThread).not.toHaveBeenCalled();
    expect((doneEvent?.data as { thread?: { id: string; messageCount: number } }).thread).toMatchObject({
      id: "thr-1",
      messageCount: 4,
    });
  });

  it("cleans up a newly created orphan thread when appendTurn fails", async () => {
    mockRunAgentTurn.mockResolvedValueOnce({
      messageId: "msg-a-3",
      content: "답변",
      steps: [],
    });
    mockChatRepo.createThread.mockResolvedValueOnce({
      id: "thr-orphan",
      tripId: "trip-sapporo",
      title: "고아 스레드 테스트",
      messageCount: 0,
      createdAt: "2026-12-07T00:00:00.000Z",
      updatedAt: "2026-12-07T00:00:00.000Z",
    });
    mockChatRepo.appendTurn.mockRejectedValueOnce(new Error("db insert failed"));
    mockChatRepo.deleteThread.mockRejectedValueOnce(new Error("cleanup failed"));

    const res = await postChat(
      new Request("http://localhost/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ tripId: "trip-sapporo", message: "고아 스레드 테스트" }),
      }),
    );

    expect(res.status).toBe(200);
    const parsed = parseSseBuffer(await res.text());
    expect(mockChatRepo.deleteThread).toHaveBeenCalledWith("trip-sapporo", "thr-orphan");
    expect(parsed.events.find((e) => e.event === "done")).toBeUndefined();
    expect(parsed.events.find((e) => e.event === "error")?.data).toEqual({
      message: "db insert failed",
    });
  });
});
