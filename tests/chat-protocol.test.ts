import { describe, expect, it } from "vitest";
import { encodeSseEvent, parseSseBuffer, resolveAssistantFallbackContent } from "@/lib/ai/protocol";

describe("shared chat protocol", () => {
  it("round-trips SSE frames through encodeSseEvent and parseSseBuffer", () => {
    const raw =
      encodeSseEvent("step", { id: "st-1", tool: "search_naver", label: "네이버 검색", status: "running" }) +
      ": keepalive\n\n" +
      encodeSseEvent("warnings", { warnings: ["시간 제한 안내"] });

    const parsed = parseSseBuffer(raw);
    expect(parsed.rest).toBe("");
    expect(parsed.events).toEqual([
      {
        event: "step",
        data: { id: "st-1", tool: "search_naver", label: "네이버 검색", status: "running" },
      },
      { event: "warnings", data: { warnings: ["시간 제한 안내"] } },
    ]);
  });

  it("supplies the server fallback when the assistant content is empty", () => {
    expect(resolveAssistantFallbackContent({ content: "" })).toBe("조사를 마쳤습니다. 아래 내용을 확인해 주세요.");
  });
});
