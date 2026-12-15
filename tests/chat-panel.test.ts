import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { ChatPanel, type ChatPanelChat } from "@/components/ChatPanel";
import { MarkdownContent } from "@/components/MarkdownContent";
import { PlaceCardView } from "@/components/PlaceCardView";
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

it("renders clickable anchor tags for overseas Google Maps and domestic Naver Map links even with spaces or parentheses", () => {
  const html = renderToStaticMarkup(
    createElement(MarkdownContent, {
      content: [
        "- **브라세리 아다지오** — [Google Maps](https://www.google.com/maps/search/?api=1&query=브라세리 아다지오 (ブラッスリー)) (평점 4.1)",
        "- **카페 오니온** — [네이버 지도](https://map.naver.com/p/search/카페 오니온 (안국))",
      ].join("\n"),
    }),
  );
  expect(html).toContain(
    'href="https://www.google.com/maps/search/?api=1&amp;query=%EB%B8%8C%EB%9D%BC%EC%84%B8%EB%A6%AC%20%EC%95%84%EB%8B%A4%EC%A7%80%EC%98%A4%20%28%E3%83%96%E3%83%A9%E3%83%83%E3%82%B9%E3%83%AA%E3%83%BC%29"',
  );
  expect(html).toContain(">Google Maps</a>");
  expect(html).toContain(
    'href="https://map.naver.com/p/search/%EC%B9%B4%ED%8E%98%20%EC%98%A4%EB%8B%88%EC%98%A8%20%28%EC%95%88%EA%B5%AD%29"',
  );
  expect(html).toContain(">네이버 지도</a>");
});

it("passes destination context to PlaceCardView and renders summary pill for places", () => {
  const html = renderToStaticMarkup(
    createElement(PlaceCardView, {
      destination: "부산",
      places: [
        {
          placeId: "kr-1",
          name: "해운대 암소갈비집",
          address: "대한민국 부산광역시 해운대구",
        },
      ],
    }),
  );
  expect(html).toContain("검증된 장소 1곳");
});
