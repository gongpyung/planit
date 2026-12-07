import { NextResponse } from "next/server";
import { runAgentTurn } from "@/lib/ai/agent";
import { encodeSseEvent, type AgentEmitter } from "@/lib/ai/protocol";
import { PayloadTooLargeError, readJsonObject, repoErrorResponse, requireEditor } from "@/lib/api";
import { buildAutoThreadTitle } from "@/lib/chat-threads";
import { defaultChatRepo } from "@/lib/db/chat";
import { defaultTripsRepo } from "@/lib/db/trips";
import { isPastTrip } from "@/lib/format";
import { newId } from "@/lib/ids";
import type { ChatMessage, ChatThread } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_BODY_BYTES = 64 * 1024;
const MAX_MESSAGE_CHARS = 4000;

export async function POST(request: Request) {
  const denied = await requireEditor();
  if (denied) return denied;

  let body: Record<string, unknown> | null;
  try {
    body = await readJsonObject(request, { maxBytes: MAX_BODY_BYTES });
  } catch (error) {
    if (error instanceof PayloadTooLargeError) {
      return repoErrorResponse(error, "요청 크기가 64KB 제한을 초과했습니다.");
    }
    throw error;
  }
  if (!body) {
    return NextResponse.json({ error: "요청을 읽지 못했습니다." }, { status: 400 });
  }

  const tripId = typeof body.tripId === "string" ? body.tripId.trim() : "";
  const threadId =
    typeof body.threadId === "string" && body.threadId.trim() ? body.threadId.trim() : null;
  const message =
    typeof body.message === "string" ? body.message.trim().slice(0, MAX_MESSAGE_CHARS) : "";
  if (!tripId || !message) {
    return NextResponse.json({ error: "tripId와 message가 필요합니다." }, { status: 400 });
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json(
      { error: "GEMINI_API_KEY 환경변수가 설정되지 않았습니다." },
      { status: 503 },
    );
  }

  let trip;
  let chatRepo;
  let existingThread: ChatThread | null;
  let history: ChatMessage[];
  try {
    chatRepo = defaultChatRepo();
    [trip, existingThread, history] = await Promise.all([
      defaultTripsRepo().getTrip(tripId),
      threadId ? chatRepo.getThread(tripId, threadId) : null,
      threadId ? chatRepo.listMessages(tripId, threadId, 12) : [],
    ]);
    if (!trip) return NextResponse.json({ error: "여행을 찾을 수 없습니다." }, { status: 404 });
    if (threadId && !existingThread) {
      return NextResponse.json({ error: "대화 기록을 찾을 수 없습니다." }, { status: 404 });
    }
  } catch (error) {
    return repoErrorResponse(error, "대화 준비 중 오류가 발생했습니다.");
  }
  const readOnly = isPastTrip(trip);

  const encoder = new TextEncoder();
  const abortController = new AbortController();
  let closed = false;

  const stream = new ReadableStream({
    async start(controller) {
      const emit: AgentEmitter = (event, data) => {
        if (closed || abortController.signal.aborted) return;
        try {
          controller.enqueue(encoder.encode(encodeSseEvent(event, data)));
        } catch {
          closed = true;
        }
      };

      try {
        const result = await runAgentTurn({
          apiKey,
          trip,
          readOnly,
          history,
          userMessage: message,
          emit,
          signal: abortController.signal,
        });
        if (closed || abortController.signal.aborted) return;
        const createdAt = new Date().toISOString();
        const targetThread =
          existingThread ??
          (await chatRepo.createThread(tripId, buildAutoThreadTitle(message), createdAt));
        const userMsg: ChatMessage = {
          id: newId("msg"),
          threadId: targetThread.id,
          role: "user",
          content: message,
          createdAt,
        };
        const assistantMsg: ChatMessage = {
          id: result.messageId,
          threadId: targetThread.id,
          role: "assistant",
          content: result.content,
          steps: result.steps,
          sources: result.sources,
          places: result.places,
          clarification: result.clarification,
          proposal: result.proposal,
          warnings: result.warnings,
          createdAt,
        };
        try {
          await chatRepo.appendTurn(tripId, targetThread.id, userMsg, assistantMsg);
        } catch (appendError) {
          if (!existingThread) {
            await chatRepo.deleteThread(tripId, targetThread.id).catch(() => {});
          }
          throw appendError;
        }
        const updatedThread: ChatThread = {
          ...targetThread,
          messageCount: (existingThread?.messageCount ?? 0) + 2,
          updatedAt: createdAt,
        };
        emit("done", {
          messageId: result.messageId,
          content: result.content,
          steps: result.steps,
          warnings: result.warnings,
          thread: updatedThread,
        });
      } catch (err) {
        if (!closed && !abortController.signal.aborted) {
          emit("error", {
            message: err instanceof Error ? err.message : "AI 에이전트 요청 중 오류가 발생했습니다.",
          });
        }
      } finally {
        if (!closed) {
          closed = true;
          try {
            controller.close();
          } catch {
            // Stream may already be closed or cancelled.
          }
        }
      }
    },
    cancel() {
      closed = true;
      abortController.abort();
    },
  });

  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
    },
  });
}
