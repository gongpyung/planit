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
    messageCount: row.chat_messages?.[0]?.count ?? 0,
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

function messageToRow(tripId: string, threadId: string, message: ChatMessage): ChatRow {
  return {
    id: message.id,
    trip_id: tripId,
    thread_id: threadId,
    role: message.role,
    content: message.content,
    steps: message.steps ?? [],
    sources: message.sources ?? [],
    places: message.places ?? [],
    clarification: message.clarification ?? null,
    proposal: message.proposal ?? null,
    warnings: message.warnings ?? [],
    created_at: message.createdAt,
  };
}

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

    async createThread(
      tripId: string,
      title: string,
      now: string = new Date().toISOString(),
    ): Promise<ChatThread> {
      const id = newId("thr");
      const { data, error } = await db
        .from("chat_threads")
        .insert({
          id,
          trip_id: tripId,
          title,
          created_at: now,
          updated_at: now,
        })
        .select("id, trip_id, title, created_at, updated_at")
        .single();
      if (error) throw error;
      return rowToThread(data as ChatThreadRow);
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
        .order("created_at", { ascending: false })
        // Reversing this result puts users before assistants at the same timestamp.
        .order("role", { ascending: true })
        .order("id", { ascending: false })
        .limit(safeLimit);
      if (error) throw error;
      return ((data ?? []) as ChatRow[]).reverse().map(rowToMessage);
    },

    async appendTurn(
      tripId: string,
      threadId: string,
      userMessage: ChatMessage,
      assistantMessage: ChatMessage,
    ): Promise<void> {
      const { error } = await db
        .from("chat_messages")
        .insert([
          messageToRow(tripId, threadId, userMessage),
          messageToRow(tripId, threadId, assistantMessage),
        ]);
      if (error) {
        if ((error as { code?: string }).code === "23503") {
          throw new NotFoundError("대화 기록을 찾을 수 없습니다.");
        }
        throw error;
      }

      const { error: touchErr } = await db
        .from("chat_threads")
        .update({ updated_at: assistantMessage.createdAt })
        .eq("trip_id", tripId)
        .eq("id", threadId);
      if (touchErr) throw touchErr;
    },

    async updateProposalStatus(
      tripId: string,
      messageId: string,
      status: PatchProposal["status"],
    ): Promise<void> {
      const { data, error } = await db
        .from("chat_messages")
        .select("proposal")
        .eq("id", messageId)
        .eq("trip_id", tripId)
        .maybeSingle();
      if (error) throw error;
      if (!data?.proposal) throw new NotFoundError("제안 메시지를 찾을 수 없습니다.");
      const nextProposal = { ...(data.proposal as PatchProposal), status };
      const { error: updateErr } = await db
        .from("chat_messages")
        .update({ proposal: nextProposal })
        .eq("id", messageId)
        .eq("trip_id", tripId);
      if (updateErr) throw updateErr;
    },
  };
}

export function defaultChatRepo() {
  return createChatRepo(getSupabaseAdmin());
}
