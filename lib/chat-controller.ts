import { completeStreamingTurn, reduceStreamingTurn, type StreamingTurnState } from "@/lib/ai/protocol";
import { removeThreadById, replaceThreadInPlace, upsertThreadSorted } from "@/lib/chat-threads";
import type { ChatTransport } from "@/lib/chat-transport";
import { UnauthorizedError } from "@/lib/editor-access";
import { newId } from "@/lib/ids";
import { summarizeOpsNotice } from "@/lib/ops-catalog";
import type { ChatMessage, ChatThread, PatchProposal, Trip } from "@/lib/types";

export type RenameThreadResult =
  | { ok: true; thread: ChatThread }
  | { ok: false; error: string | null };

export interface ChatCallbacks {
  onUnauthorized?: (expected: AbortSignal) => void;
  onApplyProposal?: (
    tripId: string,
    messageId: string,
    proposal: Pick<PatchProposal, "ops" | "summary">,
  ) => Promise<{ trip: Pick<Trip, "version">; applied: number; warnings: string[]; touchedStopIds: string[] }>;
  onFlashStops?: (stopIds: string[]) => void;
  onNotify?: (message: string, options?: { canUndo?: boolean; undoVersion?: number }) => void;
}

const empty = {
  threads: [] as ChatThread[],
  activeThreadId: null as string | null,
  activeThread: null as ChatThread | null,
  messages: [] as ChatMessage[],
  loading: false,
  historyLoading: false,
  historyError: "",
  canRetryHistory: false,
  selectingThreadId: null as string | null,
  canSend: false,
  streaming: false,
  streamingMessageId: null as string | null,
  error: "",
  applyingProposalId: null as string | null,
  chatActionPending: false,
};

type Snapshot = typeof empty;
type History = Awaited<ReturnType<ChatTransport["loadTrip"]>>;
type HistoryChange = (history: History) => History;
type HistoryRead = { request: AbortController; changes: HistoryChange[] };

interface TripChat {
  id: string;
  snapshot: Snapshot;
  needsRestore: boolean;
  hasConfirmedTarget: boolean;
  history?: HistoryRead;
  selection?: HistoryRead & { historyLoaded: boolean };
  deferredRestore?: History;
  turn?: AbortController;
  lastApplied?: { messageId: string; version: number };
}

const historyFailure = "대화 내역을 불러오지 못했습니다.";
const turnFailure = "AI 에이전트 요청 중 오류가 발생했습니다.";

export function createChatController(transport: ChatTransport, callbacks: ChatCallbacks = {}) {
  const trips = new Map<string, TripChat>();
  const listeners = new Set<() => void>();
  let access: AbortSignal | null = null;
  let activeTripId = "";
  let visibleTrip = "";
  let opened = false;

  function notify() {
    for (const listener of listeners) listener();
  }

  function publish(trip: TripChat, patch: Partial<Snapshot> = {}) {
    const next = { ...trip.snapshot, ...patch };
    next.activeThread = next.threads.find(t => t.id === next.activeThreadId) ?? null;
    next.streaming = !!trip.turn;
    next.historyLoading = !!trip.history;
    next.loading = !!trip.selection || (trip.needsRestore && next.historyLoading);
    next.canRetryHistory = !!next.historyError && !next.historyLoading;
    next.canSend = visibleTrip === trip.id && !trip.needsRestore && !trip.selection && !trip.turn;
    if (Object.entries(next).every(([key, value]) => trip.snapshot[key as keyof Snapshot] === value)) return;
    trip.snapshot = next;
    notify();
  }

  function cancelReads(trip: TripChat) {
    trip.history?.request.abort();
    trip.selection?.request.abort();
    trip.history = undefined;
    trip.selection = undefined;
    trip.deferredRestore = undefined;
  }

  function reset() {
    access?.removeEventListener("abort", reset);
    access = null;
    activeTripId = "";
    visibleTrip = "";
    if (trips.size === 0) return;
    for (const trip of trips.values()) {
      cancelReads(trip);
      trip.turn?.abort();
      trip.turn = undefined;
    }
    trips.clear();
    notify();
  }

  function expired(error: unknown) {
    if (!(error instanceof UnauthorizedError) || !access) return false;
    const expected = access;
    reset();
    callbacks.onUnauthorized?.(expected);
    return true;
  }

  function confirmTarget(trip: TripChat) {
    trip.hasConfirmedTarget = true;
    trip.needsRestore = false;
    trip.deferredRestore = undefined;
  }

  function takeDeferredRestore(trip: TripChat) {
    const restore = trip.deferredRestore;
    if (!restore) return {};
    confirmTarget(trip);
    return { activeThreadId: restore.activeThreadId, messages: restore.messages };
  }

  // Replay confirmed changes that arrived while a history request was in flight.
  function changeHistory(trip: TripChat, change: HistoryChange) {
    trip.history?.changes.push(change);
    trip.selection?.changes.push(change);
    if (trip.deferredRestore) trip.deferredRestore = change(trip.deferredRestore);
    const { threads, activeThreadId, messages } = trip.snapshot;
    return change({ threads, activeThreadId, messages });
  }

  async function loadHistory(trip: TripChat) {
    trip.history?.request.abort();
    const request = new AbortController();
    const changes: HistoryChange[] = [];
    trip.history = { request, changes };
    publish(trip, { historyError: "" });
    try {
      const result = await transport.loadTrip(trip.id, request.signal);
      if (trip.history?.request !== request) return;
      const history = changes.reduce((current, change) => change(current), result);
      trip.history = undefined;
      if (trip.selection) trip.selection.historyLoaded = true;
      const restore = trip.needsRestore && !trip.selection;
      if (restore) confirmTarget(trip);
      else if (trip.needsRestore) trip.deferredRestore = history;
      publish(trip, restore ? { ...history, error: "" } : { threads: history.threads });
    } catch (error) {
      if (trip.history?.request !== request || expired(error)) return;
      trip.history = undefined;
      publish(trip, { historyError: error instanceof Error ? error.message : historyFailure });
    }
  }

  function setContext(tripId: string, open: boolean, signal: AbortSignal | null) {
    const nextAccess = signal?.aborted ? null : signal;
    if (access !== nextAccess) {
      reset();
      access = nextAccess;
      access?.addEventListener("abort", reset);
    }
    activeTripId = tripId;
    const nextTrip = open && access ? tripId : "";
    if (nextTrip === visibleTrip) return;
    const previous = trips.get(visibleTrip);
    visibleTrip = nextTrip;
    if (previous) {
      cancelReads(previous);
      publish(previous, { selectingThreadId: null });
    }
    if (!nextTrip) return;
    const trip = trips.get(nextTrip) ?? {
      id: nextTrip, snapshot: empty, needsRestore: false, hasConfirmedTarget: !opened,
    };
    trips.set(nextTrip, trip);
    trip.needsRestore = opened && !trip.turn;
    opened = true;
    void loadHistory(trip);
  }

  function startNewThread(id: string) {
    const trip = trips.get(id);
    if (!trip || visibleTrip !== id || trip.turn || trip.snapshot.chatActionPending) return false;
    trip.selection?.request.abort();
    trip.selection = undefined;
    confirmTarget(trip);
    trip.lastApplied = undefined;
    publish(trip, { activeThreadId: null, messages: [], selectingThreadId: null, error: "" });
    return true;
  }

  async function selectThread(id: string, threadId: string) {
    const trip = trips.get(id);
    if (!trip || visibleTrip !== id || !threadId || trip.turn || trip.snapshot.chatActionPending) return false;
    trip.selection?.request.abort();
    // A failed explicit selection can fall back to the current confirmed target.
    if (trip.hasConfirmedTarget) trip.needsRestore = false;
    if (trip.snapshot.activeThreadId === threadId && !trip.needsRestore) {
      trip.selection = undefined;
      publish(trip, { selectingThreadId: null, error: "" });
      return true;
    }
    const request = new AbortController();
    const changes: HistoryChange[] = [];
    const selection = { request, changes, historyLoaded: false };
    trip.selection = selection;
    publish(trip, { selectingThreadId: threadId, error: "" });
    try {
      const { thread, messages } = await transport.loadThread(id, threadId, request.signal);
      if (trip.selection?.request !== request) return false;
      trip.selection = undefined;
      confirmTarget(trip);
      const history = changes.reduce<History>((current, change) => change(current), {
        threads: selection.historyLoaded
          ? trip.snapshot.threads
          : replaceThreadInPlace(trip.snapshot.threads, thread),
        activeThreadId: thread.id,
        messages,
      });
      publish(trip, { ...history, selectingThreadId: null });
      return true;
    } catch (error) {
      if (trip.selection?.request !== request || expired(error)) return false;
      trip.selection = undefined;
      const message = error instanceof Error ? error.message : historyFailure;
      publish(trip, {
        ...takeDeferredRestore(trip),
        selectingThreadId: null,
        error: message,
      });
      callbacks.onNotify?.(message);
      return false;
    }
  }

  function finish(trip: TripChat, doneReceived: boolean, error = trip.snapshot.error) {
    const { messages, streamingMessageId } = trip.snapshot;
    if (!streamingMessageId) return;
    trip.turn = undefined;
    const final = completeStreamingTurn({ messages, assistantId: streamingMessageId, doneReceived, error });
    publish(trip, { messages: final.messages, streamingMessageId: null, error });
  }

  async function stream(trip: TripChat, request: AbortController, threadId: string | null, message: string) {
    let doneReceived = false;
    try {
      const events = transport.sendTurn({ tripId: trip.id, threadId, message }, request.signal);
      for await (const event of events) {
        if (trip.turn !== request) return;
        const { messages, streamingMessageId, error } = trip.snapshot;
        const current: StreamingTurnState = { messages, assistantId: streamingMessageId!, doneReceived, error };
        const next = reduceStreamingTurn(current, event);
        if (next === current) continue;
        doneReceived = next.doneReceived;
        const thread = next.thread;
        const patch: Partial<Snapshot> = {
          messages: next.messages, streamingMessageId: next.assistantId, error: next.error,
        };
        if (thread?.tripId === trip.id) {
          patch.activeThreadId = thread.id;
          patch.threads = changeHistory(trip, history => ({
            ...history, threads: upsertThreadSorted(history.threads, thread),
          })).threads;
        }
        publish(trip, patch);
      }
      if (trip.turn === request) finish(trip, doneReceived);
    } catch (error) {
      if (trip.turn !== request || expired(error)) return;
      finish(trip, false, error instanceof Error ? error.message : turnFailure);
    }
  }

  function sendMessage(id: string, raw: string) {
    const trip = trips.get(id);
    const message = raw.trim();
    if (!trip?.snapshot.canSend || !message) return false;
    const { activeThreadId, messages } = trip.snapshot;
    const createdAt = new Date().toISOString();
    const assistantId = newId("msg");
    const request = new AbortController();
    trip.turn = request;
    publish(trip, {
      error: "",
      streamingMessageId: assistantId,
      messages: [
        ...messages,
        { id: newId("msg"), role: "user", content: message, createdAt },
        {
          id: assistantId, role: "assistant", content: "", createdAt,
          steps: [{ id: "client-analyze", tool: "analyze", label: "질문을 분석하고 있어요", status: "running" }],
        },
      ],
    });
    void stream(trip, request, activeThreadId, message);
    return true;
  }

  function stopStreaming(id: string) {
    const trip = trips.get(id);
    if (!trip?.turn) return;
    trip.turn.abort();
    finish(trip, false);
  }

  function isActiveTrip(trip: TripChat) {
    return activeTripId === trip.id && trips.get(trip.id) === trip;
  }

  async function mutate<T>(
    id: string,
    applyingProposalId: string | null,
    fallback: string,
    run: (signal: AbortSignal) => Promise<T>,
    commit: (trip: TripChat, result: T) => void,
    inlineError = false,
  ) {
    const trip = trips.get(id);
    const expected = access;
    if (!expected || !trip || visibleTrip !== id || trip.snapshot.chatActionPending) return { ok: false, error: null } as const;
    publish(trip, { chatActionPending: true, applyingProposalId });
    try {
      const result = await run(expected);
      if (trips.get(id) !== trip) return { ok: false, error: null } as const;
      commit(trip, result);
      return { ok: true, result } as const;
    } catch (error) {
      if (trips.get(id) !== trip || expired(error)) return { ok: false, error: null } as const;
      const message = error instanceof Error ? error.message : fallback;
      if (!inlineError) {
        if (!applyingProposalId) publish(trip, { error: message });
        if (isActiveTrip(trip)) callbacks.onNotify?.(message);
      }
      return { ok: false, error: message } as const;
    } finally {
      if (trips.get(id) === trip) publish(trip, { chatActionPending: false, applyingProposalId: null });
    }
  }

  function markProposal(trip: TripChat, messageId: string, status: "applied" | "dismissed") {
    publish(trip, changeHistory(trip, history => ({
      ...history,
      messages: history.messages.map(m =>
        m.id === messageId && m.proposal ? { ...m, proposal: { ...m.proposal, status } } : m,
      ),
    })));
  }

  return {
    setContext,
    getSnapshot: (id: string) => trips.get(id)?.snapshot ?? empty,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    sendMessage,
    stopStreaming,
    startNewThread,
    selectThread,
    async retryHistory(id: string) {
      const trip = trips.get(id);
      if (trip?.snapshot.canRetryHistory && visibleTrip === id) await loadHistory(trip);
    },
    async renameThread(id: string, threadId: string, title: string): Promise<RenameThreadResult> {
      const result = await mutate(id, null, "대화 이름을 변경하지 못했습니다.",
        signal => transport.renameThread(id, threadId, title, signal),
        (trip, thread) => {
          publish(trip, changeHistory(trip, history => ({
            ...history,
            threads: history.threads.map(row => row.id === thread.id ? { ...row, title: thread.title } : row),
          })));
          if (isActiveTrip(trip)) callbacks.onNotify?.("대화 이름을 변경했습니다.");
        },
        true,
      );
      return result.ok ? { ok: true, thread: result.result } : result;
    },
    async deleteThread(id: string, threadId: string) {
      const result = await mutate(id, null, "대화 기록을 삭제하지 못했습니다.",
        signal => transport.deleteThread(id, threadId, signal),
        trip => {
          if (trip.snapshot.selectingThreadId === threadId) {
            trip.selection?.request.abort();
            trip.selection = undefined;
          }
          const patch: Partial<Snapshot> = changeHistory(trip, history => ({
            ...history,
            threads: removeThreadById(history.threads, threadId),
            ...(history.activeThreadId === threadId ? { activeThreadId: null, messages: [] } : {}),
          }));
          if (trip.snapshot.activeThreadId === threadId) {
            trip.turn?.abort();
            trip.turn = undefined;
            confirmTarget(trip);
            trip.lastApplied = undefined;
            patch.streamingMessageId = null;
            patch.error = "";
          }
          publish(trip, trip.selection ? patch : { ...patch, ...takeDeferredRestore(trip), selectingThreadId: null });
          if (isActiveTrip(trip)) callbacks.onNotify?.("대화를 삭제했습니다.");
        },
      );
      return result.ok;
    },
    async applyProposal(id: string, messageId: string, proposal: PatchProposal) {
      const apply = callbacks.onApplyProposal;
      if (!apply || proposal.status !== "pending") return;
      await mutate(id, proposal.id, "일정에 반영하지 못했습니다.",
        () => apply(id, messageId, proposal),
        (trip, result) => {
          if (result.applied > 0) trip.lastApplied = { messageId, version: result.trip.version };
          markProposal(trip, messageId, "applied");
          if (!isActiveTrip(trip)) return;
          if (result.applied === 0) {
            callbacks.onNotify?.(result.warnings[0] ?? "적용할 변경이 없습니다.");
            return;
          }
          callbacks.onFlashStops?.(result.touchedStopIds);
          const base = summarizeOpsNotice(proposal.ops, result.touchedStopIds);
          const notice = result.warnings.length ? `${base.replace(/\.$/, "")} (${result.warnings[0]})` : base;
          callbacks.onNotify?.(notice, { canUndo: true, undoVersion: result.trip.version });
        },
      );
    },
    async dismissProposal(id: string, messageId: string) {
      await mutate(id, null, "제안 상태를 변경하지 못했습니다.",
        signal => transport.dismissProposal(id, messageId, signal),
        trip => {
          markProposal(trip, messageId, "dismissed");
          if (isActiveTrip(trip)) callbacks.onNotify?.("제안을 건너뛰었습니다.");
        },
      );
    },
    getUndoableProposal(id: string, version: number | undefined) {
      const trip = trips.get(id);
      const applied = trip?.lastApplied;
      if (!trip || !applied || applied.version !== version) return null;
      return trip.snapshot.messages.some(
        message => message.id === applied.messageId && message.proposal?.status === "applied",
      ) ? applied : null;
    },
  };
}
