import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ChatPanel } from "@/components/ChatPanel";
import {
  CHAT_PANEL_DEFAULT_WIDTH,
  CHAT_PANEL_MAX_WIDTH_CAP,
  CHAT_PANEL_MIN_WIDTH,
  CHAT_PANEL_WIDTH_STORAGE_KEY,
  clampChatPanelWidth,
  getChatPanelBounds,
  nextWidthFromKey,
  parseStoredChatPanelWidth,
  readStoredChatPanelWidth,
  widthFromDragDelta,
  writeStoredChatPanelWidth,
} from "@/lib/chatPanelWidth";

function memoryStorage(initial: Record<string, string> = {}) {
  const data: Record<string, string> = { ...initial };
  return {
    data,
    getItem: (key: string) => (key in data ? data[key] : null),
    setItem: (key: string, value: string) => {
      data[key] = value;
    },
    removeItem: (key: string) => {
      delete data[key];
    },
  };
}

const throwingStorage = {
  getItem: () => {
    throw new Error("blocked");
  },
  setItem: () => {
    throw new Error("blocked");
  },
  removeItem: () => {
    throw new Error("blocked");
  },
};

describe("getChatPanelBounds", () => {
  it("disables resizing on mobile widths <= 720px", () => {
    expect(getChatPanelBounds(390)).toEqual({
      min: CHAT_PANEL_MIN_WIDTH,
      max: CHAT_PANEL_DEFAULT_WIDTH,
      resizable: false,
    });
    expect(getChatPanelBounds(720)).toEqual({
      min: CHAT_PANEL_MIN_WIDTH,
      max: CHAT_PANEL_DEFAULT_WIDTH,
      resizable: false,
    });
  });

  it("caps drawer mode (721px-1279px) at min(760px, viewport - 64px)", () => {
    expect(getChatPanelBounds(721)).toEqual({ min: 320, max: 657, resizable: true });
    expect(getChatPanelBounds(820)).toEqual({ min: 320, max: 756, resizable: true });
    expect(getChatPanelBounds(1024)).toEqual({ min: 320, max: 760, resizable: true });
    expect(getChatPanelBounds(1279)).toEqual({ min: 320, max: 760, resizable: true });
  });

  it("caps desktop docked mode (>= 1280px) at min(760px, floor(viewport * 0.55))", () => {
    expect(getChatPanelBounds(1280)).toEqual({ min: 320, max: 704, resizable: true });
    expect(getChatPanelBounds(1440)).toEqual({ min: 320, max: 760, resizable: true });
    expect(getChatPanelBounds(1920)).toEqual({ min: 320, max: 760, resizable: true });
  });
});

describe("clampChatPanelWidth", () => {
  it("clamps to viewport bounds, rounds, and handles non-finite input", () => {
    expect(clampChatPanelWidth(200, 1440)).toBe(CHAT_PANEL_MIN_WIDTH);
    expect(clampChatPanelWidth(900, 1440)).toBe(CHAT_PANEL_MAX_WIDTH_CAP);
    expect(clampChatPanelWidth(750, 1280)).toBe(704);
    expect(clampChatPanelWidth(542.6, 1440)).toBe(543);
    expect(clampChatPanelWidth(Number.NaN, 1440)).toBe(CHAT_PANEL_DEFAULT_WIDTH);
    expect(clampChatPanelWidth(600, 390)).toBe(CHAT_PANEL_DEFAULT_WIDTH);
  });
});

describe("widthFromDragDelta", () => {
  it("widens when dragging left and narrows when dragging right, clamped to bounds", () => {
    expect(widthFromDragDelta(400, 1000, 880, 1440)).toBe(520);
    expect(widthFromDragDelta(520, 880, 960, 1440)).toBe(440);
    expect(widthFromDragDelta(400, 1000, 400, 1280)).toBe(704);
    expect(widthFromDragDelta(400, 1000, 1200, 1440)).toBe(320);
  });
});

describe("nextWidthFromKey", () => {
  it("handles ArrowLeft/ArrowRight, Shift large steps, Home/End, and reset keys", () => {
    expect(nextWidthFromKey("ArrowLeft", false, 400, 1440)).toBe(424);
    expect(nextWidthFromKey("ArrowRight", false, 400, 1440)).toBe(376);
    expect(nextWidthFromKey("ArrowLeft", true, 400, 1440)).toBe(464);
    expect(nextWidthFromKey("ArrowRight", true, 400, 1440)).toBe(336);
    expect(nextWidthFromKey("Home", false, 520, 1440)).toBe(320);
    expect(nextWidthFromKey("End", false, 400, 1280)).toBe(704);
    expect(nextWidthFromKey("Enter", false, 600, 1440)).toBe(400);
    expect(nextWidthFromKey("0", false, 600, 1440)).toBe(400);
    expect(nextWidthFromKey("Tab", false, 400, 1440)).toBeNull();
    expect(nextWidthFromKey("ArrowLeft", false, 400, 390)).toBeNull();
  });
});

describe("stored chat panel width", () => {
  it("parses valid numbers and falls back to default for missing/corrupt data", () => {
    expect(parseStoredChatPanelWidth("520")).toBe(520);
    expect(parseStoredChatPanelWidth("100")).toBe(320);
    expect(parseStoredChatPanelWidth("999")).toBe(760);
    expect(parseStoredChatPanelWidth("abc")).toBeNull();
    expect(parseStoredChatPanelWidth("-50")).toBeNull();
    expect(parseStoredChatPanelWidth("")).toBeNull();
    expect(readStoredChatPanelWidth(memoryStorage({ [CHAT_PANEL_WIDTH_STORAGE_KEY]: "560" }))).toBe(560);
    expect(readStoredChatPanelWidth(memoryStorage())).toBe(CHAT_PANEL_DEFAULT_WIDTH);
    expect(readStoredChatPanelWidth(null)).toBe(CHAT_PANEL_DEFAULT_WIDTH);
    expect(readStoredChatPanelWidth(throwingStorage)).toBe(CHAT_PANEL_DEFAULT_WIDTH);
  });

  it("writes non-default widths and removes the key when reset to 400px", () => {
    const storage = memoryStorage();
    writeStoredChatPanelWidth(storage, 560);
    expect(storage.data[CHAT_PANEL_WIDTH_STORAGE_KEY]).toBe("560");
    writeStoredChatPanelWidth(storage, 400);
    expect(CHAT_PANEL_WIDTH_STORAGE_KEY in storage.data).toBe(false);
    expect(() => writeStoredChatPanelWidth(null, 500)).not.toThrow();
    expect(() => writeStoredChatPanelWidth(throwingStorage, 500)).not.toThrow();
  });
});

describe("ChatPanel resize separator markup", () => {
  const baseProps = {
    trip: null,
    onOpen: () => {},
    onClose: () => {},
    chat: {
      threads: [],
      activeThread: null,
      messages: [],
      canSend: false,
      canRetryHistory: false,
      sendMessage: () => false,
      startNewThread: () => {},
      selectThread: async () => false,
      retryHistory: () => {},
      renameThread: async () => ({ ok: false as const, error: null }),
      onRequestDeleteThread: () => {},
      applyProposal: () => {},
      dismissProposal: () => {},
    },
  };

  it("renders accessible separator attributes and width custom property when open", () => {
    const markup = renderToStaticMarkup(
      React.createElement(ChatPanel, {
        ...baseProps,
        open: true,
        layout: { width: 560, minWidth: 320, maxWidth: 760, resizable: true, isResizing: true },
      }),
    );

    expect(markup).toContain('class="chat-panel is-open is-resizing"');
    expect(markup).toContain("--chat-panel-width:560px");
    expect(markup).toContain('role="separator"');
    expect(markup).toContain('aria-orientation="vertical"');
    expect(markup).toContain('aria-valuemin="320"');
    expect(markup).toContain('aria-valuemax="760"');
    expect(markup).toContain('aria-valuenow="560"');
    expect(markup).toContain('aria-valuetext="560px"');
    expect(markup).toContain('tabindex="0"');
  });

  it("removes separator from tab order when closed or non-resizable", () => {
    const closedMarkup = renderToStaticMarkup(
      React.createElement(ChatPanel, {
        ...baseProps,
        open: false,
        layout: { resizable: true },
      }),
    );
    expect(closedMarkup).toContain('tabindex="-1"');

    const mobileMarkup = renderToStaticMarkup(
      React.createElement(ChatPanel, {
        ...baseProps,
        open: true,
        layout: { resizable: false },
      }),
    );
    expect(mobileMarkup).toContain('tabindex="-1"');
  });
});
