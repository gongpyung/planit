import type { runAgentTurn } from "./ai/agent";
import type { AgentEmitter } from "./ai/protocol";
import { buildAutoThreadTitle } from "./chat-threads";
import type { createChatRepo } from "./db/chat";
import { NotFoundError } from "./db/trips";
import { isPastTrip } from "./format";
import { newId } from "./ids";
import type { Trip } from "./types";

type TurnDependencies = {
  getTrip: (tripId: string) => Promise<Trip | null>;
  chat: Pick<ReturnType<typeof createChatRepo>, "getThread" | "listMessages" | "commitTurn">;
  runAgent: typeof runAgentTurn;
};

type TurnRequest = {
  apiKey: string;
  tripId: string;
  threadId: string | null;
  message: string;
};

export async function prepareChatTurn(
  { getTrip, chat, runAgent }: TurnDependencies,
  { apiKey, tripId, threadId, message }: TurnRequest,
) {
  const [trip, existingThread, history] = await Promise.all([
    getTrip(tripId),
    threadId ? chat.getThread(tripId, threadId) : null,
    threadId ? chat.listMessages(tripId, threadId, 12) : [],
  ]);
  if (!trip) throw new NotFoundError("여행을 찾을 수 없습니다.");
  if (threadId && !existingThread) throw new NotFoundError("대화 기록을 찾을 수 없습니다.");

  const readOnly = isPastTrip(trip);
  return async (emit: AgentEmitter, signal: AbortSignal) => {
    const result = await runAgent({ apiKey, trip, readOnly, history, userMessage: message, emit, signal });
    if (signal.aborted) return;

    const thread = await chat.commitTurn({
      tripId,
      target: existingThread ? { threadId: existingThread.id } : { title: buildAutoThreadTitle(message) },
      userMessage: { id: newId("msg"), content: message },
      assistantMessage: {
        id: result.messageId,
        content: result.content,
        steps: result.steps,
        sources: result.sources,
        places: result.places,
        clarification: result.clarification,
        proposal: result.proposal,
        warnings: result.warnings,
      },
    });

    emit("done", {
      messageId: result.messageId,
      content: result.content,
      steps: result.steps,
      warnings: result.warnings,
      thread,
    });
  };
}
