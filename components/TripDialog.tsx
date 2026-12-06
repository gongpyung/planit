"use client";

import { useEffect, useId, useState, type FormEvent } from "react";
import { addDays, dateRange, isIsoDate, safeHeroUrl, toIso, tripDisplayTitle } from "@/lib/format";
import { THEMES } from "@/lib/themes";
import type { ThemeId, Trip } from "@/lib/types";
import { useDialogSubmit } from "@/lib/useDialogSubmit";
import { Modal } from "./Modal";

export type TripFormValues = {
  title: string;
  destination: string;
  startDate: string;
  endDate: string;
  hotelName: string;
  theme: ThemeId;
  heroImage: string;
};

export type TripDialogProps = {
  open: boolean;
  mode: "create" | "edit";
  trip?: Trip | null;
  canDelete?: boolean;
  busy?: boolean;
  onClose: () => void;
  onCreate?: (values: TripFormValues) => Promise<void> | void;
  onUpdate?: (values: TripFormValues) => Promise<void> | void;
  onDelete?: () => Promise<void> | void;
};

function defaultDates(): { start: string; end: string } {
  const start = toIso(new Date());
  return { start, end: addDays(start, 3) };
}

export function TripDialog({
  open,
  mode,
  trip,
  canDelete = false,
  busy = false,
  onClose,
  onCreate,
  onUpdate,
  onDelete,
}: TripDialogProps) {
  const formId = useId();
  const [title, setTitle] = useState("");
  const [destination, setDestination] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [hotelName, setHotelName] = useState("");
  const [theme, setTheme] = useState<ThemeId>("airbnb");
  const [heroImage, setHeroImage] = useState("");
  const { error, setError, isWorking, run } = useDialogSubmit({ open, busy, onClose });

  useEffect(() => {
    if (!open) return;
    if (mode === "edit" && trip) {
      setTitle(tripDisplayTitle(trip));
      setDestination(trip.destination);
      setStartDate(trip.startDate ?? "");
      setEndDate(trip.endDate ?? "");
      setHotelName(trip.hotel.displayName || trip.hotel.name || "");
      setTheme(trip.theme || "airbnb");
      setHeroImage(trip.heroImage || "");
      return;
    }
    const { start, end } = defaultDates();
    setTitle("");
    setDestination("");
    setStartDate(start);
    setEndDate(end);
    setHotelName("");
    setTheme("airbnb");
    setHeroImage("");
  }, [open, mode, trip]);

  const previewRange =
    isIsoDate(startDate) && isIsoDate(endDate) && endDate >= startDate
      ? dateRange(startDate, endDate)
      : "";

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setError("여행 제목을 입력해 주세요.");
      return;
    }
    if (!isIsoDate(startDate) || !isIsoDate(endDate)) {
      setError("출발일과 종료일을 YYYY-MM-DD 형식으로 입력해 주세요.");
      return;
    }
    if (endDate < startDate) {
      setError("종료일은 출발일보다 같거나 이후여야 합니다.");
      return;
    }
    const trimmedHero = heroImage.trim();
    const validHero = trimmedHero ? safeHeroUrl(trimmedHero) : "";
    if (trimmedHero && !validHero) {
      setError("배경 이미지 URL은 http:// 또는 https:// 주소여야 합니다.");
      return;
    }

    const values: TripFormValues = {
      title: cleanTitle,
      destination: destination.trim(),
      startDate,
      endDate,
      hotelName: hotelName.trim(),
      theme,
      heroImage: validHero,
    };

    await run(
      () => (mode === "create" ? onCreate?.(values) : onUpdate?.(values)),
      "여행 정보를 저장하지 못했습니다.",
    );
  }

  return (
    <Modal
      open={open}
      title={mode === "create" ? "새 여행 만들기" : "여행 정보 편집"}
      onClose={onClose}
      footer={
        <>
          {mode === "edit" && canDelete && onDelete ? (
            <button
              type="button"
              className="btn btn--danger"
              disabled={isWorking}
              onClick={() => void run(onDelete, "여행을 삭제하지 못했습니다.")}
            >
              삭제
            </button>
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
              {isWorking ? "저장 중..." : mode === "create" ? "여행 만들기" : "저장"}
            </button>
          </div>
        </>
      }
    >
      <form id={formId} className="form-grid" onSubmit={handleSubmit}>
        <div className="form-field">
          <label htmlFor={`${formId}-title`}>여행 제목</label>
          <input
            id={`${formId}-title`}
            data-autofocus
            type="text"
            maxLength={80}
            placeholder="예: 도쿄 봄 여행"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            required
          />
        </div>

        <div className="form-field">
          <label htmlFor={`${formId}-destination`}>목적지</label>
          <input
            id={`${formId}-destination`}
            type="text"
            maxLength={80}
            placeholder="예: 도쿄, 일본"
            value={destination}
            onChange={(event) => setDestination(event.target.value)}
          />
        </div>

        <div className="form-row-2">
          <div className="form-field">
            <label htmlFor={`${formId}-start`}>출발일</label>
            <input
              id={`${formId}-start`}
              type="date"
              value={startDate}
              onChange={(event) => {
                const nextStart = event.target.value;
                setStartDate(nextStart);
                if (endDate && nextStart && endDate < nextStart) {
                  setEndDate(nextStart);
                }
              }}
              required
            />
          </div>
          <div className="form-field">
            <label htmlFor={`${formId}-end`}>종료일</label>
            <input
              id={`${formId}-end`}
              type="date"
              min={startDate || undefined}
              value={endDate}
              onChange={(event) => setEndDate(event.target.value)}
              required
            />
          </div>
        </div>
        {previewRange ? <p className="form-hint">표시 기간: {previewRange}</p> : null}

        <div className="form-field">
          <label htmlFor={`${formId}-hotel`}>숙소 이름</label>
          <input
            id={`${formId}-hotel`}
            type="text"
            maxLength={120}
            placeholder="예: 삿포로 호텔 바이 그랑벨"
            value={hotelName}
            onChange={(event) => setHotelName(event.target.value)}
          />
        </div>

        <div className="form-field">
          <label htmlFor={`${formId}-hero`}>대표 사진 URL (선택)</label>
          <input
            id={`${formId}-hero`}
            type="url"
            maxLength={600}
            placeholder="https://images.unsplash.com/..."
            value={heroImage}
            onChange={(event) => setHeroImage(event.target.value)}
          />
        </div>

        <div className="form-field">
          <span className="form-label">테마</span>
          <div className="theme-grid" role="radiogroup" aria-label="테마 선택">
            {THEMES.map((item) => {
              const isSelected = theme === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  className={`theme-option${isSelected ? " is-active" : ""}`}
                  title={item.hint}
                  onClick={() => setTheme(item.id)}
                >
                  <span
                    className="theme-swatch"
                    style={{
                      background: `linear-gradient(135deg, ${item.swatch[0]} 55%, ${item.swatch[1]} 55%)`,
                    }}
                    aria-hidden="true"
                  />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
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
