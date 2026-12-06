"use client";

import { useEffect, useId, useState, type FormEvent } from "react";
import type { Stop } from "@/lib/types";
import { useDialogSubmit } from "@/lib/useDialogSubmit";
import { Icon } from "./Icon";
import { Modal } from "./Modal";

export type StopFormValues = {
  time: string;
  name: string;
  category: string;
  query: string;
  note: string;
  tags: string[];
  booked: boolean;
  free: boolean;
};

export type StopDialogProps = {
  open: boolean;
  mode: "add" | "edit";
  dayTitle?: string;
  stop?: Stop | null;
  stopIndex?: number;
  totalStops?: number;
  busy?: boolean;
  onClose: () => void;
  onSave: (values: StopFormValues) => Promise<void> | void;
  onDelete?: () => Promise<void> | void;
  onMove?: (direction: "up" | "down") => Promise<void> | void;
};

export function StopDialog({
  open,
  mode,
  dayTitle,
  stop,
  stopIndex,
  totalStops,
  busy = false,
  onClose,
  onSave,
  onDelete,
  onMove,
}: StopDialogProps) {
  const formId = useId();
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

  const canMoveUp =
    mode === "edit" && Boolean(onMove) && stopIndex !== undefined && stopIndex > 0;
  const canMoveDown =
    mode === "edit" &&
    Boolean(onMove) &&
    stopIndex !== undefined &&
    totalStops !== undefined &&
    stopIndex < totalStops - 1;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      setError("장소 이름을 입력해 주세요.");
      return;
    }

    const tags = tagsInput
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean)
      .slice(0, 10);

    await run(
      () =>
        onSave({
          time: time.trim(),
          name: cleanName,
          category: category.trim() || "일정",
          query: query.trim() || cleanName,
          note: note.trim(),
          tags,
          booked,
          free,
        }),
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
              {onMove ? (
                <>
                  <button
                    type="button"
                    className="btn"
                    disabled={isWorking || !canMoveUp}
                    onClick={() => run(() => onMove("up"), "요청을 처리하지 못했습니다.", true)}
                    aria-label="위로 이동"
                  >
                    <Icon name="arrowUp" size={14} />
                    위로
                  </button>
                  <button
                    type="button"
                    className="btn"
                    disabled={isWorking || !canMoveDown}
                    onClick={() => run(() => onMove("down"), "요청을 처리하지 못했습니다.", true)}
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
