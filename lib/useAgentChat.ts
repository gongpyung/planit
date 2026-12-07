"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  completeStreamingTurn,
  extractDoneThread,
  finalizePendingSteps,
  parseSseBuffer,
  reduceStreamingTurn,
  resolveNextAssistantId,
  upsertStep,
  type SseEvent,
} from "@/lib/ai/protocol";
import { removeThreadById, replaceThreadInPlace, upsertThreadSorted } from "@/lib/chat-threads";
import { newId } from "@/lib/ids";
import { summarizeOpsNotice } from "@/lib/ops-catalog";
import type { ChatMessage, ChatThread, Op, PatchProposal } from "@/lib/types";

export { finalizePendingSteps, parseSseBuffer, upsertStep, type SseEvent };

/** Error thrown when a chat mutation receives HTTP 401 after notifying onUnauthorized. */
class ChatUnauthorizedError extends Error {}

async function readChatActionError(
  res: Response,
  fallback: string,
  onUnauthorized?: () => void,
): Promise<Error> {
  const data = (await res.json().catch(() => null)) as { error?: string } | null;
  const message = data?.error || fallback;
  if (res.status === 401) {
    onUnauthorized?.();
    return new ChatUnauthorizedError(message);
  }
  return new Error(message);
}

export function resolveUndoableProposalId(
  lastAppliedId: string | null,
  messages: ChatMessage[],
): string | null {
  if (!lastAppliedId) return null;
  return messages.find((m) => m.id === lastAppliedId && m.proposal?.status === "applied")?.id ?? null;
}

export function useAgentChat({
  tripId,
  isEditor,
  onUnauthorized,
  onApplyOps,
  onFlashStops,
  onNotify,
}: {
  tripId: string;
  isEditor: boolean;
  onUnauthorized?: () => void;
  onApplyOps?: (
    tripId: string,
    ops: Op[],
    options?: { label?: string; proposalMessageId?: string },
  ) => Promise<{ applied: number; warnings: string[]; touchedStopIds: string[] }>;
  onFlashStops?: (stopIds: string[]) => void;
  onNotify?: (message: string, options?: { canUndo?: boolean; proposalMessageId?: string }) => void;
}) {
  const [threadsByTrip, setThreadsByTrip] = useState<Record<string, ChatThread[]>>({});
  const [activeThreadIdByTrip, setActiveThreadIdByTrip] = useState<Record<string, string | null>>({});
  const [messagesByTrip, setMessagesByTrip] = useState<Record<string, ChatMessage[]>>({});
  const [loadingByTrip, setLoadingByTrip] = useState<Record<string, boolean>>({});
  const [streamingMsgIdByTrip, setStreamingMsgIdByTrip] = useState<Record<string, string | null>>({});
  const [errorByTrip, setErrorByTrip] = useState<Record<string, string>>({});

  const [lastAppliedByTrip, setLastAppliedByTrip] = useState<Record<string, string | null>>({});
  // A pending action stores the proposal ID for apply, or null for dismiss/rename/delete.
  const [pendingActions, setPendingActions] = useState<Record<string, string | null>>({});
  const actionTrips = useRef(new Set<string>());
  const visibleTrip = useRef("");
  visibleTrip.current = tripId;

  const loadedTripsRef = useRef<Set<string>>(new Set());
  const controllersRef = useRef<Map<string, AbortController>>(new Map());
  const streamingRef = useRef<Record<string, string | null>>({});
  streamingRef.current = streamingMsgIdByTrip;
  const activeThreadRef = useRef<Record<string, string | null>>({});
  activeThreadRef.current = activeThreadIdByTrip;
  const switchSeqByTrip = useRef<Record<string, number>>({});
  const onUnauthorizedRef = useRef(onUnauthorized);
  onUnauthorizedRef.current = onUnauthorized;

  useEffect(() => {
    if (isEditor) return;
    for (const controller of controllersRef.current.values()) {
      controller.abort();
    }
    controllersRef.current.clear();
    loadedTripsRef.current.clear();
    switchSeqByTrip.current = {};
    activeThreadRef.current = {};
    setLastAppliedByTrip({});
    setThreadsByTrip({});
    setActiveThreadIdByTrip({});
    setMessagesByTrip({});
    setLoadingByTrip({});
    setStreamingMsgIdByTrip({});
    setErrorByTrip({});
  }, [isEditor]);

  useEffect(() => {
    if (!isEditor || !tripId) return;
    if (loadedTripsRef.current.has(tripId)) return;

    let cancelled = false;
    const targetTripId = tripId;
    setLoadingByTrip((prev) => ({ ...prev, [targetTripId]: true }));

    fetch(`/api/trips/${encodeURIComponent(targetTripId)}/chat`, { cache: "no-store" })
      .then(async (res) => {
        const data = (await res.json().catch(() => null)) as
          | { threads?: ChatThread[]; activeThreadId?: string | null; messages?: ChatMessage[]; error?: string }
          | null;
        if (!res.ok) {
          if (res.status === 401) {
            onUnauthorizedRef.current?.();
          }
          throw new Error(data?.error || "대화 내역을 불러오지 못했습니다.");
        }
        return {
          threads: data?.threads ?? [],
          activeThreadId: data?.activeThreadId ?? null,
          messages: data?.messages ?? [],
        };
      })
      .then(({ threads: loadedThreads, activeThreadId: loadedActiveId, messages: loadedMessages }) => {
        if (cancelled) return;
        loadedTripsRef.current.add(targetTripId);
        setThreadsByTrip((prev) =>
          prev[targetTripId] !== undefined ? prev : { ...prev, [targetTripId]: loadedThreads },
        );
        // Never overwrite an active or already-updated local conversation for this trip.
        if (streamingRef.current[targetTripId]) return;
        if (activeThreadRef.current[targetTripId] === undefined) {
          activeThreadRef.current = { ...activeThreadRef.current, [targetTripId]: loadedActiveId };
        }
        setActiveThreadIdByTrip((prev) =>
          prev[targetTripId] !== undefined ? prev : { ...prev, [targetTripId]: loadedActiveId },
        );
        setMessagesByTrip((prev) =>
          prev[targetTripId] !== undefined ? prev : { ...prev, [targetTripId]: loadedMessages },
        );
        setErrorByTrip((prev) => ({ ...prev, [targetTripId]: "" }));
      })
      .catch((err) => {
        if (cancelled) return;
        setErrorByTrip((prev) => ({
          ...prev,
          [targetTripId]:
            err instanceof Error ? err.message : "대화 내역을 불러오지 못했습니다.",
        }));
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingByTrip((prev) => ({ ...prev, [targetTripId]: false }));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isEditor, tripId]);

  const sendMessage = useCallback(
    async (rawText: string) => {
      const text = rawText.trim();
      if (!isEditor || !tripId || !text) return;
      if (streamingRef.current[tripId]) return;

      const targetTripId = tripId;
      const targetThreadId = activeThreadRef.current[targetTripId] ?? null;
      switchSeqByTrip.current[targetTripId] = (switchSeqByTrip.current[targetTripId] ?? 0) + 1;
      const now = new Date().toISOString();
      const userMsg: ChatMessage = {
        id: newId("msg"),
        role: "user",
        content: text,
        createdAt: now,
      };
      let assistantId = newId("msg");
      let currentAssistantId = assistantId;
      const assistantPlaceholder: ChatMessage = {
        id: assistantId,
        role: "assistant",
        content: "",
        steps: [
          {
            id: "client-analyze",
            tool: "analyze",
            label: "질문을 분석하고 있어요",
            status: "running",
          },
        ],
        createdAt: now,
      };

      const controller = new AbortController();
      controllersRef.current.set(targetTripId, controller);

      setLoadingByTrip((prev) => ({ ...prev, [targetTripId]: false }));
      setErrorByTrip((prev) => ({ ...prev, [targetTripId]: "" }));
      setStreamingMsgIdByTrip((prev) => ({ ...prev, [targetTripId]: assistantId }));
      setMessagesByTrip((prev) => ({
        ...prev,
        [targetTripId]: [...(prev[targetTripId] ?? []), userMsg, assistantPlaceholder],
      }));

      try {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            tripId: targetTripId,
            threadId: targetThreadId ?? undefined,
            message: text,
          }),
          signal: controller.signal,
        });

        if (!res.ok) {
          throw await readChatActionError(
            res,
            "AI 에이전트 요청을 처리하지 못했습니다.",
            onUnauthorizedRef.current,
          );
        }

        if (!res.body) {
          throw new Error("스트리밍 응답을 받지 못했습니다.");
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder("utf-8");
        let buffer = "";
        let doneReceived = false;

        const handleSseEvent = (evt: SseEvent) => {
          const prevId = currentAssistantId;
          const nextId = resolveNextAssistantId(prevId, evt);
          currentAssistantId = nextId;
          assistantId = nextId;
          if (evt.event === "done") {
            doneReceived = true;
            loadedTripsRef.current.add(targetTripId);
            const doneThread = extractDoneThread(evt);
            if (doneThread) {
              activeThreadRef.current = { ...activeThreadRef.current, [targetTripId]: doneThread.id };
              setActiveThreadIdByTrip((prev) => ({ ...prev, [targetTripId]: doneThread.id }));
              setThreadsByTrip((prev) => ({
                ...prev,
                [targetTripId]: upsertThreadSorted(prev[targetTripId] ?? [], doneThread),
              }));
            }
          }
          if (evt.event === "error" && evt.data && typeof evt.data === "object") {
            const msg = (evt.data as { message?: unknown }).message;
            setErrorByTrip((prev) => ({
              ...prev,
              [targetTripId]:
                typeof msg === "string" && msg ? msg : "AI 에이전트 요청 중 오류가 발생했습니다.",
            }));
          }
          if (nextId !== prevId) {
            setStreamingMsgIdByTrip((prev) => ({ ...prev, [targetTripId]: nextId }));
          }
          setMessagesByTrip((prev) => {
            const list = prev[targetTripId];
            if (!list) return prev;
            const reduced = reduceStreamingTurn(
              { messages: list, assistantId: prevId, doneReceived, error: "" },
              evt,
            );
            return { ...prev, [targetTripId]: reduced.messages };
          });
        };

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const parsed = parseSseBuffer(buffer);
          buffer = parsed.rest;
          for (const evt of parsed.events) {
            handleSseEvent(evt);
          }
        }

        buffer += decoder.decode();
        if (buffer.trim()) {
          const parsed = parseSseBuffer(`${buffer}\n\n`);
          for (const evt of parsed.events) {
            handleSseEvent(evt);
          }
        }

        setMessagesByTrip((prev) => {
          const list = prev[targetTripId];
          if (!list) return prev;
          return {
            ...prev,
            [targetTripId]: completeStreamingTurn(
              { messages: list, assistantId: currentAssistantId, doneReceived, error: "" },
            ).messages,
          };
        });
      } catch (err) {
        setMessagesByTrip((prev) => {
          const list = prev[targetTripId];
          if (!list) return prev;
          return {
            ...prev,
            [targetTripId]: completeStreamingTurn(
              { messages: list, assistantId: currentAssistantId, doneReceived: false, error: "" },
              { aborted: true },
            ).messages,
          };
        });
        if ((err as { name?: string })?.name === "AbortError") {
          return;
        }
        setErrorByTrip((prev) => ({
          ...prev,
          [targetTripId]:
            err instanceof Error ? err.message : "AI 에이전트 요청 중 오류가 발생했습니다.",
        }));
      } finally {
        if (controllersRef.current.get(targetTripId) === controller) {
          controllersRef.current.delete(targetTripId);
        }
        setStreamingMsgIdByTrip((prev) => ({ ...prev, [targetTripId]: null }));
      }
    },
    [isEditor, tripId],
  );

  const clearLastAppliedProposal = useCallback((targetTripId: string) => {
    setLastAppliedByTrip((prev) => ({ ...prev, [targetTripId]: null }));
  }, []);

  async function runChatAction(
    applyingId: string | null,
    fallback: string,
    action: () => Promise<void>,
  ) {
    if (!isEditor || !tripId || actionTrips.current.has(tripId)) return;
    actionTrips.current.add(tripId);
    setPendingActions((prev) => ({ ...prev, [tripId]: applyingId }));
    try {
      await action();
    } catch (err) {
      const message = err instanceof Error ? err.message : fallback;
      if (applyingId === null && !(err instanceof ChatUnauthorizedError)) {
        setErrorByTrip((prev) => ({ ...prev, [tripId]: message }));
      }
      if (!(err instanceof ChatUnauthorizedError) && visibleTrip.current === tripId) {
        onNotify?.(message);
      }
    } finally {
      actionTrips.current.delete(tripId);
      setPendingActions((prev) => {
        const next = { ...prev };
        delete next[tripId];
        return next;
      });
    }
  }

  function setProposalStatus(messageId: string, status: "applied" | "dismissed") {
    setMessagesByTrip((prev) => ({
      ...prev,
      [tripId]: (prev[tripId] ?? []).map((m) =>
        m.id === messageId && m.proposal ? { ...m, proposal: { ...m.proposal, status } } : m,
      ),
    }));
  }

  async function applyProposal(messageId: string, proposal: PatchProposal) {
    if (!onApplyOps || proposal.status !== "pending") return;
    await runChatAction(proposal.id, "일정에 반영하지 못했습니다.", async () => {
      const result = await onApplyOps(tripId, proposal.ops, {
        label: proposal.summary,
        proposalMessageId: messageId,
      });
      setProposalStatus(messageId, "applied");
      if (result.applied > 0) {
        setLastAppliedByTrip((prev) => ({ ...prev, [tripId]: messageId }));
      }
      if (visibleTrip.current !== tripId) return;
      onFlashStops?.(result.touchedStopIds);
      const base = summarizeOpsNotice(proposal.ops, result.touchedStopIds);
      const notice = result.warnings.length ? `${base.replace(/\.$/, "")} (${result.warnings[0]})` : base;
      onNotify?.(notice, { canUndo: result.applied > 0, proposalMessageId: messageId });
    });
  }

  async function dismissProposal(messageId: string) {
    const fallback = "제안 상태를 변경하지 못했습니다.";
    await runChatAction(null, fallback, async () => {
      const res = await fetch(`/api/trips/${encodeURIComponent(tripId)}/chat`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messageId, status: "dismissed" }),
      });
      if (!res.ok) throw await readChatActionError(res, fallback, onUnauthorizedRef.current);
      setProposalStatus(messageId, "dismissed");
      if (visibleTrip.current === tripId) onNotify?.("제안을 건너뛰었습니다.");
    });
  }

  const startNewThread = useCallback(() => {
    if (!isEditor || !tripId) return;
    if (streamingRef.current[tripId] || actionTrips.current.has(tripId)) return;
    switchSeqByTrip.current[tripId] = (switchSeqByTrip.current[tripId] ?? 0) + 1;
    activeThreadRef.current = { ...activeThreadRef.current, [tripId]: null };
    setActiveThreadIdByTrip((prev) => ({ ...prev, [tripId]: null }));
    setMessagesByTrip((prev) => ({ ...prev, [tripId]: [] }));
    setLoadingByTrip((prev) => ({ ...prev, [tripId]: false }));
    setErrorByTrip((prev) => ({ ...prev, [tripId]: "" }));
    clearLastAppliedProposal(tripId);
  }, [clearLastAppliedProposal, isEditor, tripId]);

  const selectThread = useCallback(
    async (threadId: string) => {
      if (!isEditor || !tripId || !threadId) return;
      if (streamingRef.current[tripId] || actionTrips.current.has(tripId)) return;
      if (activeThreadRef.current[tripId] === threadId) return;

      const targetTripId = tripId;
      const seq = (switchSeqByTrip.current[targetTripId] ?? 0) + 1;
      switchSeqByTrip.current[targetTripId] = seq;
      setLoadingByTrip((prev) => ({ ...prev, [targetTripId]: true }));
      setErrorByTrip((prev) => ({ ...prev, [targetTripId]: "" }));

      try {
        const res = await fetch(
          `/api/trips/${encodeURIComponent(targetTripId)}/chat/${encodeURIComponent(threadId)}`,
          { cache: "no-store" },
        );
        if (!res.ok) {
          throw await readChatActionError(
            res,
            "대화 내역을 불러오지 못했습니다.",
            onUnauthorizedRef.current,
          );
        }
        const data = (await res.json()) as { thread: ChatThread; messages: ChatMessage[] };
        if (switchSeqByTrip.current[targetTripId] !== seq) return;
        activeThreadRef.current = { ...activeThreadRef.current, [targetTripId]: data.thread.id };
        setActiveThreadIdByTrip((prev) => ({ ...prev, [targetTripId]: data.thread.id }));
        setMessagesByTrip((prev) => ({ ...prev, [targetTripId]: data.messages ?? [] }));
        setThreadsByTrip((prev) => ({
          ...prev,
          [targetTripId]: replaceThreadInPlace(prev[targetTripId] ?? [], data.thread),
        }));
      } catch (err) {
        if (switchSeqByTrip.current[targetTripId] !== seq) return;
        if (!(err instanceof ChatUnauthorizedError)) {
          const message = err instanceof Error ? err.message : "대화 내역을 불러오지 못했습니다.";
          setErrorByTrip((prev) => ({ ...prev, [targetTripId]: message }));
          if (visibleTrip.current === targetTripId) onNotify?.(message);
        }
      } finally {
        if (switchSeqByTrip.current[targetTripId] === seq) {
          setLoadingByTrip((prev) => ({ ...prev, [targetTripId]: false }));
        }
      }
    },
    [isEditor, onNotify, tripId],
  );

  async function renameThread(threadId: string, title: string): Promise<ChatThread | null> {
    const targetTripId = tripId;
    const fallback = "대화 이름을 변경하지 못했습니다.";
    let updated: ChatThread | null = null;
    await runChatAction(null, fallback, async () => {
      const res = await fetch(
        `/api/trips/${encodeURIComponent(targetTripId)}/chat/${encodeURIComponent(threadId)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title }),
        },
      );
      if (!res.ok) throw await readChatActionError(res, fallback, onUnauthorizedRef.current);
      const data = (await res.json()) as { thread: ChatThread };
      updated = data.thread;
      setThreadsByTrip((prev) => ({
        ...prev,
        [targetTripId]: replaceThreadInPlace(prev[targetTripId] ?? [], data.thread),
      }));
    });
    return updated;
  }

  async function deleteThread(threadId: string): Promise<boolean> {
    const targetTripId = tripId;
    const fallback = "대화 기록을 삭제하지 못했습니다.";
    let deleted = false;
    await runChatAction(null, fallback, async () => {
      const res = await fetch(
        `/api/trips/${encodeURIComponent(targetTripId)}/chat/${encodeURIComponent(threadId)}`,
        { method: "DELETE" },
      );
      if (!res.ok) throw await readChatActionError(res, fallback, onUnauthorizedRef.current);
      deleted = true;
      setThreadsByTrip((prev) => ({
        ...prev,
        [targetTripId]: removeThreadById(prev[targetTripId] ?? [], threadId),
      }));
      if (activeThreadRef.current[targetTripId] === threadId) {
        controllersRef.current.get(targetTripId)?.abort();
        controllersRef.current.delete(targetTripId);
        switchSeqByTrip.current[targetTripId] = (switchSeqByTrip.current[targetTripId] ?? 0) + 1;
        activeThreadRef.current = { ...activeThreadRef.current, [targetTripId]: null };
        setActiveThreadIdByTrip((prev) => ({ ...prev, [targetTripId]: null }));
        setMessagesByTrip((prev) => ({ ...prev, [targetTripId]: [] }));
        setLoadingByTrip((prev) => ({ ...prev, [targetTripId]: false }));
        setErrorByTrip((prev) => ({ ...prev, [targetTripId]: "" }));
        clearLastAppliedProposal(targetTripId);
      }
    });
    return deleted;
  }

  const stopStreaming = useCallback(() => {
    if (!tripId) return;
    controllersRef.current.get(tripId)?.abort();
  }, [tripId]);

  const threads = tripId ? (threadsByTrip[tripId] ?? []) : [];
  const activeThreadId = tripId ? (activeThreadIdByTrip[tripId] ?? null) : null;
  const activeThread = activeThreadId
    ? (threads.find((t) => t.id === activeThreadId) ?? null)
    : null;
  const messages = tripId ? (messagesByTrip[tripId] ?? []) : [];
  const loading = tripId ? Boolean(loadingByTrip[tripId]) : false;
  const streamingMessageId = tripId ? (streamingMsgIdByTrip[tripId] ?? null) : null;
  const streaming = Boolean(streamingMessageId);
  const error = tripId ? (errorByTrip[tripId] ?? "") : "";

  return {
    threads,
    activeThreadId,
    activeThread,
    messages,
    loading,
    streaming,
    streamingMessageId,
    error,
    sendMessage,
    stopStreaming,
    startNewThread,
    selectThread,
    renameThread,
    deleteThread,
    dismissProposal,
    applyProposal,
    applyingProposalId: pendingActions[tripId] ?? null,
    chatActionPending: Object.hasOwn(pendingActions, tripId),
    undoableMessageId: resolveUndoableProposalId(lastAppliedByTrip[tripId] ?? null, messages),
    clearLastAppliedProposal,
  };
}
