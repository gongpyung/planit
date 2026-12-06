import { NextResponse } from "next/server";
import { runAgentTurn } from "@/lib/ai/agent";
import { encodeSseEvent, type AgentEmitter } from "@/lib/ai/protocol";
import { requireEditor } from "@/lib/api";
import { defaultChatRepo } from "@/lib/db/chat";
import { defaultTripsRepo } from "@/lib/db/trips";
import { isPastTrip } from "@/lib/format";
import { newId } from "@/lib/ids";

import type { ChatMessage } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_BODY_BYTES = 64 * 1024;
const MAX_MESSAGE_CHARS = 4000;

function formatHistoryTurn(m: ChatMessage): { role: "user" | "assistant"; content: string } {
  if (m.role !== "assistant" || !m.clarification) {
    return { role: m.role, content: m.content };
  }
  const parts = [m.content];
  if (m.clarification.context && !m.content.includes(m.clarification.context)) {
    parts.push(m.clarification.context);
  }
  if (m.clarification.options.length > 0) {
    parts.push(`[선택지: ${m.clarification.options.join(" / ")}]`);
  }
  return { role: m.role, content: parts.filter(Boolean).join("\n") };
}

export async function POST(request: Request) {
  const denied = await requireEditor();
  if (denied) return denied;

  const rawText = await request.text();
  if (Buffer.byteLength(rawText, "utf8") > MAX_BODY_BYTES) {
    return NextResponse.json({ error: "요청 크기가 64KB 제한을 초과했습니다." }, { status: 413 });
  }

  let body: unknown;
  try {
    body = JSON.parse(rawText);
  } catch {
    return NextResponse.json({ error: "요청을 읽지 못했습니다." }, { status: 400 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "요청을 읽지 못했습니다." }, { status: 400 });
  }

  const payload = body as { tripId?: unknown; message?: unknown };
  const tripId = typeof payload.tripId === "string" ? payload.tripId.trim() : "";
  const message =
    typeof payload.message === "string" ? payload.message.trim().slice(0, MAX_MESSAGE_CHARS) : "";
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

  const trip = await defaultTripsRepo().getTrip(tripId);
  if (!trip) return NextResponse.json({ error: "여행을 찾을 수 없습니다." }, { status: 404 });
  const readOnly = isPastTrip(trip);

  const chatRepo = defaultChatRepo();
  const history = (await chatRepo.listMessages(tripId)).slice(-12);
  const turns = [
    ...history.map(formatHistoryTurn),
    { role: "user" as const, content: message },
  ];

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
          turns,
          emit,
          signal: abortController.signal,
        });
        if (closed || abortController.signal.aborted) return;
        const now = new Date().toISOString();
        await chatRepo.appendMessage(tripId, {
          id: newId("msg"),
          role: "user",
          content: message,
          createdAt: now,
        });
        await chatRepo.appendMessage(tripId, {
          id: result.messageId,
          role: "assistant",
          content: result.content,
          steps: result.steps,
          sources: result.sources,
          places: result.places,
          clarification: result.clarification,
          proposal: result.proposal,
          warnings: result.warnings,
          createdAt: new Date().toISOString(),
        });
        emit("done", {
          messageId: result.messageId,
          content: result.content,
          steps: result.steps,
          warnings: result.warnings,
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
