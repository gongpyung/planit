export const CHAT_PANEL_WIDTH_STORAGE_KEY = "planit:chat-panel-width";
export const CHAT_PANEL_WIDTH_EVENT = "planit:chat-panel-width-change";

export const CHAT_PANEL_DEFAULT_WIDTH = 400;
export const CHAT_PANEL_MIN_WIDTH = 320;
export const CHAT_PANEL_MAX_WIDTH_CAP = 760;

export const CHAT_PANEL_DESKTOP_BREAKPOINT = 1280;
export const CHAT_PANEL_MOBILE_BREAKPOINT = 720;
export const CHAT_PANEL_DESKTOP_MAX_RATIO = 0.55;
export const CHAT_PANEL_DRAWER_MIN_BACKDROP = 64;

export const CHAT_PANEL_KEY_STEP = 24;
export const CHAT_PANEL_KEY_STEP_LARGE = 64;

export type ChatPanelBounds = {
  min: number;
  max: number;
  resizable: boolean;
};

function normalizeViewportWidth(viewportWidth: number): number {
  return Number.isFinite(viewportWidth) && viewportWidth > 0 ? viewportWidth : 1440;
}

function clampAbsoluteCap(width: number): number {
  return Math.min(CHAT_PANEL_MAX_WIDTH_CAP, Math.max(CHAT_PANEL_MIN_WIDTH, Math.round(width)));
}

export function getChatPanelBounds(viewportWidth: number): ChatPanelBounds {
  const safeViewport = normalizeViewportWidth(viewportWidth);
  if (safeViewport <= CHAT_PANEL_MOBILE_BREAKPOINT) {
    return {
      min: CHAT_PANEL_MIN_WIDTH,
      max: CHAT_PANEL_DEFAULT_WIDTH,
      resizable: false,
    };
  }

  const rawMax =
    safeViewport >= CHAT_PANEL_DESKTOP_BREAKPOINT
      ? Math.floor(safeViewport * CHAT_PANEL_DESKTOP_MAX_RATIO)
      : Math.floor(safeViewport - CHAT_PANEL_DRAWER_MIN_BACKDROP);

  return {
    min: CHAT_PANEL_MIN_WIDTH,
    max: Math.max(CHAT_PANEL_MIN_WIDTH, Math.min(CHAT_PANEL_MAX_WIDTH_CAP, rawMax)),
    resizable: true,
  };
}

export function clampChatPanelWidth(width: number, viewportWidth: number): number {
  const bounds = getChatPanelBounds(viewportWidth);
  if (!bounds.resizable) return CHAT_PANEL_DEFAULT_WIDTH;
  if (!Number.isFinite(width)) return clampAbsoluteCap(CHAT_PANEL_DEFAULT_WIDTH);
  return Math.min(bounds.max, Math.max(bounds.min, Math.round(width)));
}

export function parseStoredChatPanelWidth(raw: string | null | undefined): number | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return clampAbsoluteCap(parsed);
}

export function readStoredChatPanelWidth(storage: Pick<Storage, "getItem"> | null): number {
  if (!storage) return CHAT_PANEL_DEFAULT_WIDTH;
  try {
    return parseStoredChatPanelWidth(storage.getItem(CHAT_PANEL_WIDTH_STORAGE_KEY)) ?? CHAT_PANEL_DEFAULT_WIDTH;
  } catch {
    return CHAT_PANEL_DEFAULT_WIDTH;
  }
}

export function writeStoredChatPanelWidth(
  storage: Pick<Storage, "setItem" | "removeItem"> | null,
  width: number,
): void {
  if (!storage) return;
  const normalized = Number.isFinite(width) ? clampAbsoluteCap(width) : CHAT_PANEL_DEFAULT_WIDTH;
  try {
    if (normalized === CHAT_PANEL_DEFAULT_WIDTH) {
      storage.removeItem(CHAT_PANEL_WIDTH_STORAGE_KEY);
    } else {
      storage.setItem(CHAT_PANEL_WIDTH_STORAGE_KEY, String(normalized));
    }
  } catch {
    // Storage can be blocked (private mode); ignore and fall back to default width.
  }
}

export function widthFromDragDelta(
  startWidth: number,
  startClientX: number,
  currentClientX: number,
  viewportWidth: number,
): number {
  const delta = startClientX - currentClientX;
  return clampChatPanelWidth(startWidth + delta, viewportWidth);
}

export function nextWidthFromKey(
  key: string,
  shiftKey: boolean,
  currentWidth: number,
  viewportWidth: number,
): number | null {
  const bounds = getChatPanelBounds(viewportWidth);
  if (!bounds.resizable) return null;

  const step = shiftKey ? CHAT_PANEL_KEY_STEP_LARGE : CHAT_PANEL_KEY_STEP;
  switch (key) {
    case "ArrowLeft":
      return clampChatPanelWidth(currentWidth + step, viewportWidth);
    case "ArrowRight":
      return clampChatPanelWidth(currentWidth - step, viewportWidth);
    case "Home":
      return bounds.min;
    case "End":
      return bounds.max;
    case "Enter":
    case "0":
      return clampChatPanelWidth(CHAT_PANEL_DEFAULT_WIDTH, viewportWidth);
    default:
      return null;
  }
}
