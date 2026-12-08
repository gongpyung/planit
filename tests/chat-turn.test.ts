import { describe, expect, it, vi } from "vitest";
import type { AgentTurnResult, runAgentTurn } from "@/lib/ai/agent";
import type { AgentEmitter } from "@/lib/ai/protocol";
import { prepareChatTurn } from "@/lib/chat-turn";
import type { createChatRepo } from "@/lib/db/chat";
import { NotFoundError } from "@/lib/db/trips";
import { sapporoTrip } from "@/lib/seed/sapporo";
import type { ChatMessage, ChatThread, Trip } from "@/lib/types";

const input = { apiKey: "test-key", tripId: sapporoTrip.id, threadId: null, message: "스프카레 추천" };
const thread: ChatThread = {
  id: "thr-1",
  tripId: input.tripId,
  title: "기존 대화",
  createdAt: "2026-12-06T00:00:00Z",
  updatedAt: "2026-12-06T00:01:00Z",
  messageCount: 2,
};
const committed = { ...thread, title: "DB의 제목", messageCount: 8 };
const proposal = { id: "prop-1", summary: "가게 추가", ops: [], status: "pending" } as const;
const answer: AgentTurnResult = {
  messageId: "msg-a1",
  content: "이 가게를 추천합니다.",
  steps: [],
  sources: [{ provider: "google", title: "공식 홈페이지", url: "https://example.com" }],
  places: [],
  proposal: { ...proposal, ops: [] },
  warnings: ["영업시간을 확인하세요."],
};

function setup() {
  type ChatRepo = ReturnType<typeof createChatRepo>;
  const deps = {
    getTrip: vi.fn<(id: string) => Promise<Trip | null>>().mockResolvedValue(sapporoTrip),
    chat: {
      getThread: vi.fn<ChatRepo["getThread"]>().mockResolvedValue(thread),
      listMessages: vi.fn<ChatRepo["listMessages"]>().mockResolvedValue([]),
      commitTurn: vi.fn<ChatRepo["commitTurn"]>().mockResolvedValue(committed),
    },
    runAgent: vi.fn<typeof runAgentTurn>().mockResolvedValue(answer),
  };
  const emit = vi.fn<AgentEmitter>();
  const abort = new AbortController();
  return { deps, emit, abort };
}

describe("server Chat thread turn", () => {
  it("starts all three reads before any completes, then runs with scoped history", async () => {
    const { deps, emit, abort } = setup();
    const tripRead = Promise.withResolvers<Trip>();
    const threadRead = Promise.withResolvers<ChatThread>();
    const historyRead = Promise.withResolvers<ChatMessage[]>();
    deps.getTrip.mockReturnValueOnce(tripRead.promise);
    deps.chat.getThread.mockReturnValueOnce(threadRead.promise);
    deps.chat.listMessages.mockReturnValueOnce(historyRead.promise);

    const preparing = prepareChatTurn(deps, { ...input, threadId: thread.id });
    expect(deps.getTrip).toHaveBeenCalledWith(input.tripId);
    expect(deps.chat.getThread).toHaveBeenCalledWith(input.tripId, thread.id);
    expect(deps.chat.listMessages).toHaveBeenCalledWith(input.tripId, thread.id, 12);
    expect(deps.runAgent).not.toHaveBeenCalled();

    const history: ChatMessage[] = [{
      id: "prev", role: "assistant", content: "지난 답변", createdAt: thread.createdAt,
    }];
    tripRead.resolve(sapporoTrip);
    threadRead.resolve(thread);
    historyRead.resolve(history);
    await (await preparing)(emit, abort.signal);
    expect(deps.runAgent.mock.calls[0][0]).toMatchObject({ history, userMessage: input.message });
    expect(deps.chat.commitTurn.mock.calls[0][0].target).toEqual({ threadId: thread.id });
  });

  it("defers the first thread write and emits done with the committed thread", async () => {
    const { deps, emit, abort } = setup();
    const result = Promise.withResolvers<AgentTurnResult>();
    const commitStarted = Promise.withResolvers<void>();
    const save = Promise.withResolvers<ChatThread>();
    deps.runAgent.mockReturnValueOnce(result.promise);
    deps.chat.commitTurn.mockImplementationOnce(() => {
      commitStarted.resolve();
      return save.promise;
    });
    const run = await prepareChatTurn(deps, input);
    const running = run(emit, abort.signal);
    expect(deps.chat.getThread).not.toHaveBeenCalled();
    expect(deps.chat.listMessages).not.toHaveBeenCalled();
    expect(deps.chat.commitTurn).not.toHaveBeenCalled();

    result.resolve(answer);
    await commitStarted.promise;
    expect(deps.chat.commitTurn).toHaveBeenCalledExactlyOnceWith({
      tripId: input.tripId,
      target: { title: "스프카레 추천" },
      userMessage: { id: expect.stringMatching(/^msg-/), content: input.message },
      assistantMessage: {
        id: answer.messageId,
        content: answer.content,
        steps: answer.steps,
        sources: answer.sources,
        places: answer.places,
        clarification: undefined,
        proposal: answer.proposal,
        warnings: answer.warnings,
      },
    });
    expect(emit).not.toHaveBeenCalled();

    save.resolve(committed);
    await running;
    expect(emit).toHaveBeenCalledExactlyOnceWith("done", {
      messageId: answer.messageId,
      content: answer.content,
      steps: answer.steps,
      warnings: answer.warnings,
      thread: committed,
    });
  });

  it.each([
    { endDate: "2000-01-02", readOnly: true },
    { endDate: "2099-01-02", readOnly: false },
  ])("passes readOnly=$readOnly for a trip ending $endDate", async ({ endDate, readOnly }) => {
    const { deps, emit, abort } = setup();
    deps.getTrip.mockResolvedValueOnce({ ...sapporoTrip, endDate });
    await (await prepareChatTurn(deps, input))(emit, abort.signal);
    expect(deps.runAgent.mock.calls[0][0]).toMatchObject({ readOnly });
  });

  it("fails during preparation when an explicit thread is absent", async () => {
    const { deps } = setup();
    deps.chat.getThread.mockResolvedValueOnce(null);
    await expect(prepareChatTurn(deps, { ...input, threadId: "missing" }))
      .rejects.toBeInstanceOf(NotFoundError);
    expect(deps.runAgent).not.toHaveBeenCalled();
  });

  it("leaves storage alone if the agent fails", async () => {
    const { deps, emit, abort } = setup();
    deps.runAgent.mockRejectedValueOnce(new Error("agent failed"));
    const run = await prepareChatTurn(deps, input);
    await expect(run(emit, abort.signal)).rejects.toThrow("agent failed");
    expect(deps.chat.commitTurn).not.toHaveBeenCalled();
    expect(emit).not.toHaveBeenCalled();
  });

  it("skips storage if the turn is canceled before the agent returns", async () => {
    const { deps, emit, abort } = setup();
    const result = Promise.withResolvers<AgentTurnResult>();
    deps.runAgent.mockReturnValueOnce(result.promise);
    const run = await prepareChatTurn(deps, input);
    const running = run(emit, abort.signal);
    abort.abort();
    result.resolve(answer);
    await running;
    expect(deps.runAgent.mock.calls[0][0].signal).toBe(abort.signal);
    expect(deps.chat.commitTurn).not.toHaveBeenCalled();
    expect(emit).not.toHaveBeenCalled();
  });

  it("reports a commit failure without emitting done", async () => {
    const { deps, emit, abort } = setup();
    deps.chat.commitTurn.mockRejectedValueOnce(new Error("commit failed"));
    const run = await prepareChatTurn(deps, input);
    await expect(run(emit, abort.signal)).rejects.toThrow("commit failed");
    expect(emit).not.toHaveBeenCalled();
  });
});
