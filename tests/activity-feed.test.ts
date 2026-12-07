import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ActivityFeed } from "@/components/ActivityFeed";
import type { AgentStep } from "@/lib/types";

describe("ActivityFeed", () => {
  it("renders nothing when steps is empty", () => {
    const markup = renderToStaticMarkup(React.createElement(ActivityFeed, { steps: [] }));
    expect(markup).toBe("");
  });

  it("renders collapsed by default even while a step is running and streaming", () => {
    const steps: AgentStep[] = [
      {
        id: "step-1",
        tool: "google_search",
        label: "Google 웹 검색",
        queries: ["삿포로 맛집"],
        status: "running",
      },
    ];

    const markup = renderToStaticMarkup(
      React.createElement(ActivityFeed, {
        steps,
        streaming: true,
        sourceCount: 0,
      }),
    );

    expect(markup).toContain('aria-expanded="false"');
    expect(markup).toContain("Google 웹 검색");
    expect(markup).not.toContain("activity-feed__list");
    expect(markup).not.toContain("activity-step");
    expect(markup).not.toContain("삿포로 맛집");
  });

  it("renders collapsed with completion summary when all steps are done", () => {
    const steps: AgentStep[] = [
      {
        id: "step-1",
        tool: "analyze",
        label: "질문 분석 완료",
        status: "done",
      },
    ];

    const markup = renderToStaticMarkup(
      React.createElement(ActivityFeed, {
        steps,
        streaming: false,
        sourceCount: 2,
      }),
    );

    expect(markup).toContain('aria-expanded="false"');
    expect(markup).toContain("조사 1단계 완료 · 출처 2건");
    expect(markup).not.toContain("activity-feed__list");
    expect(markup).not.toContain("activity-step");
  });
});
