"use client";

import { useCallback, useLayoutEffect, useState, useSyncExternalStore } from "react";
import { createChatController, type ChatCallbacks } from "@/lib/chat-controller";
import { createHttpChatTransport } from "@/lib/chat-transport";
import type { PatchProposal } from "@/lib/types";

interface AgentChatOptions extends ChatCallbacks {
  tripId: string;
  tripVersion?: number;
  open: boolean;
  editorAccess: AbortSignal | null;
}

export function useAgentChat({
  tripId,
  tripVersion,
  open,
  editorAccess,
  onUnauthorized,
  onApplyProposal,
  onFlashStops,
  onNotify,
}: AgentChatOptions) {
  const [{ controller, callbacks }] = useState(() => {
    const callbacks: ChatCallbacks = {};
    return { controller: createChatController(createHttpChatTransport(), callbacks), callbacks };
  });

  useLayoutEffect(() => {
    Object.assign(callbacks, { onUnauthorized, onApplyProposal, onFlashStops, onNotify });
  }, [callbacks, onUnauthorized, onApplyProposal, onFlashStops, onNotify]);

  useLayoutEffect(() => {
    controller.setContext(tripId, open, editorAccess);
  }, [controller, tripId, open, editorAccess]);

  useLayoutEffect(() => () => controller.setContext("", false, null), [controller]);

  const getSnapshot = useCallback(() => controller.getSnapshot(tripId), [controller, tripId]);
  const snapshot = useSyncExternalStore(controller.subscribe, getSnapshot, getSnapshot);

  return {
    ...snapshot,
    sendMessage: (text: string) => controller.sendMessage(tripId, text),
    stopStreaming: () => controller.stopStreaming(tripId),
    startNewThread: () => controller.startNewThread(tripId),
    selectThread: (threadId: string) => controller.selectThread(tripId, threadId),
    retryHistory: () => controller.retryHistory(tripId),
    renameThread: (threadId: string, title: string) => controller.renameThread(tripId, threadId, title),
    deleteThread: (threadId: string) => controller.deleteThread(tripId, threadId),
    applyProposal: (messageId: string, proposal: PatchProposal) =>
      controller.applyProposal(tripId, messageId, proposal),
    dismissProposal: (messageId: string) => controller.dismissProposal(tripId, messageId),
    undoableMessageId: controller.getUndoableProposal(tripId, tripVersion)?.messageId ?? null,
  };
}
