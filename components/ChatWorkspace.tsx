"use client";

import { useEffect, useLayoutEffect, useState } from "react";
import { ChatPanel, type ChatPanelLayout } from "@/components/ChatPanel";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import type { ChatCallbacks } from "@/lib/chat-controller";
import { isPastTrip } from "@/lib/format";
import type { ChatThread, Trip } from "@/lib/types";
import { useAgentChat } from "@/lib/useAgentChat";

type ChatWorkspaceProps = {
  trip: Trip;
  open: boolean;
  layout: ChatPanelLayout;
  controls: {
    editorAccess: AbortSignal | null;
    open: () => void;
    close: () => void;
    onUnauthorized: ChatCallbacks["onUnauthorized"];
  };
  itinerary: {
    busy: boolean;
    canUndo: boolean;
    applyProposal: NonNullable<ChatCallbacks["onApplyProposal"]>;
    undo: (expectedVersion: number) => Promise<void>;
    onUndoBlockedChange: (blocked: boolean) => void;
  };
  feedback: {
    notify: ChatCallbacks["onNotify"];
    flashStops: ChatCallbacks["onFlashStops"];
  };
};

export function ChatWorkspace({ trip, open, layout, controls, itinerary, feedback }: ChatWorkspaceProps) {
  const { editorAccess } = controls;
  const [deleteTarget, setDeleteTarget] = useState<{
    thread: ChatThread;
    access: AbortSignal;
    busy: boolean;
  } | null>(null);
  const chat = useAgentChat({
    tripId: trip.id,
    tripVersion: trip.version,
    open,
    editorAccess,
    onUnauthorized: controls.onUnauthorized,
    onApplyProposal: itinerary.applyProposal,
    onNotify: feedback.notify,
    onFlashStops: feedback.flashStops,
  });

  const { onUndoBlockedChange } = itinerary;
  useLayoutEffect(() => {
    onUndoBlockedChange(chat.chatActionPending);
    return () => onUndoBlockedChange(false);
  }, [chat.chatActionPending, onUndoBlockedChange]);

  useEffect(() => {
    setDeleteTarget(null);
  }, [trip.id, open, editorAccess]);

  const target = open && deleteTarget?.access === editorAccess &&
    deleteTarget.thread.tripId === trip.id ? deleteTarget : null;
  const readOnly = isPastTrip(trip);

  function requestDelete(thread: ChatThread) {
    if (editorAccess && !editorAccess.aborted) {
      setDeleteTarget({ thread, access: editorAccess, busy: false });
    }
  }

  async function confirmDelete() {
    if (!target || target.busy || target.access.aborted) return;
    const deleting = { ...target, busy: true };
    setDeleteTarget(deleting);
    try {
      await chat.deleteThread(target.thread.id);
    } finally {
      setDeleteTarget(current => current === deleting ? null : current);
    }
  }

  return (
    <>
      <ChatPanel
        open={open}
        trip={trip}
        readOnly={readOnly}
        layout={layout}
        onOpen={controls.open}
        onClose={controls.close}
        chat={{
          ...chat,
          proposalActionsDisabled: itinerary.busy || chat.chatActionPending,
          onRequestDeleteThread: requestDelete,
          onUndo: editorAccess && !readOnly && itinerary.canUndo && !itinerary.busy
            ? () => itinerary.undo(trip.version)
            : undefined,
        }}
      />
      <ConfirmDialog
        open={Boolean(target)}
        title="대화 삭제"
        message={target ? `‘${target.thread.title}’ 대화를 삭제할까요? 삭제한 대화는 복구할 수 없습니다.` : ""}
        confirmLabel="삭제"
        busy={target?.busy}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
      />
    </>
  );
}
