import { describe, expect, it } from "vitest";
import {
  buildAutoThreadTitle,
  FALLBACK_THREAD_TITLE,
  formatThreadRelativeTime,
  normalizeManualThreadTitle,
} from "@/lib/chat-threads";

describe("chat thread helpers", () => {
  it("builds trimmed auto titles capped at 40 codepoints without splitting emoji", () => {
    expect(buildAutoThreadTitle("   숙소 근처   현지인 맛집 찾아줘 \n ")).toBe(
      "숙소 근처 현지인 맛집 찾아줘",
    );
    expect(buildAutoThreadTitle("   \n\t  ")).toBe(FALLBACK_THREAD_TITLE);

    const longPrompt = "🍜".repeat(45);
    const truncated = buildAutoThreadTitle(longPrompt);
    expect(Array.from(truncated)).toHaveLength(40);
    expect(truncated.endsWith("…")).toBe(true);
  });

  it("normalizes manual rename titles and rejects blank or non-string inputs", () => {
    expect(normalizeManualThreadTitle("  2일차   저녁 후보  ")).toBe("2일차 저녁 후보");
    expect(normalizeManualThreadTitle("   ")).toBeNull();
    expect(normalizeManualThreadTitle(null)).toBeNull();
    expect(normalizeManualThreadTitle(123)).toBeNull();

    const longManual = "가".repeat(75);
    expect(Array.from(normalizeManualThreadTitle(longManual) ?? "")).toHaveLength(60);
  });

  it("formats relative and calendar KST timestamps for history rows", () => {
    const now = new Date("2026-12-07T10:30:00.000Z"); // 19:30 KST
    expect(formatThreadRelativeTime("2026-12-07T10:29:40.000Z", now)).toBe("방금 전");
    expect(formatThreadRelativeTime("2026-12-07T10:05:00.000Z", now)).toBe("25분 전");
    expect(formatThreadRelativeTime("2026-12-07T02:15:00.000Z", now)).toBe("오늘 11:15");
    expect(formatThreadRelativeTime("2026-11-28T05:00:00.000Z", now)).toBe("11월 28일");
    expect(formatThreadRelativeTime("2025-12-20T05:00:00.000Z", now)).toBe("2025.12.20");
    expect(formatThreadRelativeTime("not-a-date", now)).toBe("");
  });
});
