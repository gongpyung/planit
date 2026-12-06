import { createClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { createChatRepo } from "@/lib/db/chat";
import { NotFoundError } from "@/lib/db/trips";
import type { ChatMessage } from "@/lib/types";

function createTestRepo(response: unknown) {
  const fetch = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => Response.json(response));
  const db = createClient("https://test.supabase.co", "test-key", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch },
  });
  return { repo: createChatRepo(db), fetch };
}

const userMessage: ChatMessage = {
  id: "u-1",
  role: "user",
  content: "질문",
  createdAt: "2026-12-06T00:00:01.000Z",
};

const assistantMessage: ChatMessage = {
  id: "a-1",
  role: "assistant",
  content: "답변",
  proposal: { id: "prop-1", summary: "요약", ops: [], status: "pending" },
  createdAt: userMessage.createdAt,
};

describe("chat repository", () => {
  it.each([[undefined, "80"], [2, "2"]] as const)(
    "limits history in SQL (%s) and returns the user before the assistant for tied timestamps",
    async (limit, expectedLimit) => {
      const { repo, fetch } = createTestRepo([
        {
          id: "a-1",
          role: "assistant",
          content: "답변",
          steps: [],
          sources: [],
          places: [],
          clarification: null,
          proposal: assistantMessage.proposal,
          warnings: [],
          created_at: "2026-12-06T00:00:01.000Z",
        },
        {
          id: "u-1",
          role: "user",
          content: "질문",
          steps: [],
          sources: [],
          places: [],
          clarification: null,
          proposal: null,
          warnings: [],
          created_at: "2026-12-06T00:00:01.000Z",
        },
      ]);

      const messages = await repo.listMessages("trip-1", limit);
      const [input] = fetch.mock.calls[0];
      const query = new URL(input instanceof Request ? input.url : input).searchParams;
      expect(query.get("trip_id")).toBe("eq.trip-1");
      expect(query.get("order")).toBe("created_at.desc,role.asc,id.desc");
      expect(query.get("limit")).toBe(expectedLimit);
      expect(messages).toEqual([userMessage, assistantMessage]);
    },
  );

  it("writes both messages in one insert", async () => {
    const { repo, fetch } = createTestRepo(null);

    await repo.appendTurn("trip-1", userMessage, assistantMessage);
    expect(fetch).toHaveBeenCalledTimes(1);
    const [input, request] = fetch.mock.calls[0];
    expect(new URL(input instanceof Request ? input.url : input).pathname).toBe("/rest/v1/chat_messages");
    expect(request?.method).toBe("POST");
    expect(JSON.parse(request?.body as string)).toEqual([
      {
        id: "u-1",
        trip_id: "trip-1",
        role: "user",
        content: "질문",
        steps: [],
        sources: [],
        places: [],
        clarification: null,
        proposal: null,
        warnings: [],
        created_at: "2026-12-06T00:00:01.000Z",
      },
      {
        id: "a-1",
        trip_id: "trip-1",
        role: "assistant",
        content: "답변",
        steps: [],
        sources: [],
        places: [],
        clarification: null,
        proposal: assistantMessage.proposal,
        warnings: [],
        created_at: "2026-12-06T00:00:01.000Z",
      },
    ]);
  });

  it.each([{ rows: [] }, { rows: [{ proposal: null }] }])(
    "throws NotFoundError when the message has no stored proposal",
    async ({ rows }) => {
      const { repo, fetch } = createTestRepo(rows);
      await expect(repo.updateProposalStatus("trip-1", "a-1", "dismissed")).rejects.toBeInstanceOf(
        NotFoundError,
      );
      expect(fetch).toHaveBeenCalledTimes(1);
    },
  );
});
