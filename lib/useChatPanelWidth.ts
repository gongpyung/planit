"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  CHAT_PANEL_DEFAULT_WIDTH,
  CHAT_PANEL_WIDTH_EVENT,
  CHAT_PANEL_WIDTH_STORAGE_KEY,
  clampChatPanelWidth,
  getChatPanelBounds,
  nextWidthFromKey,
  readStoredChatPanelWidth,
  widthFromDragDelta,
  writeStoredChatPanelWidth,
  type ChatPanelBounds,
} from "./chatPanelWidth";

const SSR_VIEWPORT_WIDTH = 1440;

type DragSession = {
  pointerId: number;
  startX: number;
  startWidth: number;
  latestWidth: number;
  committed: boolean;
  target: HTMLElement | null;
};

export type ChatPanelResizeHandleProps = {
  onPointerDown: (event: ReactPointerEvent<HTMLElement>) => void;
  onPointerMove: (event: ReactPointerEvent<HTMLElement>) => void;
  onPointerUp: (event: ReactPointerEvent<HTMLElement>) => void;
  onPointerCancel: (event: ReactPointerEvent<HTMLElement>) => void;
  onLostPointerCapture: (event: ReactPointerEvent<HTMLElement>) => void;
  onDoubleClick: () => void;
  onKeyDown: (event: ReactKeyboardEvent<HTMLElement>) => void;
};

export type UseChatPanelWidthResult = {
  width: number;
  bounds: ChatPanelBounds;
  isResizing: boolean;
  commitWidth: (nextWidth: number) => void;
  resetWidth: () => void;
  resizeHandleProps: ChatPanelResizeHandleProps;
};

function subscribe(onChange: () => void): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === CHAT_PANEL_WIDTH_STORAGE_KEY) onChange();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(CHAT_PANEL_WIDTH_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(CHAT_PANEL_WIDTH_EVENT, onChange);
  };
}

function safeStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function getSnapshot(): number {
  return readStoredChatPanelWidth(safeStorage());
}

function getServerSnapshot(): number {
  return CHAT_PANEL_DEFAULT_WIDTH;
}

export function useChatPanelWidth(): UseChatPanelWidthResult {
  const preferredWidth = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const [viewportWidth, setViewportWidth] = useState(SSR_VIEWPORT_WIDTH);
  const [dragWidth, setDragWidth] = useState<number | null>(null);
  const dragSessionRef = useRef<DragSession | null>(null);

  useEffect(() => {
    const syncViewport = () => setViewportWidth(window.innerWidth);
    syncViewport();
    window.addEventListener("resize", syncViewport);
    return () => window.removeEventListener("resize", syncViewport);
  }, []);

  const bounds = getChatPanelBounds(viewportWidth);
  const width = dragWidth ?? clampChatPanelWidth(preferredWidth, viewportWidth);
  const isResizing = dragWidth !== null;

  const commitWidth = useCallback(
    (nextWidth: number) => {
      const clamped = clampChatPanelWidth(nextWidth, viewportWidth);
      writeStoredChatPanelWidth(safeStorage(), clamped);
      window.dispatchEvent(new Event(CHAT_PANEL_WIDTH_EVENT));
    },
    [viewportWidth],
  );

  const resetWidth = useCallback(() => {
    writeStoredChatPanelWidth(safeStorage(), CHAT_PANEL_DEFAULT_WIDTH);
    window.dispatchEvent(new Event(CHAT_PANEL_WIDTH_EVENT));
  }, []);

  const endDrag = useCallback(
    (pointerId: number, commit: boolean) => {
      const session = dragSessionRef.current;
      if (!session || session.pointerId !== pointerId || session.committed) return;
      session.committed = true;
      dragSessionRef.current = null;
      setDragWidth(null);
      try {
        if (session.target?.hasPointerCapture?.(pointerId)) {
          session.target.releasePointerCapture(pointerId);
        }
      } catch {
        // Ignore if capture was already released.
      }
      if (commit) {
        commitWidth(session.latestWidth);
      }
    },
    [commitWidth],
  );

  useEffect(() => {
    if (!isResizing) return;
    document.body.dataset.chatResizing = "true";

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      const session = dragSessionRef.current;
      if (!session) return;
      event.preventDefault();
      event.stopPropagation();
      endDrag(session.pointerId, false);
    };

    window.addEventListener("keydown", handleEscape, true);
    return () => {
      window.removeEventListener("keydown", handleEscape, true);
      delete document.body.dataset.chatResizing;
    };
  }, [isResizing, endDrag]);

  const onPointerDown = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      if (!bounds.resizable) return;
      if (event.pointerType === "mouse" && event.button !== 0) return;

      event.preventDefault();
      const startWidth = clampChatPanelWidth(preferredWidth, viewportWidth);
      dragSessionRef.current = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startWidth,
        latestWidth: startWidth,
        committed: false,
        target: event.currentTarget,
      };
      try {
        event.currentTarget.setPointerCapture?.(event.pointerId);
      } catch {
        // Pointer capture may fail in synthetic test environments; continue safely.
      }
      setDragWidth(startWidth);
    },
    [bounds.resizable, preferredWidth, viewportWidth],
  );

  const onPointerMove = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      const session = dragSessionRef.current;
      if (!session || session.pointerId !== event.pointerId || session.committed) return;
      const next = widthFromDragDelta(
        session.startWidth,
        session.startX,
        event.clientX,
        viewportWidth,
      );
      session.latestWidth = next;
      setDragWidth(next);
    },
    [viewportWidth],
  );

  const onPointerUp = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      endDrag(event.pointerId, true);
    },
    [endDrag],
  );

  const onPointerCancel = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      endDrag(event.pointerId, false);
    },
    [endDrag],
  );

  const onLostPointerCapture = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      endDrag(event.pointerId, true);
    },
    [endDrag],
  );

  const onDoubleClick = useCallback(() => {
    if (!bounds.resizable) return;
    resetWidth();
  }, [bounds.resizable, resetWidth]);

  const onKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLElement>) => {
      const next = nextWidthFromKey(event.key, event.shiftKey, width, viewportWidth);
      if (next === null) return;
      event.preventDefault();
      commitWidth(next);
    },
    [width, viewportWidth, commitWidth],
  );

  return {
    width,
    bounds,
    isResizing,
    commitWidth,
    resetWidth,
    resizeHandleProps: {
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel,
      onLostPointerCapture,
      onDoubleClick,
      onKeyDown,
    },
  };
}
