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
    "limits thread messages in SQL (%s) and reads the latest messages in stored order",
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
      expect(query.get("order")).toBe("message_order.desc");
      expect(query.get("limit")).toBe(expectedLimit);
      expect(messages).toEqual([userMessage, assistantMessage]);
    },
  );

  const turn = {
    tripId: "trip-1",
    userMessage: { id: "u-1", content: "질문" },
    assistantMessage: { id: "a-1", content: "답변", proposal: assistantMessage.proposal },
  };

  it("commits both messages and returns the actual thread metadata from one RPC", async () => {
    const { repo, fetch } = createSequencedRepo([{
      body: [{
        id: "thr-1",
        trip_id: "trip-1",
        title: "최근에 바꾼 제목",
        created_at: "2026-12-06T00:00:00Z",
        updated_at: "2026-12-07T01:00:00Z",
        message_count: 8,
      }],
    }]);

    await expect(repo.commitTurn({ ...turn, target: { threadId: "thr-1" } })).resolves.toEqual({
      id: "thr-1",
      tripId: "trip-1",
      title: "최근에 바꾼 제목",
      messageCount: 8,
      createdAt: "2026-12-06T00:00:00Z",
      updatedAt: "2026-12-07T01:00:00Z",
    });
    expect(fetch).toHaveBeenCalledTimes(1);
    const [input, init] = fetch.mock.calls[0];
    expect(new URL(input instanceof Request ? input.url : input).pathname).toBe(
      "/rest/v1/rpc/commit_chat_turn",
    );
    expect(JSON.parse(init?.body as string)).toEqual({
      p_trip_id: "trip-1",
      p_thread_id: "thr-1",
      p_title: null,
      p_user_id: "u-1",
      p_user_content: "질문",
      p_assistant: {
        id: "a-1",
        content: "답변",
        steps: [],
        sources: [],
        places: [],
        clarification: null,
        proposal: assistantMessage.proposal,
        warnings: [],
      },
    });
  });

  it("includes a new thread ID and title in the turn RPC", async () => {
    const { repo, fetch } = createSequencedRepo([{
      body: [{
        id: "thr-new",
        trip_id: "trip-1",
        title: "첫 질문",
        created_at: "2026-12-07T01:00:00Z",
        updated_at: "2026-12-07T01:00:00Z",
        message_count: 2,
      }],
    }]);
    await expect(repo.commitTurn({ ...turn, target: { title: "첫 질문" } })).resolves.toMatchObject({
      id: "thr-new", messageCount: 2,
    });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(JSON.parse(fetch.mock.calls[0][1]?.body as string)).toMatchObject({
      p_thread_id: expect.stringMatching(/^thr-/),
      p_title: "첫 질문",
    });
  });

  it("throws NotFoundError when a thread disappeared before the commit", async () => {
    const { repo } = createSequencedRepo([{ body: [] }]);
    await expect(repo.commitTurn({ ...turn, target: { threadId: "deleted-thread" } }))
      .rejects.toBeInstanceOf(NotFoundError);
  });

  it("updates only the proposal status with one RPC", async () => {
    const { repo, fetch } = createSequencedRepo([{ body: true }]);
    await expect(repo.updateProposalStatus("trip-1", "a-1", "dismissed")).resolves.toBeUndefined();
    expect(fetch).toHaveBeenCalledTimes(1);
    const [input, init] = fetch.mock.calls[0];
    expect(new URL(input instanceof Request ? input.url : input).pathname).toBe(
      "/rest/v1/rpc/update_chat_proposal_status",
    );
    expect(JSON.parse(init?.body as string)).toEqual({
      p_trip_id: "trip-1", p_message_id: "a-1", p_status: "dismissed",
    });
  });

  it("throws NotFoundError when no proposal was updated", async () => {
    const { repo } = createSequencedRepo([{ body: false }]);
    await expect(repo.updateProposalStatus("trip-1", "a-1", "dismissed"))
      .rejects.toBeInstanceOf(NotFoundError);
  });

  it("propagates proposal update RPC errors", async () => {
    const { repo } = createSequencedRepo([
      { body: { code: "XX000", message: "update failed" }, status: 500 },
    ]);
    await expect(repo.updateProposalStatus("trip-1", "a-1", "applied"))
      .rejects.toMatchObject({ message: "update failed" });
  });
});
