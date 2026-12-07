"use client";

import { useState } from "react";
import type { AgentStep } from "@/lib/types";
import { Icon, type IconName } from "./Icon";

export type ActivityFeedProps = {
  steps: AgentStep[];
  streaming?: boolean;
  sourceCount?: number;
};

function stepStatusLabel(status: AgentStep["status"]): string {
  if (status === "done") return "완료";
  if (status === "skipped") return "건너뜀";
  return "진행 중";
}

function stepIcon(tool: AgentStep["tool"]): IconName {
  if (tool === "google_search" || tool === "search_naver") return "search";
  if (tool === "lookup_place") return "mapPin";
  return "sparkles";
}

export function ActivityFeed({
  steps,
  streaming = false,
  sourceCount = 0,
}: ActivityFeedProps) {
  const activeStep = steps.find((step) => step.status === "running");
  const hasRunning = Boolean(activeStep);
  const [expanded, setExpanded] = useState(false);

  if (steps.length === 0) return null;

  const doneCount = steps.filter((step) => step.status !== "skipped").length || steps.length;
  const summaryLabel = activeStep
    ? activeStep.label
    : streaming
      ? "답변을 정리하고 있어요"
      : sourceCount > 0
        ? `조사 ${doneCount}단계 완료 · 출처 ${sourceCount}건`
        : `조사 ${doneCount}단계 완료`;

  return (
    <div className={`activity-feed${hasRunning || streaming ? " is-active" : ""}`}>
      <button
        type="button"
        className="activity-feed__toggle"
        aria-expanded={expanded}
        onClick={() => setExpanded((prev) => !prev)}
      >
        <span className="activity-feed__toggle-left">
          <span
            className={`activity-feed__indicator${hasRunning || streaming ? " is-running" : " is-done"}`}
            aria-hidden="true"
          />
          <span className={`activity-feed__title${hasRunning || streaming ? " is-shimmer" : ""}`}>
            {summaryLabel}
          </span>
        </span>
        <Icon
          name="chevronDown"
          size={14}
          className={`activity-feed__chevron${expanded ? " is-open" : ""}`}
        />
      </button>
      {expanded ? (
        <div className="activity-feed__list">
          {steps.map((step) => (
            <div key={step.id} className={`activity-step is-${step.status}`}>
              <span className="activity-step__rail" aria-hidden="true">
                <span className="activity-step__icon">
                  <Icon name={stepIcon(step.tool)} size={12} />
                </span>
              </span>
              <div className="activity-step__body">
                <div className="activity-step__head">
                  <span className="activity-step__label">{step.label}</span>
                  {step.detail ? (
                    <span className="activity-step__detail">{step.detail}</span>
                  ) : null}
                  <span className="activity-step__status">{stepStatusLabel(step.status)}</span>
                </div>
                {step.queries && step.queries.length > 0 ? (
                  <div className="activity-queries">
                    {step.queries.map((q) => (
                      <span key={q} className="activity-query-chip">
                        <Icon name="search" size={10} />
                        <span>{q}</span>
                      </span>
                    ))}
                  </div>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
