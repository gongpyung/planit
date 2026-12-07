import { describe, expect, it } from "vitest";
import { createHttpChatTransport, UnauthorizedError, type ChatTransport } from "@/lib/chat-transport";
import type { SseEvent } from "@/lib/ai/protocol";

async function collect(stream: AsyncIterable<SseEvent>) {
  const events: SseEvent[] = [];
  for await (const event of stream) events.push(event);
  return events;
}

const signal = new AbortController().signal;
const draft = { tripId: "trip", threadId: null, message: "안녕하세요" };

describe("HTTP chat transport", () => {
  it("decodes split CRLF and UTF-8 chunks and flushes the trailing done event", async () => {
    const chunks = [
      'event: delta\r',
      '\ndata: {"text":"',
      '안녕하세요"}\r\n\r',
      '\nevent: done\r\ndata: {"messageId":"assistant"}',
    ].map((chunk) => new TextEncoder().encode(chunk));
    const koreanText = chunks[2];
    chunks.splice(2, 1, koreanText.slice(0, 1), koreanText.slice(1));

    const request: typeof fetch = async () => new Response(new ReadableStream({
      start(controller) {
        for (const chunk of chunks) controller.enqueue(chunk);
        controller.close();
      },
    }));
    const transport = createHttpChatTransport(request);

    await expect(collect(transport.sendTurn(draft, signal))).resolves.toEqual([
      { event: "delta", data: { text: "안녕하세요" } },
      { event: "done", data: { messageId: "assistant" } },
    ]);
  });

  it("sends a draft without a thread ID", async () => {
    const request: typeof fetch = async (url, init) => {
      expect(url).toBe("/api/chat");
      expect(init?.method).toBe("POST");
      expect(init?.signal).toBe(signal);
      expect(JSON.parse(String(init?.body))).toEqual({ tripId: "trip", message: "안녕하세요" });
      return new Response('event: done\ndata: {"messageId":"assistant"}\n\n');
    };

    await expect(collect(createHttpChatTransport(request).sendTurn(draft, signal))).resolves.toEqual([
      { event: "done", data: { messageId: "assistant" } },
    ]);
  });

  it.each<[string, (transport: ChatTransport) => Promise<unknown>]>([
    ["trip history", (transport) => transport.loadTrip("trip", signal)],
    ["a Chat thread", (transport) => transport.loadThread("trip", "thread", signal)],
    ["a turn", (transport) => collect(transport.sendTurn(draft, signal))],
    ["a rename", (transport) => transport.renameThread("trip", "thread", "변경", signal)],
    ["a deletion", (transport) => transport.deleteThread("trip", "thread", signal)],
    ["a proposal dismissal", (transport) => transport.dismissProposal("trip", "assistant", signal)],
  ])("classifies a 401 from %s as an UnauthorizedError", async (_action, run) => {
    const request: typeof fetch = async () =>
      Response.json({ error: "편집 권한이 필요합니다." }, { status: 401 });

    await expect(run(createHttpChatTransport(request))).rejects.toBeInstanceOf(UnauthorizedError);
  });
});
