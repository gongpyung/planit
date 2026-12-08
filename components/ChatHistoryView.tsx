"use client";

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { DropdownMenu } from "radix-ui";
import {
  formatThreadRelativeTime,
  MANUAL_THREAD_TITLE_MAX_CHARS,
  normalizeManualThreadTitle,
} from "@/lib/chat-threads";
import type { RenameThreadResult } from "@/lib/chat-controller";
import type { ChatThread } from "@/lib/types";
import { Icon } from "./Icon";
import { ChatHistorySkeleton } from "./PageSkeleton";

export type ChatHistoryViewProps = {
  threads: ChatThread[];
  activeThreadId: string | null;
  loading?: boolean;
  busy?: boolean;
  selectingThreadId: string | null;
  error: string;
  historyNotice: ReactNode;
  onSelectThread: (threadId: string) => Promise<void> | void;
  onRenameThread: (threadId: string, title: string) => Promise<RenameThreadResult>;
  onRequestDeleteThread: (thread: ChatThread) => void;
  onStartNewThread: () => void;
};

export function ChatHistoryView({
  threads,
  activeThreadId,
  loading = false,
  busy = false,
  selectingThreadId,
  error,
  historyNotice,
  onSelectThread,
  onRenameThread,
  onRequestDeleteThread,
  onStartNewThread,
}: ChatHistoryViewProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState("");
  const [renameError, setRenameError] = useState("");
  const [savingId, setSavingId] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const skipTriggerRefocusRef = useRef(false);
  const prevEditingIdRef = useRef<string | null>(null);
  const menuBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const selectBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const threadsRef = useRef(threads);
  threadsRef.current = threads;

  useEffect(() => {
    if (!editingId) return;
    const el = inputRef.current;
    if (!el) return;
    el.focus();
    el.select();
  }, [editingId]);

  useEffect(() => {
    const prevId = prevEditingIdRef.current;
    prevEditingIdRef.current = editingId;
    if (!prevId || editingId !== null) return;
    if (!threadsRef.current.some((t) => t.id === prevId)) return;
    const target = menuBtnRefs.current[prevId] ?? selectBtnRefs.current[prevId];
    target?.focus();
  }, [editingId]);

  useEffect(() => {
    if (editingId && !threads.some((t) => t.id === editingId)) {
      setEditingId(null);
      setRenameError("");
    }
  }, [editingId, threads]);

  function beginRename(thread: ChatThread) {
    skipTriggerRefocusRef.current = true;
    setEditingId(thread.id);
    setDraftTitle(thread.title);
    setRenameError("");
  }

  function cancelRename() {
    setEditingId(null);
    setDraftTitle("");
    setRenameError("");
  }

  async function submitRename(event: FormEvent, thread: ChatThread) {
    event.preventDefault();
    const normalized = normalizeManualThreadTitle(draftTitle);
    if (!normalized) {
      setRenameError("대화 이름을 입력해 주세요.");
      return;
    }
    if (normalized === thread.title) {
      cancelRename();
      return;
    }

    setSavingId(thread.id);
    setRenameError("");
    try {
      const result = await onRenameThread(thread.id, normalized);
      if (result.ok) {
        cancelRename();
      } else {
        setRenameError(result.error ?? "");
      }
    } finally {
      setSavingId(null);
    }
  }

  function handleRenameKeyDown(event: KeyboardEvent<HTMLFormElement>) {
    if (event.key === "Escape" && !event.nativeEvent.isComposing) {
      event.preventDefault();
      event.stopPropagation();
      if (!savingId) {
        cancelRename();
      }
    }
  }

  if (loading && threads.length === 0) {
    return (
      <div className="chat-history">
        <ChatHistorySkeleton />
      </div>
    );
  }

  if (threads.length === 0 && !historyNotice && !error) {
    return (
      <div className="chat-history">
        <div className="chat-history__empty">
          <h3 className="chat-empty__heading">아직 대화 기록이 없어요</h3>
          <p className="chat-empty__desc">
            AI에게 여행 질문을 남기면 여기에 대화 기록이 쌓여요.
          </p>
          <button
            type="button"
            className="btn btn--primary"
            disabled={busy}
            onClick={onStartNewThread}
          >
            <Icon name="edit" size={16} />
            <span>새 대화 시작</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="chat-history">
      {historyNotice}
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      {threads.length > 0 ? (
      <ul className="chat-history__list" aria-label="대화 기록 목록">
        {threads.map((thread) => {
          const isActive = thread.id === activeThreadId;
          const isEditing = editingId === thread.id;
          const isSaving = savingId === thread.id;
          const timeLabel = formatThreadRelativeTime(thread.updatedAt);

          return (
            <li
              key={thread.id}
              className={`chat-history__item${isActive ? " is-active" : ""}${isEditing ? " is-editing" : ""}`}
            >
              {isEditing ? (
                <form
                  className="chat-history__rename"
                  onSubmit={(event) => void submitRename(event, thread)}
                  onKeyDown={handleRenameKeyDown}
                >
                  <div className="chat-history__rename-row">
                    <input
                      ref={inputRef}
                      type="text"
                      className="chat-history__rename-input"
                      value={draftTitle}
                      maxLength={MANUAL_THREAD_TITLE_MAX_CHARS}
                      disabled={isSaving}
                      aria-label="대화 이름 수정"
                      onChange={(event) => {
                        setDraftTitle(event.target.value);
                        if (renameError) setRenameError("");
                      }}
                    />
                    <button
                      type="submit"
                      className="chat-panel__icon-btn"
                      disabled={isSaving}
                      aria-label="이름 저장"
                      title="저장"
                    >
                      <Icon name="check" size={16} />
                    </button>
                    <button
                      type="button"
                      className="chat-panel__icon-btn"
                      disabled={isSaving}
                      aria-label="이름 수정 취소"
                      title="취소"
                      onClick={cancelRename}
                    >
                      <Icon name="close" size={16} />
                    </button>
                  </div>
                  {renameError ? (
                    <p className="chat-history__rename-error" role="alert">
                      {renameError}
                    </p>
                  ) : null}
                </form>
              ) : (
                <>
                  <button
                    ref={(el) => {
                      if (el) {
                        selectBtnRefs.current[thread.id] = el;
                      } else {
                        delete selectBtnRefs.current[thread.id];
                      }
                    }}
                    type="button"
                    className="chat-history__select"
                    disabled={busy}
                    aria-busy={selectingThreadId === thread.id || undefined}
                    aria-current={isActive ? "true" : undefined}
                    onClick={(event) => {
                      event.currentTarget.focus();
                      void onSelectThread(thread.id);
                    }}
                  >
                    <span className="chat-history__title">{thread.title}</span>
                    <span className="chat-history__meta">
                      {isActive ? <span className="chat-history__active-badge">현재 대화</span> : null}
                      {timeLabel ? <span>{timeLabel}</span> : null}
                      <span>메시지 {thread.messageCount}개</span>
                    </span>
                  </button>

                  <DropdownMenu.Root
                    onOpenChange={(nextOpen) => {
                      if (nextOpen) skipTriggerRefocusRef.current = false;
                    }}
                  >
                    <DropdownMenu.Trigger asChild>
                      <button
                        ref={(el) => {
                          if (el) {
                            menuBtnRefs.current[thread.id] = el;
                          } else {
                            delete menuBtnRefs.current[thread.id];
                          }
                        }}
                        type="button"
                        className="chat-history__menu-btn"
                        disabled={busy}
                        aria-label={`${thread.title} 대화 옵션`}
                        title="더보기"
                      >
                        <Icon name="moreHorizontal" size={16} />
                      </button>
                    </DropdownMenu.Trigger>

                    <DropdownMenu.Portal>
                      <DropdownMenu.Content
                        className="utility-more__menu chat-history__menu"
                        align="end"
                        sideOffset={4}
                        collisionPadding={12}
                        aria-label="대화 옵션"
                        onCloseAutoFocus={(event) => {
                          if (skipTriggerRefocusRef.current) {
                            event.preventDefault();
                            skipTriggerRefocusRef.current = false;
                          }
                        }}
                      >
                        <DropdownMenu.Item
                          className="utility-more__item"
                          disabled={busy}
                          onSelect={() => beginRename(thread)}
                        >
                          <Icon name="edit" size={16} />
                          <span>이름 변경</span>
                        </DropdownMenu.Item>
                        <DropdownMenu.Item
                          className="utility-more__item is-danger"
                          disabled={busy}
                          onSelect={() => {
                            skipTriggerRefocusRef.current = true;
                            onRequestDeleteThread(thread);
                          }}
                        >
                          <Icon name="trash" size={16} />
                          <span>삭제</span>
                        </DropdownMenu.Item>
                      </DropdownMenu.Content>
                    </DropdownMenu.Portal>
                  </DropdownMenu.Root>
                </>
              )}
            </li>
          );
        })}
      </ul>
      ) : null}
    </div>
  );
}
