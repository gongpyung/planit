"use client";

import { monthDay } from "@/lib/format";
import { TRAVEL_MODE_LABELS } from "@/lib/labels";
import { THEME_MAP } from "@/lib/themes";
import type { Op, PatchProposal, Trip } from "@/lib/types";

export type ProposalCardProps = {
  proposal: PatchProposal;
  warnings?: string[];
  trip?: Trip | null;
  busy?: boolean;
  readOnly?: boolean;
  onApply: () => void;
  onDismiss: () => void;
  onUndo?: () => void;
};

type BadgeInfo = {
  className: string;
  label: string;
  ariaLabel: string;
  detail: string;
};

function describeDay(trip: Trip | null | undefined, dayId: string): string {
  if (!trip) return dayId;
  const idx = trip.days.findIndex((day) => day.id === dayId);
  if (idx < 0) return dayId;
  const day = trip.days[idx];
  return `${idx + 1}일 (${monthDay(day.date)})`;
}

function describeStop(trip: Trip | null | undefined, dayId: string, stopId: string): string {
  const stop = trip?.days.find((day) => day.id === dayId)?.stops.find((s) => s.id === stopId);
  return stop?.name || stopId;
}

function describeOp(op: Op, trip?: Trip | null): BadgeInfo {
  switch (op.op) {
    case "add_stop":
      return {
        className: "is-add",
        label: "+",
        ariaLabel: "추가",
        detail: `${describeDay(trip, op.dayId)} · ${op.stop.time ? `${op.stop.time} ` : ""}${op.stop.name} (${op.stop.category})`,
      };
    case "update_stop": {
      const target = describeStop(trip, op.dayId, op.stopId);
      const next =
        op.patch.name ||
        op.patch.time ||
        op.patch.category ||
        op.patch.note ||
        (op.patch.booked !== undefined ? (op.patch.booked ? "예약 완료" : "예약 해제") : "") ||
        (op.patch.free !== undefined ? (op.patch.free ? "무료/자유" : "유료") : "") ||
        "세부 정보";
      return {
        className: "is-update",
        label: "~",
        ariaLabel: "수정",
        detail: `${describeDay(trip, op.dayId)} · ${target} → ${next}`,
      };
    }
    case "delete_stop":
      return {
        className: "is-delete",
        label: "-",
        ariaLabel: "삭제",
        detail: `${describeDay(trip, op.dayId)} · ${describeStop(trip, op.dayId, op.stopId)}`,
      };
    case "move_stop":
      return {
        className: "is-move",
        label: "↕",
        ariaLabel: "이동",
        detail: `${describeDay(trip, op.dayId)} · ${describeStop(trip, op.dayId, op.stopId)} (${op.toIndex + 1}번째)`,
      };
    case "add_day":
      return {
        className: "is-add",
        label: "+",
        ariaLabel: "추가",
        detail: `${monthDay(op.day.date)} ${op.day.title} (장소 ${op.day.stops.length}개)`,
      };
    case "update_day":
      return {
        className: "is-update",
        label: "~",
        ariaLabel: "수정",
        detail: `${describeDay(trip, op.dayId)} · ${op.patch.title || op.patch.summary || "일자 정보"}`,
      };
    case "delete_day":
      return {
        className: "is-delete",
        label: "-",
        ariaLabel: "삭제",
        detail: describeDay(trip, op.dayId),
      };
    case "set_travel_mode":
      return {
        className: "is-update",
        label: "~",
        ariaLabel: "수정",
        detail: `${describeDay(trip, op.dayId)} 이동 수단 → ${TRAVEL_MODE_LABELS[op.travelMode] ?? op.travelMode}`,
      };
    case "set_theme":
      return {
        className: "is-update",
        label: "~",
        ariaLabel: "수정",
        detail: `테마 → ${THEME_MAP[op.theme]?.label ?? op.theme}`,
      };
    case "set_hotel":
      return {
        className: "is-update",
        label: "~",
        ariaLabel: "수정",
        detail: `숙소 → ${op.patch.displayName || op.patch.name || "정보 변경"}`,
      };
    case "set_trip":
      return {
        className: "is-update",
        label: "~",
        ariaLabel: "수정",
        detail: `여행 정보 → ${op.patch.title || op.patch.destination || "정보 변경"}`,
      };
    default:
      return {
        className: "is-update",
        label: "~",
        ariaLabel: "수정",
        detail: "여행 정보 변경",
      };
  }
}

export function ProposalCard({
  proposal,
  warnings = [],
  trip,
  busy = false,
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
            <p key={index} className="form-hint">
              ⚠ {warning}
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
              {busy ? "적용 중..." : "일정에 적용하기"}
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
          <span>✓ 일정에 반영됨</span>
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
