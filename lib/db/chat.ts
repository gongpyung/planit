import type { SupabaseClient } from "@supabase/supabase-js";
import type { ChatMessage, PatchProposal } from "../types";
import { getSupabaseAdmin } from "./client";
import { NotFoundError } from "./trips";

type ChatRow = {
  id: string;
  trip_id: string;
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

function rowToMessage(row: ChatRow): ChatMessage {
  return {
    id: row.id,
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

function messageToRow(tripId: string, message: ChatMessage): ChatRow {
  return {
    id: message.id,
    trip_id: tripId,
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
    async listMessages(tripId: string, limit = 80): Promise<ChatMessage[]> {
      const safeLimit = Math.min(Math.max(Math.trunc(limit), 1), 200);
      const { data, error } = await db
        .from("chat_messages")
        .select("*")
        .eq("trip_id", tripId)
        .order("created_at", { ascending: false })
        // Reversing this result puts users before assistants at the same timestamp.
        .order("role", { ascending: true })
        .order("id", { ascending: false })
        .limit(safeLimit);
      if (error) throw error;
      return ((data ?? []) as ChatRow[]).reverse().map(rowToMessage);
    },

    async appendMessage(tripId: string, message: ChatMessage): Promise<void> {
      const { error } = await db.from("chat_messages").insert(messageToRow(tripId, message));
      if (error) throw error;
    },

    async appendTurn(
      tripId: string,
      userMessage: ChatMessage,
      assistantMessage: ChatMessage,
    ): Promise<void> {
      const { error } = await db
        .from("chat_messages")
        .insert([messageToRow(tripId, userMessage), messageToRow(tripId, assistantMessage)]);
      if (error) throw error;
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

    async clearMessages(tripId: string): Promise<void> {
      const { error } = await db.from("chat_messages").delete().eq("trip_id", tripId);
      if (error) throw error;
    },
  };
}

export function defaultChatRepo() {
  return createChatRepo(getSupabaseAdmin());
}
