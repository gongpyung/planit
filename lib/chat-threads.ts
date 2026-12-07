import type { ChatThread } from "./types";

export const AUTO_THREAD_TITLE_MAX_CHARS = 40;
export const MANUAL_THREAD_TITLE_MAX_CHARS = 60;
export const FALLBACK_THREAD_TITLE = "새 대화";

function collapseWhitespace(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

export function buildAutoThreadTitle(firstUserMessage: string): string {
  const cleaned = collapseWhitespace(firstUserMessage);
  if (!cleaned) return FALLBACK_THREAD_TITLE;
  const chars = Array.from(cleaned);
  if (chars.length <= AUTO_THREAD_TITLE_MAX_CHARS) return cleaned;
  return `${chars.slice(0, AUTO_THREAD_TITLE_MAX_CHARS - 1).join("")}…`;
}

export function normalizeManualThreadTitle(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const cleaned = collapseWhitespace(raw);
  if (!cleaned) return null;
  return Array.from(cleaned).slice(0, MANUAL_THREAD_TITLE_MAX_CHARS).join("");
}

const kstPartsFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Seoul",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

function kstParts(date: Date) {
  const parts = kstPartsFormatter.formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour: get("hour") === "24" ? "00" : get("hour"),
    minute: get("minute"),
  };
}

export function formatThreadRelativeTime(iso: string, now: Date = new Date()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";

  const diffMs = now.getTime() - date.getTime();
  if (diffMs >= 0 && diffMs < 60_000) return "방금 전";
  if (diffMs >= 0 && diffMs < 3_600_000) return `${Math.floor(diffMs / 60_000)}분 전`;

  const target = kstParts(date);
  const current = kstParts(now);

  if (target.year === current.year && target.month === current.month && target.day === current.day) {
    return `오늘 ${target.hour}:${target.minute}`;
  }
  if (target.year === current.year) {
    return `${Number(target.month)}월 ${Number(target.day)}일`;
  }
  return `${target.year}.${Number(target.month)}.${Number(target.day)}`;
}

function compareThreadsDesc(a: ChatThread, b: ChatThread): number {
  const ta = Date.parse(a.updatedAt);
  const tb = Date.parse(b.updatedAt);
  if (Number.isFinite(ta) && Number.isFinite(tb) && tb !== ta) {
    return tb - ta;
  }
  const byTime = b.updatedAt.localeCompare(a.updatedAt);
  if (byTime !== 0) return byTime;
  return b.id.localeCompare(a.id);
}

export function upsertThreadSorted(threads: ChatThread[], incoming: ChatThread): ChatThread[] {
  const rest = threads.filter((t) => t.id !== incoming.id);
  return [incoming, ...rest].sort(compareThreadsDesc);
}

export function replaceThreadInPlace(threads: ChatThread[], updated: ChatThread): ChatThread[] {
  return threads.map((t) => (t.id === updated.id ? updated : t));
}

export function removeThreadById(threads: ChatThread[], threadId: string): ChatThread[] {
  return threads.filter((t) => t.id !== threadId);
}
