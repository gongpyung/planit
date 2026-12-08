import type {
  AgentStep,
  ChatMessage,
  ChatThread,
  ClarificationRequest,
  PatchProposal,
  PlaceCard,
  SourceRef,
} from "../types";

export type AgentEvent =
  | { event: "step"; data: AgentStep }
  | { event: "delta"; data: { text: string } }
  | { event: "sources"; data: { sources: SourceRef[] } }
  | { event: "places"; data: { places: PlaceCard[] } }
  | { event: "clarification"; data: { messageId: string; clarification: ClarificationRequest } }
  | {
      event: "proposal";
      data: { messageId: string; proposal: PatchProposal; warnings?: string[] };
    }
  | { event: "warnings"; data: { warnings: string[] } }
  | {
      event: "done";
      data: {
        messageId: string;
        content?: string;
        steps?: AgentStep[];
        warnings?: string[];
        thread?: ChatThread;
      };
    }
  | { event: "error"; data: { message: string } };

export type AgentEmitter = <K extends AgentEvent["event"]>(
  event: K,
  data: Extract<AgentEvent, { event: K }>["data"],
) => void;

export type SseEvent = {
  event: string;
  data: unknown;
};

export const DEFAULT_TURN_FALLBACK = "조사를 마쳤습니다. 아래 내용을 확인해 주세요.";

export function resolveAssistantFallbackContent(
  msg: Pick<ChatMessage, "content" | "clarification" | "proposal">,
): string {
  return (
    msg.content.trim() ||
    msg.clarification?.question ||
    msg.proposal?.summary ||
    DEFAULT_TURN_FALLBACK
  );
}

export function encodeSseEvent(event: string, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

/** Parses buffered SSE frames, returning complete events and any trailing incomplete text. */
export function parseSseBuffer(buffer: string): { events: SseEvent[]; rest: string } {
  const normalized = buffer.replace(/\r\n/g, "\n");
  const blocks = normalized.split("\n\n");
  const rest = blocks.pop() ?? "";
  const events: SseEvent[] = [];

  for (const block of blocks) {
    if (!block.trim()) continue;
    let event = "message";
    const dataLines: string[] = [];
    for (const line of block.split("\n")) {
      if (line.startsWith(":")) continue;
      if (line.startsWith("event:")) {
        event = line.slice(6).trim();
      } else if (line.startsWith("data:")) {
        dataLines.push(line.slice(5).trimStart());
      }
    }
    if (dataLines.length === 0) continue;
    const rawData = dataLines.join("\n");
    let parsed: unknown = rawData;
    try {
      parsed = JSON.parse(rawData);
    } catch {
      // Leave non-JSON payload as raw string.
    }
    events.push({ event, data: parsed });
  }

  return { events, rest };
}

export function upsertStep(steps: AgentStep[] | undefined, incoming: AgentStep): AgentStep[] {
  const base =
    incoming.id !== "client-analyze" && steps
      ? steps.filter((s) => s.id !== "client-analyze")
      : steps
        ? [...steps]
        : [];
  const idx = base.findIndex((s) => s.id === incoming.id);
  if (idx >= 0) {
    base[idx] = incoming;
  } else {
    base.push(incoming);
  }
  return base;
}

export function hasAssistantContent(msg: ChatMessage): boolean {
  return Boolean(
    msg.content.trim() ||
      msg.steps?.some((s) => s.id !== "client-analyze") ||
      msg.sources?.length ||
      msg.places?.length ||
      msg.clarification ||
      msg.proposal ||
      msg.warnings?.length,
  );
}

/** Marks any running steps on assistantId as skipped and drops empty assistant placeholders. */
export function finalizePendingSteps(messages: ChatMessage[], assistantId: string): ChatMessage[] {
  return messages
    .map((m) => {
      if (m.id !== assistantId || !m.steps?.some((s) => s.status === "running")) {
        return m;
      }
      return {
        ...m,
        steps: m.steps.map((s) =>
          s.status === "running" ? { ...s, status: "skipped" as const } : s,
        ),
      };
    })
    .filter((m) => m.id !== assistantId || hasAssistantContent(m));
}

export type StreamingTurnState = {
  messages: ChatMessage[];
  assistantId: string;
  doneReceived: boolean;
  thread?: ChatThread | null;
  error: string;
};

function mergeWarnings(existing: string[] | undefined, incoming: string[]): string[] {
  const out = existing ? [...existing] : [];
  for (const w of incoming) {
    if (w && !out.includes(w)) out.push(w);
  }
  return out;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export function resolveNextAssistantId(currentId: string, sse: SseEvent): string {
  if (!isPlainObject(sse.data)) return currentId;
  if (sse.event === "clarification" && !isPlainObject(sse.data.clarification)) {
    return currentId;
  }
  if (sse.event === "proposal" && !isPlainObject(sse.data.proposal)) {
    return currentId;
  }
  if (sse.event === "clarification" || sse.event === "proposal" || sse.event === "done") {
    const candidate = sse.data.messageId;
    if (typeof candidate === "string" && candidate) {
      return candidate;
    }
  }
  return currentId;
}

export function reduceStreamingTurn(state: StreamingTurnState, sse: SseEvent): StreamingTurnState {
  if (!isPlainObject(sse.data)) return state;
  const payload = sse.data;
  const targetId = state.assistantId;

  const updateAssistant = (
    nextId: string,
    updater: (msg: ChatMessage) => ChatMessage,
  ): ChatMessage[] =>
    state.messages.map((m) => (m.id === targetId ? updater({ ...m, id: nextId }) : m));

  switch (sse.event) {
    case "step": {
      const step = payload as unknown as AgentStep;
      if (!step.id || !step.label) return state;
      return {
        ...state,
        messages: updateAssistant(targetId, (m) => ({ ...m, steps: upsertStep(m.steps, step) })),
      };
    }
    case "delta": {
      if (typeof payload.text !== "string" || !payload.text) return state;
      const delta = payload.text;
      return {
        ...state,
        messages: updateAssistant(targetId, (m) => ({
          ...m,
          steps: m.steps?.map((s) =>
            s.id === "client-analyze" && s.status === "running"
              ? { ...s, label: "질문 분석 완료", status: "done" as const }
              : s,
          ),
          content: `${m.content}${delta}`,
        })),
      };
    }
    case "sources": {
      if (!Array.isArray(payload.sources)) return state;
      const sources = payload.sources as SourceRef[];
      return {
        ...state,
        messages: updateAssistant(targetId, (m) => ({ ...m, sources })),
      };
    }
    case "places": {
      if (!Array.isArray(payload.places)) return state;
      const places = payload.places as PlaceCard[];
      return {
        ...state,
        messages: updateAssistant(targetId, (m) => ({ ...m, places })),
      };
    }
    case "warnings": {
      if (!Array.isArray(payload.warnings)) return state;
      const incoming = payload.warnings.filter((w): w is string => typeof w === "string");
      if (incoming.length === 0) return state;
      return {
        ...state,
        messages: updateAssistant(targetId, (m) => ({
          ...m,
          warnings: mergeWarnings(m.warnings, incoming),
        })),
      };
    }
    case "clarification": {
      const raw = payload.clarification;
      if (!isPlainObject(raw)) return state;
      const clarification = raw as unknown as ClarificationRequest;
      const nextId = resolveNextAssistantId(targetId, sse);
      return {
        ...state,
        assistantId: nextId,
        messages: updateAssistant(nextId, (m) => ({ ...m, clarification })),
      };
    }
    case "proposal": {
      const raw = payload.proposal;
      if (!isPlainObject(raw)) return state;
      const proposal = raw as unknown as PatchProposal;
      const incomingWarnings = Array.isArray(payload.warnings)
        ? payload.warnings.filter((w): w is string => typeof w === "string")
        : [];
      const nextId = resolveNextAssistantId(targetId, sse);
      return {
        ...state,
        assistantId: nextId,
        messages: updateAssistant(nextId, (m) => ({
          ...m,
          proposal,
          ...(incomingWarnings.length > 0
            ? { warnings: mergeWarnings(m.warnings, incomingWarnings) }
            : {}),
        })),
      };
    }
    case "done": {
      const nextId = resolveNextAssistantId(targetId, sse);
      const finalSteps = Array.isArray(payload.steps) ? (payload.steps as AgentStep[]) : undefined;
      const finalWarnings = Array.isArray(payload.warnings)
        ? payload.warnings.filter((w): w is string => typeof w === "string")
        : undefined;
      const finalContent = typeof payload.content === "string" ? payload.content : undefined;
      return {
        ...state,
        assistantId: nextId,
        doneReceived: true,
        thread: extractDoneThread(sse),
        messages: updateAssistant(nextId, (m) => ({
          ...m,
          steps: finalSteps && finalSteps.length > 0
            ? finalSteps
            : m.steps?.map((s) =>
                s.id === "client-analyze" && s.status === "running"
                  ? { ...s, label: "질문 분석 완료", status: "done" as const }
                  : s,
              ),
          ...(finalWarnings && finalWarnings.length > 0
            ? { warnings: mergeWarnings(m.warnings, finalWarnings) }
            : {}),
          content: m.content.trim() ? m.content : finalContent || "",
        })),
      };
    }
    case "error": {
      const message =
        typeof payload.message === "string" && payload.message
          ? payload.message
          : "AI 에이전트 요청 중 오류가 발생했습니다.";
      return {
        ...state,
        error: message,
        messages: finalizePendingSteps(state.messages, targetId),
      };
    }
    default:
      return state;
  }
}

export function completeStreamingTurn(
  state: StreamingTurnState,
  options?: { aborted?: boolean },
): StreamingTurnState {
  if (options?.aborted || !state.doneReceived) {
    return {
      ...state,
      messages: finalizePendingSteps(state.messages, state.assistantId),
    };
  }
  return {
    ...state,
    messages: state.messages.map((m) => {
      if (m.id !== state.assistantId || m.content.trim()) return m;
      if (!hasAssistantContent(m)) return m;
      return { ...m, content: resolveAssistantFallbackContent(m) };
    }),
  };
}

export function extractDoneThread(sse: SseEvent): ChatThread | null {
  if (sse.event !== "done" || !isPlainObject(sse.data)) return null;
  const candidate = sse.data.thread;
  if (!isPlainObject(candidate)) return null;
  if (
    typeof candidate.id !== "string" ||
    typeof candidate.tripId !== "string" ||
    typeof candidate.title !== "string" ||
    typeof candidate.messageCount !== "number" ||
    typeof candidate.createdAt !== "string" ||
    typeof candidate.updatedAt !== "string"
  ) {
    return null;
  }
  return {
    id: candidate.id,
    tripId: candidate.tripId,
    title: candidate.title,
    messageCount: candidate.messageCount,
    createdAt: candidate.createdAt,
    updatedAt: candidate.updatedAt,
  };
}
