import { describe, expect, it } from "vitest";
import {
  buildAutoThreadTitle,
  FALLBACK_THREAD_TITLE,
  formatThreadRelativeTime,
  normalizeManualThreadTitle,
  removeThreadById,
  replaceThreadInPlace,
  upsertThreadSorted,
} from "@/lib/chat-threads";
import type { ChatThread } from "@/lib/types";

function makeThread(overrides: Partial<ChatThread> & { id: string }): ChatThread {
  return {
    tripId: "trip-1",
    title: "기본 제목",
    messageCount: 2,
    createdAt: "2026-12-07T01:00:00.000Z",
    updatedAt: "2026-12-07T01:00:00.000Z",
    ...overrides,
  };
}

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

  it("upserts sorted by updatedAt desc, replaces in place on rename, and removes by id", () => {
    const t1 = makeThread({ id: "thr-1", title: "첫째", updatedAt: "2026-12-07T02:00:00.000Z" });
    const t2 = makeThread({ id: "thr-2", title: "둘째", updatedAt: "2026-12-07T01:00:00.000Z" });

    const bumped = upsertThreadSorted([t1, t2], {
      ...t2,
      messageCount: 4,
      updatedAt: "2026-12-07T03:00:00.000Z",
    });
    expect(bumped.map((t) => t.id)).toEqual(["thr-2", "thr-1"]);

    const renamed = replaceThreadInPlace([t1, t2], { ...t2, title: "이름 바꿈" });
    expect(renamed.map((t) => t.id)).toEqual(["thr-1", "thr-2"]);
    expect(renamed[1].title).toBe("이름 바꿈");

    expect(removeThreadById([t1, t2], "thr-1").map((t) => t.id)).toEqual(["thr-2"]);
  });

  it("sorts mixed PostgREST +00:00, variable fractional second, and .000Z timestamps chronologically", () => {
    const baseZ = makeThread({ id: "thr-z", updatedAt: "2026-12-07T03:00:00.000Z" });
    const postgrestFrac = makeThread({ id: "thr-pg-frac", updatedAt: "2026-12-07T03:00:00.12345+00:00" });
    const postgrestWhole = makeThread({ id: "thr-pg-whole", updatedAt: "2026-12-07T03:00:01+00:00" });
    const kstOffset = makeThread({ id: "thr-kst", updatedAt: "2026-12-07T12:00:02+09:00" });

    let list = upsertThreadSorted([], baseZ);
    list = upsertThreadSorted(list, postgrestWhole);
    list = upsertThreadSorted(list, postgrestFrac);
    list = upsertThreadSorted(list, kstOffset);

    expect(list.map((t) => t.id)).toEqual([
      "thr-kst",
      "thr-pg-whole",
      "thr-pg-frac",
      "thr-z",
    ]);
  });
});
