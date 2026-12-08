import type { SupabaseClient } from "@supabase/supabase-js";
import { newId } from "../ids";
import type { ChatMessage, ChatThread, PatchProposal } from "../types";
import { getSupabaseAdmin } from "./client";
import { NotFoundError } from "./trips";

const THREAD_SELECT = "id, trip_id, title, created_at, updated_at, chat_messages(count)";

type ChatThreadRow = {
  id: string;
  trip_id: string;
  title: string;
  created_at: string;
  updated_at: string;
  chat_messages?: Array<{ count: number }>;
  message_count?: number;
};

type ChatRow = {
  id: string;
  trip_id: string;
  thread_id: string;
  role: "user" | "assistant";
  content: string;
  steps: ChatMessage["steps"];
  sources: ChatMessage["sources"];
  places: ChatMessage["places"];
  clarification: ChatMessage["clarification"] | null;
  proposal: ChatMessage["proposal"] | null;
  warnings: string[];
  created_at: string;
};

function rowToThread(row: ChatThreadRow): ChatThread {
  return {
    id: row.id,
    tripId: row.trip_id,
    title: row.title,
    messageCount: row.message_count ?? row.chat_messages?.[0]?.count ?? 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function rowToMessage(row: ChatRow): ChatMessage {
  return {
    id: row.id,
    threadId: row.thread_id,
    role: row.role,
    content: row.content,
    steps: row.steps?.length ? row.steps : undefined,
    sources: row.sources?.length ? row.sources : undefined,
    places: row.places?.length ? row.places : undefined,
    clarification: row.clarification ?? undefined,
    proposal: row.proposal ?? undefined,
    warnings: row.warnings?.length ? row.warnings : undefined,
    createdAt: row.created_at,
  };
}

type ChatTurn = {
  tripId: string;
  target: { threadId: string } | { title: string };
  userMessage: Pick<ChatMessage, "id" | "content">;
  assistantMessage: Omit<ChatMessage, "threadId" | "role" | "createdAt">;
};

export function createChatRepo(db: SupabaseClient) {
  return {
    async listThreads(tripId: string, limit = 50): Promise<ChatThread[]> {
      const safeLimit = Math.min(Math.max(Math.trunc(limit), 1), 100);
      const { data, error } = await db
        .from("chat_threads")
        .select(THREAD_SELECT)
        .eq("trip_id", tripId)
        .order("updated_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(safeLimit);
      if (error) throw error;
      return ((data ?? []) as ChatThreadRow[]).map(rowToThread);
    },

    async getThread(tripId: string, threadId: string): Promise<ChatThread | null> {
      const { data, error } = await db
        .from("chat_threads")
        .select(THREAD_SELECT)
        .eq("trip_id", tripId)
        .eq("id", threadId)
        .maybeSingle();
      if (error) throw error;
      return data ? rowToThread(data as ChatThreadRow) : null;
    },

    async renameThread(tripId: string, threadId: string, title: string): Promise<ChatThread> {
      const { data, error } = await db
        .from("chat_threads")
        .update({ title })
        .eq("trip_id", tripId)
        .eq("id", threadId)
        .select(THREAD_SELECT)
        .maybeSingle();
      if (error) throw error;
      if (!data) throw new NotFoundError("대화 기록을 찾을 수 없습니다.");
      return rowToThread(data as ChatThreadRow);
    },

    async deleteThread(tripId: string, threadId: string): Promise<void> {
      const { data, error } = await db
        .from("chat_threads")
        .delete()
        .eq("trip_id", tripId)
        .eq("id", threadId)
        .select("id")
        .maybeSingle();
      if (error) throw error;
      if (!data) throw new NotFoundError("대화 기록을 찾을 수 없습니다.");
    },

    async listMessages(tripId: string, threadId: string, limit = 80): Promise<ChatMessage[]> {
      const safeLimit = Math.min(Math.max(Math.trunc(limit), 1), 200);
      const { data, error } = await db
        .from("chat_messages")
        .select("*")
        .eq("trip_id", tripId)
        .eq("thread_id", threadId)
        .order("message_order", { ascending: false })
        .limit(safeLimit);
      if (error) throw error;
      return ((data ?? []) as ChatRow[]).reverse().map(rowToMessage);
    },

    async commitTurn({ tripId, target, userMessage, assistantMessage }: ChatTurn): Promise<ChatThread> {
      const { data, error } = await db.rpc("commit_chat_turn", {
        p_trip_id: tripId,
        p_thread_id: "threadId" in target ? target.threadId : newId("thr"),
        p_title: "title" in target ? target.title : null,
        p_user_id: userMessage.id,
        p_user_content: userMessage.content,
        p_assistant: {
          id: assistantMessage.id,
          content: assistantMessage.content,
          steps: assistantMessage.steps ?? [],
          sources: assistantMessage.sources ?? [],
          places: assistantMessage.places ?? [],
          clarification: assistantMessage.clarification ?? null,
          proposal: assistantMessage.proposal ?? null,
          warnings: assistantMessage.warnings ?? [],
        },
      });
      if (error) throw error;
      const row = data?.[0] as ChatThreadRow | undefined;
      if (!row) throw new NotFoundError("대화 기록을 찾을 수 없습니다.");
      return rowToThread(row);
    },

    async updateProposalStatus(
      tripId: string,
      messageId: string,
      status: PatchProposal["status"],
    ): Promise<void> {
      const { data, error } = await db.rpc("update_chat_proposal_status", {
        p_trip_id: tripId,
        p_message_id: messageId,
        p_status: status,
      });
      if (error) throw error;
      if (!data) throw new NotFoundError("제안 메시지를 찾을 수 없습니다.");
    },
  };
}

export function defaultChatRepo() {
  return createChatRepo(getSupabaseAdmin());
}
