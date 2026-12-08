import { expect, it, vi } from "vitest";
import { createChatController, type ChatCallbacks } from "@/lib/chat-controller";
import type { ChatTransport } from "@/lib/chat-transport";
import { UnauthorizedError } from "@/lib/editor-access";
import type { AgentEvent, SseEvent } from "@/lib/ai/protocol";

const date = "2026-12-07T03:00:00.000Z";
function thread(id: string, updatedAt = date, tripId = "a") {
  return { id, tripId, title: id, updatedAt, createdAt: date, messageCount: 2 };
}
const proposal = { id: "p", summary: "일정 요약", ops: [], status: "pending" as const };
const message = { id: "m", role: "assistant" as const, content: "saved", createdAt: date, proposal };
const saved = { threads: [thread("latest"), thread("older")], activeThreadId: "latest", messages: [message] };

function stream() {
  let next = Promise.withResolvers<IteratorResult<SseEvent>>();
  return {
    [Symbol.asyncIterator]() { return this; },
    next() { return next.promise; },
    emit(event: string, data: unknown) {
      next.resolve({ done: false, value: { event, data } });
      next = Promise.withResolvers<IteratorResult<SseEvent>>();
    },
    end() { next.resolve({ done: true, value: undefined }); },
    fail(error: Error) { next.reject(error); },
  };
}

function setup(overrides: Partial<ChatTransport> = {}, initiallyOpen = true) {
  const turns: ReturnType<typeof stream>[] = [];
  const sendTurn = vi.fn((_turn: Parameters<ChatTransport["sendTurn"]>[0], _signal: AbortSignal) => {
    const turn = stream();
    turns.push(turn);
    return turn;
  });
  const callbacks = {
    onUnauthorized: vi.fn(),
    onNotify: vi.fn(),
    onFlashStops: vi.fn(),
    onApplyProposal: vi.fn<NonNullable<ChatCallbacks["onApplyProposal"]>>(
      async () => ({ trip: { version: 2 }, applied: 1, warnings: [], touchedStopIds: ["stop"] }),
    ),
  };
  const controller = createChatController({
    loadTrip: async () => saved,
    loadThread: async (_, id) => ({ thread: thread(id), messages: [message] }),
    renameThread: async (_, id, title) => ({ ...thread(id), title }),
    deleteThread: async () => {},
    dismissProposal: async () => {},
    sendTurn,
    ...overrides,
  }, callbacks);
  const access = new AbortController();
  const open = (id = "a", visible = true) => controller.setContext(id, visible, access.signal);
  const state = (id = "a") => controller.getSnapshot(id);
  if (initiallyOpen) open();
  return { controller, open, state, access, callbacks, turns, sendTurn };
}

it("opens a draft once per page, then restores latest on reopen and navigation", async () => {
  const { controller, open, state } = setup();
  open();
  await Promise.resolve();
  expect(state()).toMatchObject({ activeThreadId: null, messages: [], threads: saved.threads, canSend: true });
  expect(state()).toBe(state());
  open("a", false);
  open();
  expect(controller.sendMessage("a", "blocked")).toBe(false);
  await Promise.resolve();
  expect(state()).toMatchObject(saved);
  open("b");
  expect(state("b").canSend).toBe(false);
  const fresh = setup();
  await Promise.resolve();
  expect(fresh.state().activeThreadId).toBeNull();
});

it("counts only effective panel opens and restores the latest history for the current trip", async () => {
  const b = { threads: [thread("b-recent", date, "b")], activeThreadId: "b-recent", messages: [message] };
  const loadTrip = vi.fn(async (id: string) => id === "b" ? b : saved);
  const { controller, access, state } = setup({ loadTrip }, false);
  controller.setContext("a", true, null);
  controller.setContext("a", false, access.signal);
  expect(loadTrip).not.toHaveBeenCalled();
  controller.setContext("a", true, access.signal);
  await Promise.resolve();
  expect(state()).toMatchObject({ activeThreadId: null, messages: [], threads: saved.threads });
  controller.setContext("a", false, access.signal);
  controller.setContext("b", true, access.signal);
  await Promise.resolve();
  expect(state("b")).toMatchObject(b);
});

it("keeps a live turn when closing and reopening its panel", async () => {
  const { controller, state, turns, open } = setup();
  await controller.selectThread("a", "older");
  controller.sendMessage("a", "question");
  const inFlight = state();
  open("a", false);
  expect(state()).toBe(inFlight);
  await turns[0].emit("delta", { text: "still running" });
  open();
  await Promise.resolve();
  expect(state()).toMatchObject({ activeThreadId: "older", streamingMessageId: inFlight.streamingMessageId, streaming: true });
  expect(state().messages.at(-1)?.content).toBe("still running");
  await turns[0].emit("done", { messageId: "finished", thread: thread("older") });
  await turns[0].end();
  expect(state()).toMatchObject({ activeThreadId: "older", streaming: false, canSend: true });
});

it("claims one turn before GET, hands off IDs and merges late history without replacing the turn", async () => {
  const read = Promise.withResolvers<typeof saved>();
  const { controller, state, turns, sendTurn } = setup({ loadTrip: () => read.promise });
  expect(controller.sendMessage("a", " hello ")).toBe(true);
  expect(controller.sendMessage("a", "duplicate")).toBe(false);
  expect(sendTurn).toHaveBeenCalledTimes(1);
  expect(state().messages).toHaveLength(2);
  expect(controller.startNewThread("a")).toBe(false);
  expect(await controller.selectThread("a", "older")).toBe(false);
  await turns[0].emit("proposal", { messageId: "server", proposal, warnings: ["warning"] });
  expect(state().streamingMessageId).toBe("server");
  await turns[0].emit("done", { messageId: "server", thread: thread("new", "2026-12-07T03:00:01+00:00") });
  await turns[0].end();
  read.resolve(saved);
  await read.promise;
  expect(state().threads.map(t => t.id)).toEqual(["new", "older", "latest"]);
  expect(state().messages[1]).toMatchObject({ id: "server", content: proposal.summary, warnings: ["warning"] });
  expect(controller.sendMessage("a", "again")).toBe(true);
  expect(sendTurn.mock.calls[1][0]).toEqual({ tripId: "a", threadId: "new", message: "again" });
});

it("stops immediately, preserves partial text and ignores a stopped turn's late completion", async () => {
  const { controller, state, turns, sendTurn } = setup();
  controller.sendMessage("a", "one");
  await turns[0].emit("step", { id: "analysis", tool: "analyze", label: "analysis", status: "done" });
  await turns[0].emit("step", { id: "search", tool: "google_search", label: "search", status: "running" });
  await turns[0].emit("delta", { text: "partial" });
  controller.stopStreaming("a");
  expect(sendTurn.mock.calls[0][1].aborted).toBe(true);
  expect(state().messages[1]).toMatchObject({
    content: "partial",
    steps: [{ id: "analysis", status: "done" }, { id: "search", status: "skipped" }],
  });
  expect(controller.sendMessage("a", "two")).toBe(true);
  const current = state();
  await turns[0].emit("done", { thread: thread("stale") });
  expect(state()).toBe(current);
  controller.stopStreaming("a");
  expect(state().messages.map(m => m.content)).toEqual(["one", "partial", "two"]);
});

it("keeps independent background turns through navigation and expires current access once", async () => {
  const { controller, open, state, turns, callbacks, access } = setup();
  await controller.selectThread("a", "older");
  controller.sendMessage("a", "one");
  open("b");
  await Promise.resolve();
  expect(controller.sendMessage("b", "two")).toBe(true);
  await turns[0].emit("delta", { text: "background" });
  open();
  await Promise.resolve();
  expect(state()).toMatchObject({ streaming: true, activeThreadId: "older" });
  expect(state().messages.at(-1)?.content).toBe("background");
  const expired = new UnauthorizedError();
  await turns[1].fail(expired);
  await turns[0].fail(expired);
  expect(callbacks.onUnauthorized).toHaveBeenCalledExactlyOnceWith(access.signal);
  expect(state().messages).toEqual([]);
  expect(callbacks.onNotify).not.toHaveBeenCalled();
});

it("ignores 401 from stopped sends, abandoned views and replaced access", async () => {
  const read = Promise.withResolvers<typeof saved>();
  const { controller, open, turns, callbacks, access, state } = setup({ loadTrip: () => read.promise });
  controller.sendMessage("a", "one");
  controller.stopStreaming("a");
  controller.sendMessage("a", "two");
  await turns[0].fail(new UnauthorizedError());
  open("a", false);
  read.reject(new UnauthorizedError());
  await Promise.resolve();
  access.abort();
  expect(state().messages).toEqual([]);
  controller.setContext("a", false, new AbortController().signal);
  controller.startNewThread("a");
  await turns[1].fail(new UnauthorizedError());
  expect(callbacks.onUnauthorized).not.toHaveBeenCalled();
});

it("reports list failure on a sendable draft, blocks failed restoration until retry or explicit draft", async () => {
  const loadTrip = vi.fn().mockRejectedValue(new Error("offline"));
  const { controller, open, state } = setup({ loadTrip });
  await Promise.resolve();
  expect(state()).toMatchObject({ historyError: "offline", canRetryHistory: true, canSend: true });
  open("a", false);
  open();
  await Promise.resolve();
  expect(state().canSend).toBe(false);
  loadTrip.mockResolvedValue(saved);
  await controller.retryHistory("a");
  expect(state()).toMatchObject({ activeThreadId: "latest", canSend: true, historyError: "" });
  open("a", false);
  open();
  controller.startNewThread("a");
  await Promise.resolve();
  expect(state()).toMatchObject({ activeThreadId: null, canSend: true });
});

it("only accepts the last selection and keeps the previous conversation after a failed selection", async () => {
  const first = Promise.withResolvers<never>();
  const { controller, state, callbacks } = setup({
    async loadThread(_, id) {
      if (id === "slow") return first.promise;
      if (id === "bad") throw new Error("missing");
      return { thread: thread(id), messages: [message] };
    },
  });
  const stale = controller.selectThread("a", "slow");
  expect(state().canSend).toBe(false);
  expect(await controller.selectThread("a", "older")).toBe(true);
  first.reject(new UnauthorizedError());
  expect(await stale).toBe(false);
  expect(callbacks.onUnauthorized).not.toHaveBeenCalled();
  expect(await controller.selectThread("a", "bad")).toBe(false);
  expect(state()).toMatchObject({ activeThreadId: "older", canSend: true, error: "missing" });
});

it("keeps the current thread intact when selected while another selection is pending", async () => {
  const delayed = Promise.withResolvers<{ thread: ReturnType<typeof thread>; messages: typeof saved.messages }>();
  const loadThread = vi.fn(async (_id: string, threadId: string) => {
    if (threadId === "other") return delayed.promise;
    return { thread: thread(threadId), messages: [message] };
  });
  const { controller, state, turns } = setup({ loadThread });
  await controller.selectThread("a", "older");
  controller.sendMessage("a", "question");
  await turns[0].emit("delta", { text: "partial" });
  controller.stopStreaming("a");
  const pending = controller.selectThread("a", "other");
  expect(await controller.selectThread("a", "older")).toBe(true);
  delayed.resolve({ thread: thread("other"), messages: [message] });
  expect(await pending).toBe(false);
  expect(state().messages.at(-1)?.content).toBe("partial");
  expect(loadThread).toHaveBeenCalledTimes(2);
  expect(state()).toMatchObject({ activeThreadId: "older", selectingThreadId: null, canSend: true });
});

it("keeps the previously selected thread when a failed selection overlaps panel restoration", async () => {
  const restore = Promise.withResolvers<typeof saved>();
  const select = Promise.withResolvers<never>();
  const previous = { ...message, id: "previous-message", content: "previously confirmed" };
  const { controller, open, state } = setup({
    loadTrip: vi.fn().mockResolvedValueOnce(saved).mockReturnValue(restore.promise),
    loadThread: async (_, id) => id === "older"
      ? { thread: thread(id), messages: [previous] }
      : select.promise,
  });
  await controller.selectThread("a", "older");
  open("a", false);
  open();
  const selected = controller.selectThread("a", "missing");
  restore.resolve(saved);
  await restore.promise;
  expect(state()).toMatchObject({ activeThreadId: "older", messages: [previous], canSend: false });
  select.reject(new Error("missing"));
  expect(await selected).toBe(false);
  expect(state()).toMatchObject({ activeThreadId: "older", messages: [previous], canSend: true, error: "missing" });
});

it("holds restoration while selecting for a trip without a confirmed target", async () => {
  const restore = Promise.withResolvers<typeof saved>();
  const select = Promise.withResolvers<never>();
  const { controller, open, state } = setup({
    loadTrip: id => id === "a" ? Promise.resolve(saved) : restore.promise,
    loadThread: () => select.promise,
  });
  open("b");
  const picked = controller.selectThread("b", "missing");
  const recent = { ...saved, threads: [thread("b-latest", date, "b")], activeThreadId: "b-latest" };
  restore.resolve(recent);
  await restore.promise;
  expect(state("b")).toMatchObject({ activeThreadId: null, messages: [], threads: recent.threads, canSend: false });
  expect(controller.sendMessage("b", "too early")).toBe(false);
  select.reject(new Error("missing"));
  expect(await picked).toBe(false);
  expect(state("b")).toMatchObject({ ...recent, canSend: true, error: "missing" });
});

it("restores the latest thread when deleting a pending selection on a trip without a confirmed target", async () => {
  const restore = Promise.withResolvers<typeof saved>();
  const select = Promise.withResolvers<Awaited<ReturnType<ChatTransport["loadThread"]>>>();
  const { controller, open, state } = setup({
    loadTrip: id => id === "a" ? Promise.resolve(saved) : restore.promise,
    loadThread: () => select.promise,
  });
  open("b");
  const picked = controller.selectThread("b", "b-old");
  const recent = thread("b-latest", date, "b");
  const older = thread("b-old", date, "b");
  restore.resolve({ threads: [recent, older], activeThreadId: recent.id, messages: [message] });
  await restore.promise;
  expect(await controller.deleteThread("b", older.id)).toBe(true);
  select.resolve({ thread: older, messages: [] });
  expect(await picked).toBe(false);
  expect(state("b")).toMatchObject({ activeThreadId: recent.id, threads: [recent], messages: [message], canSend: true });
});

it("preserves rename position and deletion across an older list read", async () => {
  const read = Promise.withResolvers<typeof saved>();
  const loadTrip = vi.fn().mockResolvedValueOnce(saved).mockReturnValue(read.promise);
  const { controller, state, open } = setup({ loadTrip });
  await Promise.resolve();
  await controller.selectThread("a", "latest");
  open("a", false);
  open();
  await controller.renameThread("a", "older", "renamed");
  expect(state().threads.map(t => t.title)).toEqual(["latest", "renamed"]);
  await controller.deleteThread("a", "latest");
  read.resolve(saved);
  await read.promise;
  expect(state().threads.map(t => t.title)).toEqual(["renamed"]);
  expect(state()).toMatchObject({ activeThreadId: null, messages: [], canSend: true });
});

it("keeps the confirmed title without reverting newer thread activity in the history response", async () => {
  const read = Promise.withResolvers<typeof saved>();
  const { controller, state, open } = setup({ loadTrip: vi.fn().mockResolvedValueOnce(saved).mockReturnValue(read.promise) });
  await Promise.resolve();
  open("a", false);
  open();
  await controller.renameThread("a", "older", "renamed");
  const recent = { ...thread("older", "2026-12-08T03:00:00Z"), messageCount: 4 };
  read.resolve({ threads: [recent, thread("latest")], activeThreadId: "older", messages: [message] });
  await read.promise;
  expect(state().threads).toEqual([{ ...recent, title: "renamed" }, thread("latest")]);
});

it("keeps a confirmed rename when the selected thread loads with its earlier title", async () => {
  const read = Promise.withResolvers<{ thread: ReturnType<typeof thread>; messages: typeof saved.messages }>();
  const { controller, state } = setup({ loadThread: () => read.promise });
  await Promise.resolve();
  const selected = controller.selectThread("a", "older");
  await controller.renameThread("a", "older", "renamed");
  read.resolve({ thread: thread("older"), messages: [message] });
  expect(await selected).toBe(true);
  expect(state().activeThread).toMatchObject({ id: "older", title: "renamed" });
  expect(state().messages).toEqual([message]);
});

it("keeps newer list activity when an earlier selection has already loaded", async () => {
  const read = Promise.withResolvers<typeof saved>();
  const loadTrip = vi.fn().mockResolvedValueOnce(saved).mockReturnValue(read.promise);
  const { controller, open, state } = setup({ loadTrip });
  await Promise.resolve();
  open("a", false);
  open();
  expect(await controller.selectThread("a", "older")).toBe(true);
  const recent = { ...thread("older", "2026-12-08T03:00:00Z"), messageCount: 4 };
  read.resolve({ threads: [recent, thread("latest")], activeThreadId: "older", messages: [] });
  await read.promise;
  expect(state().activeThread).toEqual(recent);
  expect(state().messages).toEqual([message]);
});

it("keeps list metadata when a stale selected thread finishes loading later", async () => {
  const list = Promise.withResolvers<typeof saved>();
  const select = Promise.withResolvers<Awaited<ReturnType<ChatTransport["loadThread"]>>>();
  const { controller, state } = setup({ loadTrip: () => list.promise, loadThread: () => select.promise });
  const selected = controller.selectThread("a", "older");
  const recent = { ...thread("older", "2026-12-08T03:00:00Z"), title: "renamed", messageCount: 4 };
  list.resolve({ threads: [recent, thread("latest")], activeThreadId: "older", messages: [] });
  await list.promise;
  select.resolve({ thread: thread("older"), messages: [message] });
  expect(await selected).toBe(true);
  expect(state().activeThread).toEqual(recent);
  expect(state().messages).toEqual([message]);
});

it("returns rename failures to the inline editor without publishing a panel error or toast", async () => {
  const { controller, state, callbacks } = setup({
    renameThread: async () => { throw new Error("이름을 저장할 수 없습니다."); },
  });

  expect(await controller.renameThread("a", "older", "changed"))
    .toEqual({ ok: false, error: "이름을 저장할 수 없습니다." });
  expect(state().error).toBe("");
  expect(callbacks.onNotify).not.toHaveBeenCalled();
});

it("offers proposal Undo only at the version returned by the successful apply", async () => {
  const { controller } = setup();
  await controller.selectThread("a", "older");
  await controller.applyProposal("a", "m", proposal);

  expect(controller.getUndoableProposal("a", 2)).toEqual({ messageId: "m", version: 2 });
  expect(controller.getUndoableProposal("a", 3)).toBeNull();
});

it("applies and dismisses proposals, tracking Undo only for the applied message", async () => {
  const { controller, state, callbacks } = setup();
  await controller.selectThread("a", "older");
  await controller.applyProposal("a", "m", proposal);
  expect(callbacks.onApplyProposal).toHaveBeenCalledWith("a", "m", proposal);
  expect(callbacks.onFlashStops).toHaveBeenCalledWith(["stop"]);
  expect(state().messages[0].proposal?.status).toBe("applied");
  expect(controller.getUndoableProposal("a", 2)?.messageId).toBe("m");
  await controller.selectThread("a", "latest");
  await controller.dismissProposal("a", "m");
  expect(state().messages[0].proposal?.status).toBe("dismissed");
  expect(controller.getUndoableProposal("a", 2)).toBeNull();
});

it("flashes Stops and shows an Undo toast when a proposal applies after collapsing chat", async () => {
  const { controller, open, state, callbacks } = setup();
  const result = Promise.withResolvers<Awaited<ReturnType<typeof callbacks.onApplyProposal>>>();
  callbacks.onApplyProposal.mockReturnValueOnce(result.promise);
  await controller.selectThread("a", "older");
  const applying = controller.applyProposal("a", "m", proposal);
  open("a", false);
  result.resolve({ trip: { version: 2 }, applied: 1, warnings: ["일부 장소를 확인하지 못했습니다."], touchedStopIds: ["stop"] });
  await applying;

  expect(callbacks.onFlashStops).toHaveBeenCalledWith(["stop"]);
  expect(callbacks.onNotify).toHaveBeenCalledWith("AI 제안을 일정에 반영했습니다 (일부 장소를 확인하지 못했습니다.)", {
    canUndo: true,
    undoVersion: 2,
  });
  expect(controller.getUndoableProposal("a", 2)?.messageId).toBe("m");
});

it("shows proposal failure after collapsing chat on the same trip", async () => {
  const { controller, open, state, callbacks } = setup();
  const result = Promise.withResolvers<Awaited<ReturnType<typeof callbacks.onApplyProposal>>>();
  callbacks.onApplyProposal.mockReturnValueOnce(result.promise);
  await controller.selectThread("a", "older");
  const applying = controller.applyProposal("a", "m", proposal);
  open("a", false);
  result.reject(new Error("일정 버전이 변경되었습니다."));
  await applying;

  expect(callbacks.onNotify).toHaveBeenCalledWith("일정 버전이 변경되었습니다.");
  expect(state().messages[0].proposal?.status).toBe("pending");
});

it.each(["trip changes", "editor access changes"])("suppresses late proposal feedback when %s", async (change) => {
  const { controller, open, state, callbacks, access } = setup();
  const result = Promise.withResolvers<Awaited<ReturnType<typeof callbacks.onApplyProposal>>>();
  callbacks.onApplyProposal.mockReturnValueOnce(result.promise);
  await controller.selectThread("a", "older");
  const applying = controller.applyProposal("a", "m", proposal);
  open("a", false);
  if (change === "trip changes") {
    open("b", false);
  } else {
    access.abort();
    controller.setContext("a", true, new AbortController().signal);
  }
  result.resolve({ trip: { version: 2 }, applied: 1, warnings: [], touchedStopIds: ["stop"] });
  await applying;

  expect(callbacks.onFlashStops).not.toHaveBeenCalled();
  expect(callbacks.onNotify).not.toHaveBeenCalled();
  expect(state().messages[0]?.proposal?.status).toBe(change === "trip changes" ? "applied" : "pending");
});

it("publishes intermediate research, replaces steps by ID and merges final warnings", async () => {
  const { controller, turns, state } = setup();
  const listener = vi.fn();
  const unsubscribe = controller.subscribe(listener);
  controller.sendMessage("a", "research");
  expect(listener).toHaveBeenCalled();
  unsubscribe();
  listener.mockClear();
  const step = { id: "search", tool: "google_search", label: "search", status: "running" };
  const sources = [{ provider: "google", title: "source", url: "https://example.org" }];
  const places = [{ name: "park" }];
  await turns[0].emit("step", step);
  await turns[0].emit("step", { ...step, label: "updated" });
  await turns[0].emit("sources", { sources });
  await turns[0].emit("places", { places });
  await turns[0].emit("warnings", { warnings: ["timeout"] });
  expect(state().messages[1]).toMatchObject({ steps: [{ ...step, label: "updated" }], sources, places });
  const steps = [{ ...step, status: "done" }];
  await turns[0].emit("done", { messageId: "final", content: "answer", steps, warnings: ["timeout", "extra"] });
  await turns[0].end();
  expect(state().messages[1]).toMatchObject({ id: "final", content: "answer", steps, warnings: ["timeout", "extra"] });
  expect(listener).not.toHaveBeenCalled();
});

const clarification = { question: "Which day?", options: ["Day 1", "Day 2"], allowFreeText: true };
it.each<[AgentEvent["event"], Record<string, unknown>, string]>([
  ["clarification", { clarification }, "Which day?"],
  ["proposal", { proposal }, "일정 요약"],
  ["warnings", { warnings: ["timeout"] }, "조사를 마쳤습니다. 아래 내용을 확인해 주세요."],
  ["done", { content: "server answer" }, "server answer"],
])("resolves whitespace using %s content", async (event, data, expected) => {
  const { controller, turns, state } = setup();
  controller.sendMessage("a", "question");
  await turns[0].emit("delta", { text: "  \n" });
  await turns[0].emit(event, { messageId: "server", ...data });
  if (event === "clarification" || event === "proposal") {
    expect(state().streamingMessageId).toBe("server");
    expect(state().messages[1]).toMatchObject(data);
  }
  if (event !== "done") await turns[0].emit("done", { messageId: "server" });
  await turns[0].end();
  expect(state().messages[1]).toMatchObject({ id: "server", content: expected });
});

it("ignores missing or invalid thread metadata on completion", async () => {
  const { controller, turns, state } = setup();
  await Promise.resolve();
  controller.sendMessage("a", "one");
  await turns[0].emit("delta", { text: "answer", thread: thread("unexpected") });
  expect(state().activeThreadId).toBeNull();
  await turns[0].emit("done", { messageId: "server", thread: { ...thread("invalid"), messageCount: "2" } });
  await turns[0].end();
  expect(state()).toMatchObject({ activeThreadId: null, threads: saved.threads, canSend: true });
  controller.sendMessage("a", "two");
  await turns[1].emit("done", { messageId: "next", content: "answer" });
  await turns[1].end();
  expect(state()).toMatchObject({ activeThreadId: null, threads: saved.threads, canSend: true });
});

it("ignores malformed handoffs and cleans empty, failed and truncated turns", async () => {
  const { controller, turns, state } = setup();
  controller.sendMessage("a", "one");
  const local = state().streamingMessageId;
  for (const event of ["clarification", "proposal"]) {
    for (const invalid of [undefined, null, "invalid", []]) {
      await turns[0].emit(event, { messageId: "bad", [event]: invalid });
      expect(state().streamingMessageId).toBe(local);
      expect(state().messages[1]).not.toHaveProperty(event);
    }
  }
  await turns[0].emit("delta", { text: "  " });
  await turns[0].end();
  expect(state().messages).toHaveLength(1);
  controller.sendMessage("a", "two");
  await turns[1].emit("error", { message: "failed" });
  await turns[1].end();
  expect(state()).toMatchObject({ error: "failed", canSend: true });
  controller.sendMessage("a", "three");
  await turns[2].emit("delta", { text: "partial" });
  await turns[2].fail(new Error("offline"));
  expect(state()).toMatchObject({ error: "offline", canSend: true });
  expect(state().messages.at(-1)?.content).toBe("partial");
});

it("orders completed threads by instant across PostgREST fractions and offsets and bumps without duplication", async () => {
  const { controller, turns, state } = setup();
  await Promise.resolve();
  for (const row of [
    thread("whole", "2026-12-07T03:00:01+00:00"),
    thread("fraction", "2026-12-07T03:00:00.12345+00:00"),
    thread("latest", "2026-12-07T12:00:02+09:00"),
  ]) {
    controller.startNewThread("a");
    controller.sendMessage("a", "question");
    const turn = turns.at(-1)!;
    await turn.emit("done", { thread: row, content: "answer" });
    await turn.end();
  }
  expect(state().threads.map(t => t.id)).toEqual(["latest", "whole", "fraction", "older"]);
});

it("keeps a background mutation with its trip and ignores an expired mutation after unlocking", async () => {
  const rename = Promise.withResolvers<ReturnType<typeof thread>>();
  const dismiss = Promise.withResolvers<void>();
  const { controller, open, state, access, callbacks } = setup({
    renameThread: () => rename.promise,
    dismissProposal: () => dismiss.promise,
  });
  await Promise.resolve();
  const pending = controller.renameThread("a", "older", "changed");
  open("b");
  rename.resolve({ ...thread("older"), title: "changed" });
  await pending;
  expect(state().threads[1].title).toBe("changed");
  expect(state("b").threads[1].title).toBe("older");
  open();
  await Promise.resolve();
  const skipped = controller.dismissProposal("a", "m");
  access.abort();
  controller.setContext("a", true, new AbortController().signal);
  dismiss.reject(new UnauthorizedError());
  await skipped;
  expect(state()).toMatchObject(saved);
  expect(callbacks.onUnauthorized).not.toHaveBeenCalled();
});

it("deleting the streaming thread rejects its late events and returns to a sendable draft", async () => {
  const { controller, state, turns, sendTurn } = setup();
  await controller.selectThread("a", "older");
  controller.sendMessage("a", "question");
  expect(await controller.deleteThread("a", "older")).toBe(true);
  expect(sendTurn.mock.calls[0][1].aborted).toBe(true);
  await turns[0].emit("done", { thread: thread("older") });
  expect(state()).toMatchObject({ messages: [], activeThreadId: null, canSend: true });
});
