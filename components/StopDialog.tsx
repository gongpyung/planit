"use client";

import { useEffect, useId, useState, type FormEvent } from "react";
import { getStopOrderPreview, normalizeStopFormValues, type StopFormValues } from "@/lib/stopOrder";
import type { Stop } from "@/lib/types";
import { useDialogSubmit } from "@/lib/useDialogSubmit";
import { Icon } from "./Icon";
import { Modal } from "./Modal";

export type StopDialogProps = {
  open: boolean;
  mode: "add" | "edit";
  dayTitle?: string;
  stop?: Stop | null;
  dayStops?: readonly Stop[];
  busy?: boolean;
  onClose: () => void;
  onSave: (values: StopFormValues, toIndex?: number) => Promise<void> | void;
  onDelete?: () => Promise<void> | void;
};

export function StopDialog({
  open,
  mode,
  dayTitle,
  stop,
  dayStops,
  busy = false,
  onClose,
  onSave,
  onDelete,
}: StopDialogProps) {
  const formId = useId();
  const [draftIndex, setDraftIndex] = useState<number>();
  const [time, setTime] = useState("");
  const [name, setName] = useState("");
  const [category, setCategory] = useState("");
  const [query, setQuery] = useState("");
  const [note, setNote] = useState("");
  const [tagsInput, setTagsInput] = useState("");
  const [booked, setBooked] = useState(false);
  const [free, setFree] = useState(false);
  const { error, setError, isWorking, run } = useDialogSubmit({ open, busy, onClose });

  useEffect(() => {
    if (!open) return;
    setDraftIndex(undefined);
    if (mode === "edit" && stop) {
      setTime(stop.time);
      setName(stop.name);
      setCategory(stop.category);
      setQuery(stop.query);
      setNote(stop.note);
      setTagsInput(stop.tags.join(", "));
      setBooked(Boolean(stop.booked));
      setFree(Boolean(stop.free));
      return;
    }
    setTime("");
    setName("");
    setCategory("관광");
    setQuery("");
    setNote("");
    setTagsInput("");
    setBooked(false);
    setFree(false);
  }, [open, mode, stop]);

  const preview = mode === "edit" && stop && dayStops
    ? getStopOrderPreview(dayStops, stop.id, draftIndex)
    : null;

  function moveDraft(delta: number) {
    if (!stop || !dayStops) return;
    setDraftIndex((previous) => {
      const current = getStopOrderPreview(dayStops, stop.id, previous);
      if (!current) return undefined;
      return Math.max(0, Math.min(current.index + delta, current.total - 1));
    });
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const values = normalizeStopFormValues({ time, name, category, query, note, tagsInput, booked, free });
    if (!values.name) {
      setError("장소 이름을 입력해 주세요.");
      return;
    }

    await run(
      () => onSave(values, draftIndex),
      "장소를 저장하지 못했습니다.",
    );
  }

  return (
    <Modal
      open={open}
      title={
        mode === "add"
          ? dayTitle
            ? `${dayTitle} · 장소 추가`
            : "장소 추가"
          : "장소 수정"
      }
      onClose={onClose}
      footer={
        <>
          {mode === "edit" ? (
            <div className="stop-dialog-actions">
              {preview ? (
                <>
                  <button
                    type="button"
                    className="btn"
                    disabled={isWorking || preview.index === 0}
                    onClick={() => moveDraft(-1)}
                    aria-label="위로 이동"
                  >
                    <Icon name="arrowUp" size={14} />
                    위로
                  </button>
                  <button
                    type="button"
                    className="btn"
                    disabled={isWorking || preview.index === preview.total - 1}
                    onClick={() => moveDraft(1)}
                    aria-label="아래로 이동"
                  >
                    <Icon name="arrowDown" size={14} />
                    아래로
                  </button>
                </>
              ) : null}
              {onDelete ? (
                <button
                  type="button"
                  className="btn btn--danger"
                  disabled={isWorking}
                  onClick={() => run(onDelete, "요청을 처리하지 못했습니다.", true)}
                >
                  삭제
                </button>
              ) : null}
            </div>
          ) : null}
          <div className="modal-footer__end">
            <button
              type="button"
              className="btn btn--ghost"
              disabled={isWorking}
              onClick={onClose}
            >
              취소
            </button>
            <button
              type="submit"
              form={formId}
              className="btn btn--primary"
              disabled={isWorking}
            >
              {isWorking ? "저장 중..." : mode === "add" ? "추가" : "저장"}
            </button>
          </div>
        </>
      }
    >
      <form id={formId} className="form-grid" onSubmit={handleSubmit}>
        {preview ? (
          <div className="stop-order-preview" aria-live="polite" aria-atomic="true">
            <strong>순서 {preview.index + 1} / {preview.total}</strong>
            <span>이전 · {preview.previous?.name ?? "없음"}</span>
            <span>다음 · {preview.next?.name ?? "없음"}</span>
          </div>
        ) : null}

        <div className="form-row-2">
          <div className="form-field">
            <label htmlFor={`${formId}-time`}>시간 (선택)</label>
            <input
              id={`${formId}-time`}
              type="text"
              maxLength={24}
              placeholder="예: 09:30"
              value={time}
              onChange={(event) => setTime(event.target.value)}
            />
          </div>
          <div className="form-field">
            <label htmlFor={`${formId}-category`}>분류</label>
            <input
              id={`${formId}-category`}
              type="text"
              maxLength={30}
              placeholder="예: 관광, 식사, 카페"
              value={category}
              onChange={(event) => setCategory(event.target.value)}
            />
          </div>
        </div>

        <div className="form-field">
          <label htmlFor={`${formId}-name`}>장소 이름</label>
          <input
            id={`${formId}-name`}
            data-autofocus
            type="text"
            maxLength={120}
            placeholder="예: 오도리 공원"
            value={name}
            onChange={(event) => setName(event.target.value)}
            required
          />
        </div>

        <div className="form-field">
          <label htmlFor={`${formId}-query`}>Google Maps 검색어 (선택)</label>
          <input
            id={`${formId}-query`}
            type="text"
            maxLength={200}
            placeholder="비워 두면 장소 이름으로 검색합니다"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>

        <div className="form-field">
          <label htmlFor={`${formId}-note`}>메모 (선택)</label>
          <textarea
            id={`${formId}-note`}
            maxLength={600}
            placeholder="예약 정보, 추천 메뉴, 이동 팁 등"
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        </div>

        <div className="form-field">
          <label htmlFor={`${formId}-tags`}>태그 (쉼표로 구분)</label>
          <input
            id={`${formId}-tags`}
            type="text"
            maxLength={200}
            placeholder="예: 도보 10분, 예약, 무료"
            value={tagsInput}
            onChange={(event) => setTagsInput(event.target.value)}
          />
        </div>

        <div className="form-checks">
          <label className="form-check">
            <input
              type="checkbox"
              checked={booked}
              onChange={(event) => setBooked(event.target.checked)}
            />
            예약 완료
          </label>
          <label className="form-check">
            <input
              type="checkbox"
              checked={free}
              onChange={(event) => setFree(event.target.checked)}
            />
            무료 / 자유 일정
          </label>
        </div>

        {error ? (
          <p className="form-error" role="alert">
            {error}
          </p>
        ) : null}
      </form>
    </Modal>
  );
}
