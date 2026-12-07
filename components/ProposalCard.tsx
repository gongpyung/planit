"use client";

import { Icon } from "./Icon";
import { describeOp } from "@/lib/ops-catalog";
import type { PatchProposal, Trip } from "@/lib/types";

export type ProposalCardProps = {
  proposal: PatchProposal;
  warnings?: string[];
  trip?: Trip | null;
  busy?: boolean;
  applying?: boolean;
  readOnly?: boolean;
  onApply: () => void;
  onDismiss: () => void;
  onUndo?: () => void;
};

export function ProposalCard({
  proposal,
  warnings = [],
  trip,
  busy = false,
  applying = busy,
  readOnly = false,
  onApply,
  onDismiss,
  onUndo,
}: ProposalCardProps) {
  return (
    <div className="proposal-card">
      <p className="proposal-card__summary">{proposal.summary}</p>

      {proposal.ops.length > 0 ? (
        <div className="proposal-ops">
          {proposal.ops.map((op, index) => {
            const info = describeOp(op, trip);
            return (
              <div key={`${op.op}-${index}`} className="proposal-op">
                <span className={`proposal-badge ${info.className}`} aria-label={info.ariaLabel}>
                  {info.label}
                </span>
                <span>{info.detail}</span>
              </div>
            );
          })}
        </div>
      ) : null}

      {warnings.length > 0 ? (
        <div className="proposal-ops">
          {warnings.map((warning, index) => (
            <p key={index} className="form-hint chat-warning">
              <Icon name="alertTriangle" size={14} />
              <span>{warning}</span>
            </p>
          ))}
        </div>
      ) : null}

      {proposal.status === "pending" ? (
        readOnly ? (
          <p className="form-hint">지난 여행은 일정을 수정할 수 없습니다.</p>
        ) : (
          <div className="proposal-card__actions">
            <button
              type="button"
              className="proposal-btn proposal-btn--primary"
              disabled={busy}
              onClick={onApply}
            >
              {applying ? "적용 중..." : "일정에 적용하기"}
            </button>
            <button
              type="button"
              className="proposal-btn proposal-btn--ghost"
              disabled={busy}
              onClick={onDismiss}
            >
              건너뛰기
            </button>
          </div>
        )
      ) : proposal.status === "applied" ? (
        <div className="proposal-card__applied">
          <span className="proposal-card__applied-label">
            <Icon name="check" size={14} />
            <span>일정에 반영됨</span>
          </span>
          {onUndo ? (
            <button
              type="button"
              className="proposal-btn proposal-btn--ghost"
              disabled={busy}
              onClick={onUndo}
            >
              되돌리기
            </button>
          ) : null}
        </div>
      ) : (
        <p className="form-hint">건너뛴 제안입니다.</p>
      )}
    </div>
  );
}
