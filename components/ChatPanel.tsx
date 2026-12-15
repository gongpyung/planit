"use client";

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import {
  CHAT_PANEL_DEFAULT_WIDTH,
  CHAT_PANEL_MAX_WIDTH_CAP,
  CHAT_PANEL_MIN_WIDTH,
} from "@/lib/chatPanelWidth";
import type { RenameThreadResult } from "@/lib/chat-controller";
import { tripDisplayTitle } from "@/lib/format";
import type { ChatPanelResizeHandleProps } from "@/lib/useChatPanelWidth";
import type { ChatMessage, ChatThread, PatchProposal, Trip } from "@/lib/types";
import { ActivityFeed } from "./ActivityFeed";
import { ChatHistoryView } from "./ChatHistoryView";
import { ClarificationCard } from "./ClarificationCard";
import { Icon, type IconName } from "./Icon";
import { MarkdownContent } from "./MarkdownContent";
import { ChatSkeleton } from "./PageSkeleton";
import { PlaceCardView } from "./PlaceCardView";
import { ProposalCard } from "./ProposalCard";

export type ChatPanelLayout = {
  width?: number;
  minWidth?: number;
  maxWidth?: number;
  resizable?: boolean;
  isResizing?: boolean;
  resizeHandleProps?: ChatPanelResizeHandleProps;
};

export type ChatPanelChat = {
  threads: ChatThread[];
  activeThread: ChatThread | null;
  messages: ChatMessage[];
  loading?: boolean;
  historyLoading?: boolean;
  historyError?: string;
  canRetryHistory: boolean;
  selectingThreadId?: string | null;
  canSend: boolean;
  streaming?: boolean;
  streamingMessageId?: string | null;
  applyingProposalId?: string | null;
  proposalActionsDisabled?: boolean;
  undoableMessageId?: string | null;
  error?: string;
  sendMessage: (text: string) => boolean;
  stopStreaming?: () => void;
  startNewThread: () => void;
  selectThread: (threadId: string) => Promise<boolean>;
  retryHistory: () => void;
  renameThread: (threadId: string, title: string) => Promise<RenameThreadResult>;
  onRequestDeleteThread: (thread: ChatThread) => void;
  applyProposal: (messageId: string, proposal: PatchProposal) => Promise<void> | void;
  dismissProposal: (messageId: string) => Promise<void> | void;
  onUndo?: () => Promise<void> | void;
};

export type ChatPanelProps = {
  open: boolean;
  trip: Trip | null;
  readOnly?: boolean;
  layout?: ChatPanelLayout;
  chat: ChatPanelChat;
  onOpen: () => void;
  onClose: () => void;
};

const SUGGESTIONS: Array<{ label: string; prompt: string; icon: IconName }> = [
  { label: "숙소 근처 맛집", prompt: "숙소 주변 현지인 맛집 찾아줘", icon: "utensils" },
  { label: "오늘 동선 다듬기", prompt: "오늘 동선 효율적으로 다듬어줘", icon: "route" },
  { label: "비 오는 날 대안", prompt: "비 오는 날 실내 대안 일정 추천해줘", icon: "cloudRain" },
  { label: "영업시간 점검", prompt: "영업시간 확인해서 겹치는 일정 점검해줘", icon: "clock" },
];

const READ_ONLY_SUGGESTIONS: Array<{ label: string; prompt: string; icon: IconName }> = [
  { label: "일정 요약해줘", prompt: "이번 여행 전체 일정과 동선을 간단히 요약해줘", icon: "route" },
  { label: "다녀온 맛집 정보", prompt: "일정에 있는 식당과 카페 특징을 정리해줘", icon: "utensils" },
  { label: "숙소 주변 정보", prompt: "숙소 주변 가볼 만한 곳이나 교통 정보 알려줘", icon: "clock" },
];

export function ChatPanel({
  open,
  trip,
  readOnly = false,
  layout = {},
  chat,
  onOpen,
  onClose,
}: ChatPanelProps) {
  const {
    width = CHAT_PANEL_DEFAULT_WIDTH,
    minWidth = CHAT_PANEL_MIN_WIDTH,
    maxWidth = CHAT_PANEL_MAX_WIDTH_CAP,
    resizable = false,
    isResizing = false,
    resizeHandleProps,
  } = layout;
  const {
    threads,
    activeThread,
    messages,
    loading = false,
    historyLoading = false,
    historyError = "",
    canRetryHistory,
    selectingThreadId = null,
    canSend,
    streaming = false,
    streamingMessageId = null,
    applyingProposalId = null,
    proposalActionsDisabled = false,
    undoableMessageId = null,
    error = "",
    sendMessage,
    stopStreaming,
    startNewThread,
    selectThread,
    retryHistory,
    renameThread,
    onRequestDeleteThread,
    applyProposal,
    dismissProposal,
    onUndo,
  } = chat;
  const [input, setInput] = useState("");
  const [view, setView] = useState<"chat" | "history">("chat");
  const selectionRef = useRef<symbol | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const messagesRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const historyBackRef = useRef<HTMLButtonElement>(null);
  const historyBtnRef = useRef<HTMLButtonElement>(null);
  const wasOpenRef = useRef(open);
  const prevViewRef = useRef(view);
  const shouldAutoScrollRef = useRef(true);
  const prevScrollStateRef = useRef<{
    open: boolean;
    view: "chat" | "history";
    threadId: string | null;
  }>({
    open: false,
    view: "history",
    threadId: activeThread?.id ?? null,
  });

  useLayoutEffect(() => {
    setView("chat");
    return () => {
      selectionRef.current = null;
    };
  }, [open, trip?.id]);

  useEffect(() => {
    const prevView = prevViewRef.current;
    prevViewRef.current = view;
    if (!open || prevView === view) return;

    if (view === "history") {
      if (historyBackRef.current) {
        historyBackRef.current.focus();
      } else {
        panelRef.current?.focus();
      }
      return;
    }

    if (historyBtnRef.current && !historyBtnRef.current.disabled) {
      historyBtnRef.current.focus();
    } else if (
      typeof window !== "undefined" &&
      !window.matchMedia?.("(pointer: coarse)").matches &&
      inputRef.current &&
      !inputRef.current.disabled
    ) {
      inputRef.current.focus();
    } else {
      panelRef.current?.focus();
    }
  }, [view, open]);

  useEffect(() => {
    const wasOpen = wasOpenRef.current;
    wasOpenRef.current = open;
    if (!open || wasOpen) return;

    shouldAutoScrollRef.current = true;
    const isCoarse =
      typeof window !== "undefined" &&
      Boolean(window.matchMedia?.("(pointer: coarse)").matches);
    if (!isCoarse && inputRef.current && !inputRef.current.disabled) {
      inputRef.current.focus();
    } else {
      panelRef.current?.focus();
    }
  }, [open]);

  useEffect(() => {
    if (!open || typeof window === "undefined") return;
    const mql = window.matchMedia?.("(max-width: 1279px)");
    const isDrawer = mql ? mql.matches : window.innerWidth < 1280;
    if (!isDrawer) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleMediaChange = (event: MediaQueryListEvent) => {
      if (!event.matches) {
        document.body.style.overflow = previousOverflow;
      } else {
        document.body.style.overflow = "hidden";
      }
    };

    mql?.addEventListener?.("change", handleMediaChange);
    return () => {
      mql?.removeEventListener?.("change", handleMediaChange);
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  }, [input, open, view]);

  useEffect(() => {
    const prev = prevScrollStateRef.current;
    const currentThreadId = activeThread?.id ?? null;
    const becameOpen = open && !prev.open;
    const enteredChatView = view === "chat" && prev.view !== "chat";
    const threadChanged = currentThreadId !== prev.threadId;

    prevScrollStateRef.current = {
      open,
      view,
      threadId: currentThreadId,
    };

    if (becameOpen || enteredChatView || threadChanged) {
      shouldAutoScrollRef.current = true;
    }

    if (!open || view !== "chat" || !shouldAutoScrollRef.current) return;

    const useInstant = streaming || becameOpen || enteredChatView || threadChanged;
    endRef.current?.scrollIntoView({
      behavior: useInstant ? "auto" : "smooth",
      block: "end",
    });
  }, [open, view, activeThread?.id, messages, streaming]);

  function handleMessagesScroll() {
    const el = messagesRef.current;
    if (!el) return;
    shouldAutoScrollRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 96;
  }

  function handleClose() {
    selectionRef.current = null;
    const active = document.activeElement;
    if (active instanceof HTMLElement && panelRef.current?.contains(active)) {
      active.blur();
    }
    onClose();
  }

  function changeView(next: typeof view) {
    selectionRef.current = null;
    setView(next);
  }

  function handleNewThread() {
    shouldAutoScrollRef.current = true;
    startNewThread();
    changeView("chat");
  }

  async function handleSelectThread(threadId: string) {
    const selection = Symbol();
    selectionRef.current = selection;
    if (await selectThread(threadId) && selectionRef.current === selection) {
      changeView("chat");
    }
  }

  function sendAndFollow(text: string) {
    if (!canSend || !sendMessage(text)) return false;
    shouldAutoScrollRef.current = true;
    return true;
  }

  function submitText() {
    const text = input.trim();
    if (text && sendAndFollow(text)) setInput("");
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    submitText();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submitText();
    }
  }

  const headerTitle = activeThread
    ? activeThread.title
    : trip
      ? tripDisplayTitle(trip)
      : "AI 어시스턴트";

  const historyNotice = historyError ? (
    <div className="form-field">
      <p className="form-error" role="alert">{historyError}</p>
      {canRetryHistory ? (
        <button type="button" className="btn" onClick={retryHistory}>다시 시도</button>
      ) : null}
    </div>
  ) : null;

  return (
    <>
      {open ? (
        <div
          className="chat-backdrop"
          aria-hidden="true"
          onClick={handleClose}
        />
      ) : null}

      <aside
        ref={panelRef}
        tabIndex={-1}
        className={`chat-panel${open ? " is-open" : ""}${isResizing ? " is-resizing" : ""}`}
        style={{ "--chat-panel-width": `${width}px` } as CSSProperties}
        aria-label="AI 여행 어시스턴트"
        aria-hidden={!open}
        inert={!open}
        onKeyDown={(event) => {
          if (event.defaultPrevented) return;
          if (open && event.key === "Escape" && !event.nativeEvent.isComposing) {
            if (!panelRef.current?.contains(event.target as Node)) return;
            if (view === "history") {
              changeView("chat");
            } else {
              handleClose();
            }
          }
        }}
      >
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="AI 채팅 패널 너비 조절"
          aria-valuemin={minWidth}
          aria-valuemax={maxWidth}
          aria-valuenow={width}
          aria-valuetext={`${width}px`}
          tabIndex={open && resizable ? 0 : -1}
          className="chat-panel__resize-handle"
          title="드래그하여 너비 조절 (더블클릭으로 기본값 복원)"
          {...resizeHandleProps}
        />
        <div className="chat-panel__header">
          <div className="chat-panel__brand">
            {view === "history" ? (
              <>
                <button
                  ref={historyBackRef}
                  type="button"
                  className="chat-panel__icon-btn"
                  onClick={() => changeView("chat")}
                  aria-label="대화로 돌아가기"
                  title="대화로 돌아가기"
                >
                  <Icon name="arrowLeft" size={16} />
                </button>
                <h2 className="chat-panel__title">대화 기록</h2>
              </>
            ) : (
              <h2 className="chat-panel__title" title={headerTitle}>
                {headerTitle}
              </h2>
            )}
          </div>
          <div className="chat-panel__header-actions">
            {view === "chat" ? (
              <button
                ref={historyBtnRef}
                type="button"
                className="chat-panel__icon-btn"
                disabled={streaming || proposalActionsDisabled || !trip}
                onClick={() => changeView("history")}
                aria-label="대화 기록"
                title="대화 기록"
              >
                <Icon name="history" size={16} />
              </button>
            ) : null}
            <button
              type="button"
              className="chat-panel__icon-btn"
              disabled={
                streaming ||
                proposalActionsDisabled ||
                !trip ||
                (view === "chat" && canSend && !activeThread && messages.length === 0)
              }
              onClick={handleNewThread}
              aria-label="새 대화"
              title="새 대화"
            >
              <Icon name="edit" size={16} />
            </button>
            <button
              type="button"
              className="chat-panel__icon-btn"
              onClick={handleClose}
              aria-label="패널 접기"
              title="패널 접기"
            >
              <Icon name="close" size={16} />
            </button>
          </div>
        </div>

        {view === "history" ? (
          <ChatHistoryView
            threads={threads}
            activeThreadId={activeThread?.id ?? null}
            loading={historyLoading}
            busy={streaming || proposalActionsDisabled}
            selectingThreadId={selectingThreadId}
            error={error}
            historyNotice={historyNotice}
            onSelectThread={handleSelectThread}
            onRenameThread={renameThread}
            onRequestDeleteThread={onRequestDeleteThread}
            onStartNewThread={handleNewThread}
          />
        ) : (
          <>
            <div
              ref={messagesRef}
              className="chat-panel__messages"
              onScroll={handleMessagesScroll}
            >
          {loading ? (
            <ChatSkeleton />
          ) : messages.length === 0 ? (
            <div className="chat-panel__empty">
              <h3 className="chat-empty__heading">무엇을 도와드릴까요?</h3>
              <p className="chat-empty__desc">
                {readOnly
                  ? "지난 여행은 읽기 전용입니다. 일정이나 장소에 대해 자유롭게 질문해 보세요."
                  : "장소 검증부터 동선 정리까지 일정에 바로 반영해 드려요."}
              </p>
              <div className="chat-panel__suggestions">
                {(readOnly ? READ_ONLY_SUGGESTIONS : SUGGESTIONS).map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    className="chat-suggestion"
                    disabled={!canSend}
                    onClick={() => void sendAndFollow(item.prompt)}
                  >
                    <Icon name={item.icon} size={14} className="chat-suggestion__icon" />
                    <span>{item.label}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((message) => {
              const isStreamingThis = streaming && message.id === streamingMessageId;
              const hasActiveStep = Boolean(
                message.steps?.some((step) => step.status === "running"),
              );
              const showTyping =
                message.role === "assistant" &&
                isStreamingThis &&
                !message.content &&
                !hasActiveStep;

              return (
                <div key={message.id} className={`chat-msg chat-msg--${message.role}`}>
                  {message.role === "assistant" && message.steps?.length ? (
                    <ActivityFeed
                      steps={message.steps}
                      streaming={isStreamingThis}
                      sourceCount={message.sources?.length ?? 0}
                    />
                  ) : null}

                  {showTyping ? (
                    <div className="chat-typing" role="status" aria-live="polite">
                      <span className="chat-typing__dots" aria-hidden="true">
                        <span />
                        <span />
                        <span />
                      </span>
                      <span className="activity-feed__title">
                        답변을 정리하고 있어요.
                      </span>
                    </div>
                  ) : null}

                  {message.content ? (
                    <div className="chat-msg__bubble">
                      {message.role === "assistant" ? (
                        <MarkdownContent content={message.content} streaming={isStreamingThis} />
                      ) : (
                        message.content
                      )}
                    </div>
                  ) : null}

                  {message.role === "assistant" &&
                  (message.places?.length || message.sources?.length) ? (
                    <PlaceCardView
                      places={message.places}
                      sources={message.sources}
                      destination={trip?.destination}
                    />
                  ) : null}

                  {message.role === "assistant" && message.clarification ? (
                    <ClarificationCard
                      clarification={message.clarification}
                      disabled={!canSend}
                      onSelectOption={(answer) => void sendAndFollow(answer)}
                    />
                  ) : null}

                  {message.role === "assistant" && message.proposal ? (
                    <ProposalCard
                      proposal={message.proposal}
                      warnings={message.warnings}
                      trip={trip}
                      applying={applyingProposalId === message.proposal.id}
                      busy={proposalActionsDisabled || Boolean(applyingProposalId)}
                      readOnly={readOnly}
                      onApply={() => void applyProposal(message.id, message.proposal!)}
                      onDismiss={() => void dismissProposal(message.id)}
                      onUndo={message.id === undoableMessageId ? onUndo : undefined}
                    />
                  ) : message.role === "assistant" && message.warnings?.length ? (
                    message.warnings.map((warning, idx) => (
                      <p key={idx} className="form-hint chat-warning">
                        <Icon name="alertTriangle" size={14} />
                        <span>{warning}</span>
                      </p>
                    ))
                  ) : null}
                </div>
              );
            })
          )}

          {historyNotice}

          {error ? (
            <p className="form-error" role="alert">
              {error}
            </p>
          ) : null}

          <div ref={endRef} />
        </div>

        <form className="chat-panel__form" onSubmit={handleSubmit}>
          <div className="chat-composer">
            <textarea
              ref={inputRef}
              className="chat-panel__input"
              rows={1}
              placeholder={
                readOnly ? "지난 여행에 대해 질문하세요" : "일정이나 장소에 대해 물어보세요"
              }
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={handleKeyDown}
              disabled={streaming || !trip}
              aria-label="AI 채팅 메시지 입력"
            />
            {streaming && stopStreaming ? (
              <button
                type="button"
                className="chat-composer__action is-stop"
                onClick={stopStreaming}
                aria-label="생성 중단"
                title="생성 중단"
              >
                <span className="chat-composer__btn-circle is-stop" aria-hidden="true">
                  <Icon name="stop" size={12} />
                </span>
              </button>
            ) : (
              <button
                type="submit"
                className="chat-composer__action"
                disabled={!canSend || !input.trim()}
                aria-label="전송"
                title="전송"
              >
                <span className="chat-composer__btn-circle" aria-hidden="true">
                  <Icon name="arrowUp" size={16} />
                </span>
              </button>
            )}
          </div>
            </form>
          </>
        )}
      </aside>

      {!open ? (
        <button
          type="button"
          className="chat-fab"
          onClick={onOpen}
          aria-label="AI 채팅 열기"
        >
          <Icon name="messageSquare" size={16} />
          <span>AI 채팅</span>
        </button>
      ) : null}
    </>
  );
}
