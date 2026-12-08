import { parseSseBuffer, type SseEvent } from "@/lib/ai/protocol";
import { UnauthorizedError } from "@/lib/editor-access";
import type { ChatMessage, ChatThread } from "@/lib/types";

export { UnauthorizedError };

type TripHistory = { threads: ChatThread[]; activeThreadId: string | null; messages: ChatMessage[] };
type ThreadHistory = { thread: ChatThread; messages: ChatMessage[] };
type TurnRequest = { tripId: string; threadId?: string | null; message: string };

export interface ChatTransport {
  loadTrip(tripId: string, signal: AbortSignal): Promise<TripHistory>;
  loadThread(tripId: string, threadId: string, signal: AbortSignal): Promise<ThreadHistory>;
  sendTurn(turn: TurnRequest, signal: AbortSignal): AsyncIterable<SseEvent>;
  renameThread(tripId: string, threadId: string, title: string, signal: AbortSignal): Promise<ChatThread>;
  deleteThread(tripId: string, threadId: string, signal: AbortSignal): Promise<void>;
  dismissProposal(tripId: string, messageId: string, signal: AbortSignal): Promise<void>;
}

const HISTORY_ERROR = "대화 내역을 불러오지 못했습니다.";
const JSON_HEADERS = { "Content-Type": "application/json" };

function tripPath(tripId: string) {
  return `/api/trips/${encodeURIComponent(tripId)}/chat`;
}

function threadPath(tripId: string, threadId: string) {
  return `${tripPath(tripId)}/${encodeURIComponent(threadId)}`;
}

export function createHttpChatTransport(request: typeof fetch = fetch): ChatTransport {
  async function fetchChat(path: string, init: RequestInit & { signal: AbortSignal }, fallback: string) {
    init.signal.throwIfAborted();
    const res = await request(path, init);
    if (res.ok) return res;

    const data = (await res.json().catch(() => null)) as { error?: string } | null;
    const message = data?.error || fallback;
    throw res.status === 401 ? new UnauthorizedError(message) : new Error(message);
  }

  return {
    async loadTrip(tripId, signal) {
      const res = await fetchChat(tripPath(tripId), { cache: "no-store", signal }, HISTORY_ERROR);
      const data = (await res.json().catch(() => null)) as Partial<TripHistory> | null;
      return {
        threads: data?.threads ?? [],
        activeThreadId: data?.activeThreadId ?? null,
        messages: data?.messages ?? [],
      };
    },

    async loadThread(tripId, threadId, signal) {
      const res = await fetchChat(threadPath(tripId, threadId), { cache: "no-store", signal }, HISTORY_ERROR);
      const data = (await res.json()) as ThreadHistory;
      return { thread: data.thread, messages: data.messages ?? [] };
    },

    async *sendTurn({ tripId, threadId, message }, signal) {
      const res = await fetchChat("/api/chat", {
        method: "POST",
        headers: JSON_HEADERS,
        body: JSON.stringify({ tripId, threadId: threadId ?? undefined, message }),
        signal,
      }, "AI 에이전트 요청을 처리하지 못했습니다.");
      if (!res.body) throw new Error("스트리밍 응답을 받지 못했습니다.");

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let ended = false;
      try {
        while (true) {
          const chunk = await reader.read();
          ended = chunk.done;
          buffer += decoder.decode(chunk.value, { stream: !ended });
          const parsed = parseSseBuffer(ended ? `${buffer}\n\n` : buffer);
          buffer = parsed.rest;
          yield* parsed.events;
          if (ended) return;
        }
      } finally {
        if (!ended) await reader.cancel().catch(() => undefined);
        reader.releaseLock();
      }
    },

    async renameThread(tripId, threadId, title, signal) {
      const res = await fetchChat(threadPath(tripId, threadId), {
        method: "PATCH",
        headers: JSON_HEADERS,
        body: JSON.stringify({ title }),
        signal,
      }, "대화 이름을 변경하지 못했습니다.");
      const data = (await res.json()) as { thread: ChatThread };
      return data.thread;
    },

    async deleteThread(tripId, threadId, signal) {
      await fetchChat(threadPath(tripId, threadId), { method: "DELETE", signal }, "대화 기록을 삭제하지 못했습니다.");
    },

    async dismissProposal(tripId, messageId, signal) {
      await fetchChat(tripPath(tripId), {
        method: "PATCH",
        headers: JSON_HEADERS,
        body: JSON.stringify({ messageId, status: "dismissed" }),
        signal,
      }, "제안 상태를 변경하지 못했습니다.");
    },
  };
}
