import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { ChatPanel, type ChatPanelChat } from "@/components/ChatPanel";
import { SEED_TRIPS } from "@/lib/seed";

function renderPanel(props: Partial<ChatPanelChat>) {
  return renderToStaticMarkup(createElement(ChatPanel, {
    open: true,
    trip: SEED_TRIPS[0],
    onOpen: vi.fn(),
    onClose: vi.fn(),
    chat: {
      threads: [],
      activeThread: null,
      messages: [],
      canSend: true,
      canRetryHistory: false,
      sendMessage: () => true,
      startNewThread: vi.fn(),
      selectThread: async () => true,
      retryHistory: vi.fn(),
      renameThread: async () => ({ ok: false as const, error: null }),
      onRequestDeleteThread: vi.fn(),
      applyProposal: vi.fn(),
      dismissProposal: vi.fn(),
      ...props,
    },
  }));
}

it("leaves first-draft prompts usable while only the history list loads", () => {
  const panel = renderPanel({ historyLoading: true });
  expect(panel).toContain("무엇을 도와드릴까요?");
  expect(panel).toMatch(/<button[^>]*class="chat-suggestion"[^>]*>/);
  expect(panel).not.toMatch(/<button[^>]*class="chat-suggestion"[^>]*disabled/);
});

it("shows a loading state in place of cached messages while leaving the composer editable", () => {
  const panel = renderPanel({
    loading: true,
    canSend: false,
    messages: [{ id: "cached", role: "user", content: "cached question", createdAt: "" }],
  });
  expect(panel).toContain('aria-label="대화 내역을 불러오는 중"');
  expect(panel).not.toContain("cached question");
  expect(panel).not.toMatch(/<textarea[^>]*disabled/);
});

it("offers retry or a new draft when restoration fails with no cached messages", () => {
  const panel = renderPanel({
    canSend: false,
    historyError: "저장된 대화 조회 실패",
    canRetryHistory: true,
  });
  expect(panel).toContain('role="alert">저장된 대화 조회 실패');
  expect(panel).toMatch(/<button[^>]*>다시 시도<\/button>/);
  expect(panel).not.toMatch(/<button[^>]*disabled[^>]*aria-label="새 대화"/);
  expect(panel).toMatch(/<button[^>]*class="chat-suggestion"[^>]*disabled/);
});
