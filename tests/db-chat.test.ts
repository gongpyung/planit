import { createClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { createChatRepo } from "@/lib/db/chat";
import { NotFoundError } from "@/lib/db/trips";
import type { ChatMessage } from "@/lib/types";

function createSequencedRepo(responses: Array<{ body: unknown; status?: number }>) {
  let index = 0;
  const fetch = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => {
    const next = responses[Math.min(index, responses.length - 1)] ?? { body: null };
    index += 1;
    return Response.json(next.body, { status: next.status ?? 200 });
  });
  const db = createClient("https://test.supabase.co", "test-key", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch },
  });
  return { repo: createChatRepo(db), fetch };
}

const userMessage: ChatMessage = {
  id: "u-1",
  threadId: "thr-1",
  role: "user",
  content: "질문",
  createdAt: "2026-12-06T00:00:01.000Z",
};

const assistantMessage: ChatMessage = {
  id: "a-1",
  threadId: "thr-1",
  role: "assistant",
  content: "답변",
  proposal: { id: "prop-1", summary: "요약", ops: [], status: "pending" },
  createdAt: userMessage.createdAt,
};

describe("chat repository", () => {
  it("lists threads ordered by updated_at desc with embedded message counts", async () => {
    const { repo, fetch } = createSequencedRepo([
      {
        body: [
          {
            id: "thr-2",
            trip_id: "trip-1",
            title: "맛집 추천",
            created_at: "2026-12-07T00:00:00.000Z",
            updated_at: "2026-12-07T02:00:00.000Z",
            chat_messages: [{ count: 4 }],
          },
        ],
      },
    ]);

    const threads = await repo.listThreads("trip-1");
    const [input] = fetch.mock.calls[0];
    const url = new URL(input instanceof Request ? input.url : input);
    expect(url.pathname).toBe("/rest/v1/chat_threads");
    expect(url.searchParams.get("trip_id")).toBe("eq.trip-1");
    expect(url.searchParams.get("order")).toBe("updated_at.desc,id.desc");
    expect(url.searchParams.get("limit")).toBe("50");
    expect(threads).toEqual([
      {
        id: "thr-2",
        tripId: "trip-1",
        title: "맛집 추천",
        messageCount: 4,
        createdAt: "2026-12-07T00:00:00.000Z",
        updatedAt: "2026-12-07T02:00:00.000Z",
      },
    ]);
  });

  it("gets a single thread by tripId and threadId or returns null", async () => {
    const { repo, fetch } = createSequencedRepo([
      {
        body: {
          id: "thr-1",
          trip_id: "trip-1",
          title: "첫 대화",
          created_at: "2026-12-07T00:00:00.000Z",
          updated_at: "2026-12-07T01:00:00.000Z",
          chat_messages: [{ count: 3 }],
        },
      },
      { body: null },
    ]);

    const found = await repo.getThread("trip-1", "thr-1");
    const [input] = fetch.mock.calls[0];
    const url = new URL(input instanceof Request ? input.url : input);
    expect(url.pathname).toBe("/rest/v1/chat_threads");
    expect(url.searchParams.get("trip_id")).toBe("eq.trip-1");
    expect(url.searchParams.get("id")).toBe("eq.thr-1");
    expect(found).toEqual({
      id: "thr-1",
      tripId: "trip-1",
      title: "첫 대화",
      messageCount: 3,
      createdAt: "2026-12-07T00:00:00.000Z",
      updatedAt: "2026-12-07T01:00:00.000Z",
    });

    await expect(repo.getThread("trip-1", "missing")).resolves.toBeNull();
  });

  it("creates a thread with a generated thr- id and zero messageCount", async () => {
    const now = "2026-12-07T03:00:00.000Z";
    const { repo, fetch } = createSequencedRepo([
      {
        body: {
          id: "thr-created",
          trip_id: "trip-1",
          title: "새 대화 제목",
          created_at: now,
          updated_at: now,
        },
      },
    ]);

    const created = await repo.createThread("trip-1", "새 대화 제목", now);
    const [input, init] = fetch.mock.calls[0];
    const url = new URL(input instanceof Request ? input.url : input);
    expect(url.pathname).toBe("/rest/v1/chat_threads");
    expect(init?.method).toBe("POST");
    const sent = JSON.parse(init?.body as string);
    expect(sent.id).toMatch(/^thr-/);
    expect(sent).toMatchObject({
      trip_id: "trip-1",
      title: "새 대화 제목",
      created_at: now,
      updated_at: now,
    });
    expect(created).toEqual({
      id: "thr-created",
      tripId: "trip-1",
      title: "새 대화 제목",
      messageCount: 0,
      createdAt: now,
      updatedAt: now,
    });
  });

  it("renames a thread without updating updated_at and throws NotFoundError when absent", async () => {
    const { repo, fetch } = createSequencedRepo([
      {
        body: {
          id: "thr-1",
          trip_id: "trip-1",
          title: "새 이름",
          created_at: "2026-12-07T00:00:00.000Z",
          updated_at: "2026-12-07T01:00:00.000Z",
          chat_messages: [{ count: 2 }],
        },
      },
      { body: null },
    ]);

    const renamed = await repo.renameThread("trip-1", "thr-1", "새 이름");
    const [, init] = fetch.mock.calls[0];
    expect(init?.method).toBe("PATCH");
    expect(JSON.parse(init?.body as string)).toEqual({ title: "새 이름" });
    expect(renamed.title).toBe("새 이름");
    expect(renamed.updatedAt).toBe("2026-12-07T01:00:00.000Z");

    await expect(repo.renameThread("trip-1", "missing", "X")).rejects.toBeInstanceOf(NotFoundError);
  });

  it("deletes a single thread and throws NotFoundError when missing", async () => {
    const { repo, fetch } = createSequencedRepo([{ body: { id: "thr-1" } }, { body: null }]);

    await repo.deleteThread("trip-1", "thr-1");
    const [input, init] = fetch.mock.calls[0];
    const url = new URL(input instanceof Request ? input.url : input);
    expect(url.pathname).toBe("/rest/v1/chat_threads");
    expect(url.searchParams.get("trip_id")).toBe("eq.trip-1");
    expect(url.searchParams.get("id")).toBe("eq.thr-1");
    expect(init?.method).toBe("DELETE");

    await expect(repo.deleteThread("trip-1", "missing")).rejects.toBeInstanceOf(NotFoundError);
  });

  it.each([[undefined, "80"], [2, "2"]] as const)(
    "limits thread messages in SQL (%s) and orders user before assistant on tied timestamps",
    async (limit, expectedLimit) => {
      const { repo, fetch } = createSequencedRepo([
        {
          body: [
            {
              id: "a-1",
              trip_id: "trip-1",
              thread_id: "thr-1",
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
              trip_id: "trip-1",
              thread_id: "thr-1",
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
          ],
        },
      ]);

      const messages = await repo.listMessages("trip-1", "thr-1", limit);
      const [input] = fetch.mock.calls[0];
      const query = new URL(input instanceof Request ? input.url : input).searchParams;
      expect(query.get("trip_id")).toBe("eq.trip-1");
      expect(query.get("thread_id")).toBe("eq.thr-1");
      expect(query.get("order")).toBe("created_at.desc,role.asc,id.desc");
      expect(query.get("limit")).toBe(expectedLimit);
      expect(messages).toEqual([userMessage, assistantMessage]);
    },
  );

  it("writes both turn messages with thread_id and updates chat_threads.updated_at", async () => {
    const { repo, fetch } = createSequencedRepo([{ body: null }, { body: null }]);

    await repo.appendTurn("trip-1", "thr-1", userMessage, assistantMessage);
    expect(fetch).toHaveBeenCalledTimes(2);
    const [insertInput, insertInit] = fetch.mock.calls[0];
    expect(new URL(insertInput instanceof Request ? insertInput.url : insertInput).pathname).toBe(
      "/rest/v1/chat_messages",
    );
    expect(insertInit?.method).toBe("POST");
    expect(JSON.parse(insertInit?.body as string)).toEqual([
      {
        id: "u-1",
        trip_id: "trip-1",
        thread_id: "thr-1",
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
        thread_id: "thr-1",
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

    const [touchInput, touchInit] = fetch.mock.calls[1];
    expect(new URL(touchInput instanceof Request ? touchInput.url : touchInput).pathname).toBe(
      "/rest/v1/chat_threads",
    );
    expect(touchInit?.method).toBe("PATCH");
    expect(JSON.parse(touchInit?.body as string)).toEqual({
      updated_at: "2026-12-06T00:00:01.000Z",
    });
  });

  it("maps foreign-key violation during appendTurn to NotFoundError", async () => {
    const { repo } = createSequencedRepo([
      { body: { code: "23503", message: "violates foreign key constraint" }, status: 409 },
    ]);

    await expect(
      repo.appendTurn("trip-1", "deleted-thread", userMessage, assistantMessage),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it.each([{ body: null }, { body: { proposal: null } }])(
    "throws NotFoundError when the message has no stored proposal",
    async ({ body }) => {
      const { repo, fetch } = createSequencedRepo([{ body }]);
      await expect(repo.updateProposalStatus("trip-1", "a-1", "dismissed")).rejects.toBeInstanceOf(
        NotFoundError,
      );
      expect(fetch).toHaveBeenCalledTimes(1);
    },
  );
});
