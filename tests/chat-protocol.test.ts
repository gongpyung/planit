import { describe, expect, it } from "vitest";
import {
  completeStreamingTurn,
  DEFAULT_TURN_FALLBACK,
  encodeSseEvent,
  extractDoneThread,
  parseSseBuffer,
  reduceStreamingTurn,
  resolveAssistantFallbackContent,
  resolveNextAssistantId,
  type StreamingTurnState,
} from "@/lib/ai/protocol";
import type { ChatMessage } from "@/lib/types";

function makeInitialState(): StreamingTurnState {
  const userMsg: ChatMessage = {
    id: "msg-user-1",
    role: "user",
    content: "삿포로 맛집 찾아줘",
    createdAt: "2026-12-06T00:00:00.000Z",
  };
  const assistantMsg: ChatMessage = {
    id: "msg-local-1",
    role: "assistant",
    content: "",
    steps: [
      {
        id: "client-analyze",
        tool: "analyze",
        label: "질문을 분석하고 있어요",
        status: "running",
      },
    ],
    createdAt: "2026-12-06T00:00:00.000Z",
  };
  return {
    messages: [userMsg, assistantMsg],
    assistantId: "msg-local-1",
    doneReceived: false,
    error: "",
  };
}

describe("chat stream protocol & state machine", () => {
  it("round-trips SSE frames through encodeSseEvent and parseSseBuffer", () => {
    const raw =
      encodeSseEvent("step", { id: "st-1", tool: "search_naver", label: "네이버 검색", status: "running" }) +
      encodeSseEvent("warnings", { warnings: ["시간 제한 안내"] });

    const parsed = parseSseBuffer(raw);
    expect(parsed.rest).toBe("");
    expect(parsed.events).toEqual([
      {
        event: "step",
        data: { id: "st-1", tool: "search_naver", label: "네이버 검색", status: "running" },
      },
      { event: "warnings", data: { warnings: ["시간 제한 안내"] } },
    ]);
  });

  it("finalizes running steps and displays non-proposal warnings on timeout done", () => {
    let state = makeInitialState();
    state = reduceStreamingTurn(state, {
      event: "step",
      data: { id: "st-gs-1", tool: "google_search", label: "Google 웹 검색", status: "running" },
    });
    state = reduceStreamingTurn(state, {
      event: "warnings",
      data: { warnings: ["조사 시간이 길어 현재까지 수집한 정보로 답변을 정리했습니다."] },
    });
    state = reduceStreamingTurn(state, {
      event: "done",
      data: {
        messageId: "msg-srv-1",
        content: "수집한 결과로 요약했습니다.",
        steps: [
          { id: "st-gs-1", tool: "google_search", label: "Google 웹 검색", status: "done" },
        ],
        warnings: ["조사 시간이 길어 현재까지 수집한 정보로 답변을 정리했습니다."],
      },
    });
    state = completeStreamingTurn(state);

    expect(state.assistantId).toBe("msg-srv-1");
    expect(state.doneReceived).toBe(true);
    const assistant = state.messages.find((m) => m.id === "msg-srv-1")!;
    expect(assistant.steps).toEqual([
      { id: "st-gs-1", tool: "google_search", label: "Google 웹 검색", status: "done" },
    ]);
    expect(assistant.warnings).toEqual([
      "조사 시간이 길어 현재까지 수집한 정보로 답변을 정리했습니다.",
    ]);
    expect(assistant.content).toBe("수집한 결과로 요약했습니다.");
  });

  it("handles proposal ID handoff, delta streaming, and server fallback consistently", () => {
    let state = makeInitialState();
    state = reduceStreamingTurn(state, {
      event: "proposal",
      data: {
        messageId: "msg-srv-prop",
        proposal: { id: "prop-1", summary: "1일차 식당 추가", ops: [], status: "pending" },
        warnings: ["일부 항목 제외"],
      },
    });
    state = reduceStreamingTurn(state, {
      event: "done",
      data: { messageId: "msg-srv-prop" },
    });
    state = completeStreamingTurn(state);

    const assistant = state.messages.find((m) => m.id === "msg-srv-prop")!;
    expect(assistant.content).toBe("1일차 식당 추가");
    expect(assistant.warnings).toEqual(["일부 항목 제외"]);

    expect(resolveAssistantFallbackContent({ content: "" })).toBe(DEFAULT_TURN_FALLBACK);
  });

  it("marks running steps skipped and drops empty assistant placeholder on abort", () => {
    const emptyAborted = completeStreamingTurn(makeInitialState(), { aborted: true });
    expect(emptyAborted.messages.map((m) => m.id)).toEqual(["msg-user-1"]);

    let withStep = reduceStreamingTurn(makeInitialState(), {
      event: "step",
      data: { id: "st-1", tool: "search_naver", label: "네이버 검색", status: "running" },
    });
    withStep = completeStreamingTurn(withStep, { aborted: true });
    expect(withStep.messages).toHaveLength(2);
    expect(withStep.messages[1].steps?.[0].status).toBe("skipped");
  });

  it("treats whitespace-only delta as empty and resolves fallback or done content", () => {
    let proposalState = makeInitialState();
    proposalState = reduceStreamingTurn(proposalState, {
      event: "delta",
      data: { text: "\n  " },
    });
    proposalState = reduceStreamingTurn(proposalState, {
      event: "proposal",
      data: {
        messageId: "msg-srv-ws",
        proposal: { id: "prop-ws", summary: "일정 요약", ops: [], status: "pending" },
      },
    });
    proposalState = reduceStreamingTurn(proposalState, {
      event: "done",
      data: { messageId: "msg-srv-ws" },
    });
    proposalState = completeStreamingTurn(proposalState);

    const proposalAssistant = proposalState.messages.find((m) => m.id === "msg-srv-ws")!;
    expect(proposalAssistant.content).toBe("일정 요약");

    let doneContentState = makeInitialState();
    doneContentState = reduceStreamingTurn(doneContentState, {
      event: "delta",
      data: { text: "\n  " },
    });
    doneContentState = reduceStreamingTurn(doneContentState, {
      event: "done",
      data: { messageId: "msg-srv-done", content: "최종 답변" },
    });
    doneContentState = completeStreamingTurn(doneContentState);

    const doneAssistant = doneContentState.messages.find((m) => m.id === "msg-srv-done")!;
    expect(doneAssistant.content).toBe("최종 답변");

    let clarificationState = makeInitialState();
    clarificationState = reduceStreamingTurn(clarificationState, {
      event: "delta",
      data: { text: " \n " },
    });
    clarificationState = reduceStreamingTurn(clarificationState, {
      event: "clarification",
      data: {
        messageId: "msg-srv-clarify",
        clarification: {
          question: "어느 날짜에 추가할까요?",
          options: ["1일차", "2일차"],
          allowFreeText: true,
        },
      },
    });
    clarificationState = reduceStreamingTurn(clarificationState, {
      event: "done",
      data: { messageId: "msg-srv-clarify" },
    });
    clarificationState = completeStreamingTurn(clarificationState);
    const clarifyAssistant = clarificationState.messages.find((m) => m.id === "msg-srv-clarify")!;
    expect(clarifyAssistant.content).toBe("어느 날짜에 추가할까요?");

    const wsAborted = completeStreamingTurn(
      reduceStreamingTurn(makeInitialState(), { event: "delta", data: { text: "\n  " } }),
      { aborted: true },
    );
    expect(wsAborted.messages.map((m) => m.id)).toEqual(["msg-user-1"]);
  });

  it("ignores malformed or missing clarification and proposal payloads without advancing assistantId", () => {
    const initial = makeInitialState();
    const invalidClarificationPayloads = [
      { messageId: "msg-bad-1" },
      { messageId: "msg-bad-2", clarification: null },
      { messageId: "msg-bad-3", clarification: "not-an-object" },
      { messageId: "msg-bad-4", clarification: [] },
    ];
    for (const data of invalidClarificationPayloads) {
      const evt = { event: "clarification", data };
      expect(resolveNextAssistantId(initial.assistantId, evt)).toBe("msg-local-1");
      const next = reduceStreamingTurn(initial, evt);
      expect(next).toBe(initial);
      expect(next.assistantId).toBe("msg-local-1");
      expect(next.messages[1].clarification).toBeUndefined();
    }

    const invalidProposalPayloads = [
      { messageId: "msg-bad-5" },
      { messageId: "msg-bad-6", proposal: null },
      { messageId: "msg-bad-7", proposal: 123 },
      { messageId: "msg-bad-8", proposal: [] },
    ];
    for (const data of invalidProposalPayloads) {
      const evt = { event: "proposal", data };
      expect(resolveNextAssistantId(initial.assistantId, evt)).toBe("msg-local-1");
      const next = reduceStreamingTurn(initial, evt);
      expect(next).toBe(initial);
      expect(next.assistantId).toBe("msg-local-1");
      expect(next.messages[1].proposal).toBeUndefined();
    }
  });

  it("extracts ChatThread summary from done SSE events and ignores invalid payloads", () => {
    const thread = {
      id: "thr-1",
      tripId: "trip-sapporo",
      title: "삿포로 맛집 찾아줘",
      messageCount: 2,
      createdAt: "2026-12-07T00:00:00.000Z",
      updatedAt: "2026-12-07T00:00:00.000Z",
    };
    expect(extractDoneThread({ event: "done", data: { messageId: "m-1", thread } })).toEqual(thread);
    expect(extractDoneThread({ event: "done", data: { messageId: "m-1" } })).toBeNull();
    expect(extractDoneThread({ event: "delta", data: { text: "hi" } })).toBeNull();
  });
});
