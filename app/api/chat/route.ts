import { NextResponse } from "next/server";
import { runAgentTurn } from "@/lib/ai/agent";
import { encodeSseEvent, type AgentEmitter } from "@/lib/ai/protocol";
import { PayloadTooLargeError, readJsonObject, repoErrorResponse, requireEditor } from "@/lib/api";
import { prepareChatTurn } from "@/lib/chat-turn";
import { defaultChatRepo } from "@/lib/db/chat";
import { defaultTripsRepo } from "@/lib/db/trips";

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

  let runTurn;
  try {
    runTurn = await prepareChatTurn(
      { getTrip: defaultTripsRepo().getTrip, chat: defaultChatRepo(), runAgent: runAgentTurn },
      { apiKey, tripId, threadId, message },
    );
  } catch (error) {
    return repoErrorResponse(error, "대화 준비 중 오류가 발생했습니다.");
  }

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
          abortController.abort();
        }
      };

      try {
        await runTurn(emit, abortController.signal);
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
